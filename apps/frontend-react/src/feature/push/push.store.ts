import type { SocketContext } from '@/common/socket/socket'
import { createStore, type ReadStore } from '@/common/util/store'
import { authStore, getAuth } from '@/feature/user/store/auth.store'
import { clearInboxAll, deleteInboxItem, getInbox, getPushConfig, putPushOn, putZoneMute, readInbox, type InboxItem, type PushConfig } from './push.api'
import { deviceState, disableDevice, enableDevice, setDeviceServerKey, syncDevice } from './pushDevice'
import { isAppLink, type PushDeviceState } from './push.util'

export type { InboxItem, PushConfig } from './push.api'
export type { PushDeviceState } from './push.util'

// 웹 푸시 상태(설정·이 브라우저·받은 알림) — 약속 = vault REF-web-push-api.md. 송신 키·보낼 수 있는 사람은 화면이 API를 직접 부름
export type PushState = {
  config: PushConfig | null
  device: PushDeviceState
  inbox: InboxItem[] // 최신순, 읽어 온 쪽까지
  unread: number
  more: boolean // 더 옛 알림이 있을 수 있음
  loading: boolean // 받은 알림 읽는 중
  configFailed: boolean // 설정을 못 읽음(설정 탭이 다시 시도 단추를 보임)
}

const PAGE = 30
const empty = (device: PushDeviceState = 'off'): PushState => ({ config: null, device, inbox: [], unread: 0, more: false, loading: false, configFailed: false })

const store = createStore<PushState>(empty())
export const pushStore: ReadStore<PushState> = store
const patch = (p: Partial<PushState>) => store.set({ ...store.get(), ...p })

let gen = 0 // 로그인 상태가 바뀌면 증가 — 로그아웃 뒤 도착한 응답이 이전 계정 값을 쓰지 않게
let inboxRead = false // 목록을 한 번이라도 읽었으면 변경 신호 때 첫 쪽을 다시 읽음
let inboxReq = 0 // 받은 알림 요청 차례 — 늦게 온 옛 응답이 새 목록을 덮지 않게

const authed = () => !!getAuth()

const applyConfig = (c: PushConfig) => {
  setDeviceServerKey(c.vapidPublicKey)
  patch({ config: c, unread: c.unread, device: deviceState(), configFailed: false })
}

const loadConfig = async () => {
  const my = gen
  try {
    const c = await getPushConfig()
    if (my === gen) applyConfig(c)
  } catch (err) {
    console.log('[PUSH] config', err)
    if (my === gen) patch({ configFailed: true })
  }
}

// 설정 탭의 다시 시도: 읽은 뒤 이 브라우저 구독도 맞춤(로그인 때와 같은 순서)
export const reloadPushConfig = async () => {
  const my = gen
  patch({ configFailed: false })
  await loadConfig()
  if (my !== gen || !store.get().config) return
  await syncDevice()
  if (my === gen) patch({ device: deviceState() })
}

// config 모양 응답(켜기·구역 끄기)
const takeConfig = async (p: Promise<PushConfig>) => {
  const my = gen
  const c = await p
  if (my === gen) applyConfig(c)
}

const takeUnread = (my: number, unread: number) => {
  if (my === gen) patch({ unread })
}

export const loadInbox = async () => {
  const my = gen
  const req = ++inboxReq
  inboxRead = true
  patch({ loading: true })
  try {
    const res = await getInbox({ size: PAGE })
    if (my === gen && req === inboxReq) patch({ inbox: res.items, unread: res.unread, more: res.items.length >= PAGE })
  } catch (err) {
    console.log('[PUSH] inbox', err)
  } finally {
    if (my === gen && req === inboxReq) patch({ loading: false })
  }
}

export const loadMoreInbox = async () => {
  const s = store.get()
  if (s.loading || !s.more || !s.inbox.length) return
  const my = gen
  const req = ++inboxReq
  patch({ loading: true })
  try {
    const res = await getInbox({ before: s.inbox[s.inbox.length - 1].id, size: PAGE })
    if (my !== gen || req !== inboxReq) return
    const have = new Set(store.get().inbox.map((i) => i.id))
    patch({ inbox: [...store.get().inbox, ...res.items.filter((i) => !have.has(i.id))], unread: res.unread, more: res.items.length >= PAGE })
  } catch (err) {
    console.log('[PUSH] inbox more', err)
  } finally {
    if (my === gen && req === inboxReq) patch({ loading: false })
  }
}

// ids 없음 = 전부 읽음. 화면은 바로 읽음으로 바꾸고 서버 unread로 맞춤
export const markRead = async (ids?: number[]) => {
  const my = gen
  const now = Math.floor(Date.now() / 1000)
  const hit = ids ? new Set(ids) : null
  patch({ inbox: store.get().inbox.map((i) => (i.readAt == null && (!hit || hit.has(i.id)) ? { ...i, readAt: now } : i)) })
  takeUnread(my, await readInbox(ids))
}

export const removeInbox = async (id: number) => {
  const my = gen
  const unread = await deleteInboxItem(id)
  if (my !== gen) return
  patch({ inbox: store.get().inbox.filter((i) => i.id !== id), unread })
}

export const clearInbox = async () => {
  const my = gen
  const unread = await clearInboxAll()
  if (my !== gen) return
  patch({ inbox: [], more: false, unread })
}

// 계정 전체 수신 켜고 끄기(서버)
export const setPushOn = (on: boolean) => takeConfig(putPushOn(on))
export const setZoneMute = (zoneId: number, muted: boolean) => takeConfig(putZoneMute(zoneId, muted))

// 이 브라우저에서 받기 — 클릭 핸들러에서 바로 불러야 함(권한 요청, pushDevice.enableDevice)
export const enablePushHere = async () => {
  const my = gen
  try {
    const device = await enableDevice()
    if (my === gen) patch({ device })
    return device
  } catch (err) {
    if (my === gen) patch({ device: deviceState() })
    throw err
  }
}

export const disablePushHere = async () => {
  const my = gen
  try {
    await disableDevice()
  } finally {
    if (my === gen) patch({ device: deviceState() })
  }
}

// 라우터를 import하지 않고 이동 — react-router가 popstate를 받아 그 경로로 감. idx를 이어 붙여야 뒤로 가기 차례가 맞음
const navigateTo = (link: string) => {
  if (location.pathname + location.search + location.hash === link) return
  const idx = (history.state as { idx?: number } | null)?.idx
  history.pushState({ usr: null, key: Math.random().toString(36).slice(2, 10), idx: typeof idx === 'number' ? idx + 1 : 0 }, '', link)
  window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
}

type SwMessage = { type?: unknown; id?: unknown; link?: unknown }

// 앱 시작 때 한 번 — 로그인·로그아웃, PUSH:CHANGE, 끊긴 동안 놓친 변경, 알림 누름(서비스 워커 메시지)
export const bindPush = (socket: SocketContext) => {
  let who: number | null | undefined
  const onAuth = () => {
    const a = getAuth()
    if (a === undefined) return
    const next = a ? a.id : null
    if (next === who) return
    who = next
    ++gen
    inboxRead = false
    inboxReq++
    setDeviceServerKey('')
    store.set(empty(deviceState()))
    if (next == null) return
    const my = gen
    void loadConfig().then(() => {
      if (my !== gen) return
      void syncDevice().then(() => {
        if (my === gen) patch({ device: deviceState() })
      })
    })
  }
  authStore.subscribe(onAuth)
  onAuth()

  socket.on<{ unread: number }>('PUSH:CHANGE', (d) => {
    if (!authed()) return
    if (typeof d?.unread === 'number') patch({ unread: d.unread })
    if (inboxRead) void loadInbox()
  })
  socket.onResync(() => {
    if (!authed()) return
    void loadConfig()
    if (inboxRead) void loadInbox()
  })

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (ev: MessageEvent<SwMessage>) => {
      const d = ev.data
      if (!d || d.type !== 'push:open') return
      if (isAppLink(d.link)) navigateTo(d.link)
      if (typeof d.id === 'number' && authed()) void markRead([d.id]).catch((err) => console.log('[PUSH] read', err))
    })
  }
}

import type { SocketContext } from '@/common/socket/socket'
import { createStore, type ReadStore } from '@/common/util/store'
import { readUserPref, removeUserPref, userPrefKey, writeUserPref } from '@/common/util/userPrefs.util'
import { authStore, getAuth } from '@/feature/user/store/auth.store'
import { getAccountSettings, putAccountSetting, type AccountSettingsResponse } from './settings.api'
import { KEYS, layered, pick, type Layer, type SettingKey, type Settings } from './settings.util'

export type { BarAt, Layer, SettingKey, Settings, TermGl, ThemePref } from './settings.util'

// 설정 두 겹(옛 Vue settings.store 옮김, F7-7a) — 쓰이는 값 = 이 브라우저에서만 ?? 계정 ?? 기본값. vault REF-settings-footer.md "설정 두 겹"
// 브라우저 겹 = userPrefs `settings.<항목>`(로그아웃하면 지워짐) / 계정 겹 = 서버 + 사본 userPrefs `settingsAccount`(새로고침 깜빡임 막기)
const browserKey = (k: SettingKey) => `settings.${k}`
const ACCOUNT_COPY = 'settingsAccount'

const readBrowser = () => pick(Object.fromEntries(KEYS.map((k) => [k, readUserPref<unknown>(browserKey(k), undefined)])))
const readAccountCopy = () => pick(readUserPref<Record<string, unknown>>(ACCOUNT_COPY, {}))

export type SettingsSnapshot = { browser: Layer; account: Layer; value: Settings }
const snap = (browser: Layer, account: Layer): SettingsSnapshot => ({ browser, account, value: layered(browser, account) })

const store = createStore<SettingsSnapshot>(snap(readBrowser(), readAccountCopy()))
export const settingsStore: ReadStore<SettingsSnapshot> = store
export const getSettings = () => store.get().value

const setBrowser = (b: Layer) => store.set(snap(b, store.get().account))
const setAccount = (a: Layer) => store.set(snap(store.get().browser, a))
const applyAccount = (src: Record<string, unknown>) => {
  const a = pick(src)
  setAccount(a)
  writeUserPref(ACCOUNT_COPY, a)
}

/*
 * 서버 값 받기 순서 — HTTP 응답과 SETTINGS:UPDATE push는 다른 길이라 도착 순서가 뒤바뀔 수 있다.
 * - rev(서버 마지막 저장 시각)가 지금보다 작은 것은 버린다(옛 push가 새 값을 되돌리지 않게)
 * - 이 탭의 저장 요청이 진행 중이면 화면은 고른 값 그대로 두고 최신 서버 값만 기억, 마지막 요청이 끝날 때 적용
 *   (실패하면 그때 서버 값으로 되돌아감)
 */
let rev = -1
let latest: Record<string, unknown> | null = null
let inflight = 0
let queue: Promise<unknown> = Promise.resolve() // 저장은 한 번에 하나씩 보냄
let gen = 0 // 로그인 상태가 바뀌면 증가 — 로그아웃 뒤 도착한 응답이 이전 계정 값을 쓰지 않게

const take = (res: AccountSettingsResponse) => {
  if (res.rev < rev) return
  rev = res.rev
  latest = res.settings
  if (!inflight) applyAccount(latest)
}

const member = () => {
  const a = getAuth()
  return !!a && !a.guest // 손님 세션은 계정 설정 API를 못 씀
}

const loadAccount = async () => {
  const my = gen
  try {
    const res = await getAccountSettings()
    if (my === gen) take(res)
  } catch (err) {
    console.log('[SETTINGS] load', err)
  }
}

export const setAccountSetting = async <K extends SettingKey>(k: K, v: Settings[K]) => {
  const my = gen
  inflight++
  setAccount({ ...store.get().account, [k]: v })
  // 재발 방지(SK2): 동시에 보내면 각 응답(계정 값 전체)에 다른 저장이 빠져, 늦은 rev의 응답이 옛 값을 되살림(모드 키 맞바꿈)
  const sent = queue.then(() => (my === gen ? putAccountSetting(k, v) : null))
  queue = sent.catch(() => {})
  try {
    const res = await sent
    if (res && my === gen) take(res)
  } catch (err) {
    console.log('[SETTINGS] save', err)
  } finally {
    if (my === gen && !--inflight && latest) applyAccount(latest)
  }
}

// undefined = 이 브라우저 값을 지우고 계정 설정을 따름
export const setBrowserSetting = <K extends SettingKey>(k: K, v: Settings[K] | undefined) => {
  const next = { ...store.get().browser }
  if (v === undefined) {
    delete next[k]
    removeUserPref(browserKey(k))
  } else {
    next[k] = v
    writeUserPref(browserKey(k), v)
  }
  setBrowser(next)
}

// 앱 시작 때 한 번 — 로그인·로그아웃, 다른 탭(storage), 다른 기기(SETTINGS:UPDATE), 끊긴 동안 놓친 변경
export const bindSettings = (socket: SocketContext) => {
  // storage 이벤트 = 다른 탭의 변경만(key null = 전체 삭제)
  window.addEventListener('storage', (ev) => {
    if (ev.key === null || ev.key === userPrefKey(ACCOUNT_COPY)) setAccount(readAccountCopy())
    if (ev.key === null || KEYS.some((k) => ev.key === userPrefKey(browserKey(k)))) setBrowser(readBrowser())
  })
  // 로그인 = 계정 값 받기 / 로그아웃 = userPrefs가 지워진 뒤라 두 겹 다 비게 됨. 같은 계정의 값만 새로 읽을 때(refresh)는 건드리지 않음
  let who: number | null | undefined
  const onAuth = () => {
    const a = getAuth()
    if (a === undefined) return
    const next = a ? a.id : null
    if (next === who) return
    who = next
    const my = ++gen
    rev = -1
    latest = null
    inflight = 0
    queue = Promise.resolve()
    // 로그아웃은 auth를 먼저 바꾸고 userPrefs를 지운다(auth.store expire) -> 지운 뒤에 다시 읽음
    queueMicrotask(() => {
      if (my !== gen) return
      store.set(snap(readBrowser(), readAccountCopy()))
      if (member()) void loadAccount()
    })
  }
  authStore.subscribe(onAuth)
  onAuth()
  socket.on<AccountSettingsResponse>('SETTINGS:UPDATE', (d) => {
    if (member()) take(d)
  })
  socket.onResync(() => {
    if (member()) void loadAccount()
  })
}

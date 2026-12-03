import type { SocketContext } from '@/common/socket/socket'
import { createStore, type ReadStore } from '@/common/util/store'
import { boardPresence, type PresenceUser } from '../api/zone.api'
import { deskStore } from '../store/desk.store'

// 누가 와 있나(초대-7): 지금 보는 탁자를 보고 있는 사람. 신호 BOARD:PRESENCE = 다시 읽음 — 약속 vault REF-react-rework-s4.md
// 구역의 사람·단계가 바뀌면 사람별 구역(zoneIds)도 바뀌므로 탁자를 다시 읽을 때마다(zones가 바뀔 때) 같이 읽는다

export interface PresenceSnapshot {
  hash: string | null
  users: readonly PresenceUser[]
}

const store = createStore<PresenceSnapshot>({ hash: null, users: [] })
export const presenceStore: ReadStore<PresenceSnapshot> = store
let seq = 0 // 늦게 온 옛 응답 버리기

async function load(hash: string) {
  const n = ++seq
  try {
    const users = await boardPresence(hash)
    if (n === seq && deskStore.get().hash === hash) store.set({ hash, users })
  } catch (e) {
    console.log('[PRESENCE] load', e)
  }
}

// 그 구역에 지금 와 있는 사람(나 빼고). 주인은 모든 구역에 든 것으로 본다
export const presentIn = (users: readonly PresenceUser[], zoneId: number, me: number | undefined) =>
  users.filter((u) => u.userId !== me && (u.owner || u.zoneIds?.includes(zoneId)))

// 앱 시작 때 한 번
export function bindPresence(s: SocketContext) {
  let zones = deskStore.get().zones
  deskStore.subscribe(() => {
    const d = deskStore.get()
    if (d.status !== 'ready' || !d.hash) {
      seq++
      if (store.get().hash !== null) store.set({ hash: null, users: [] })
      return
    }
    if (d.zones === zones && store.get().hash === d.hash) return
    zones = d.zones
    void load(d.hash)
  })
  s.on<{ hash: string }>('BOARD:PRESENCE', (d) => {
    if (d?.hash && d.hash === deskStore.get().hash) void load(d.hash)
  })
}

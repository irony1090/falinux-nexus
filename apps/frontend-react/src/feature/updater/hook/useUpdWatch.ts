import { useEffect, useRef } from 'react'
import { appSocket } from '@/common/socket/appSocket'
import { useSocketEvent, useSocketResync, useSocketStatus } from '@/common/socket/hooks'
import { createStore } from '@/common/util/store'
import { invalidateUpdates } from '../api/updater.api'

// updater 실시간 알림(단위-5(실시간 알림)) — 페이지가 열려 있는 동안 UPD:WATCH로 구독(관리자만 받음).
// UPD:CHANGE = 바뀜 신호(다시 조회), UPD:OUTPUT = 단계 출력 조각(Run·Log 카드가 runId로 받음)

type ChangeEvent = { mainKey: string; runId?: number }
type OutputEvent = { runId: number; data: string; off: number }
type OutputFn = (b: Uint8Array, off: number) => void

const BURST_MS = 250
const base64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
const outputs = new Map<number, Set<OutputFn>>()
// 로그 전체가 다시 올라온 실행(재접속 뒤 재전송) 횟수 — 보고 있는 Run·Log 카드가 다시 불러온다
export const logReloadStore = createStore<Readonly<Record<number, number>>>({})

// off = 이 조각까지 누적 바이트(로그 조회의 logEnd와 이음매 맞춤)
export const onUpdOutput = (runId: number, fn: OutputFn) => {
  let set = outputs.get(runId)
  if (!set) outputs.set(runId, (set = new Set()))
  set.add(fn)
  return () => {
    set.delete(fn)
    if (!set.size && outputs.get(runId) === set) outputs.delete(runId)
  }
}

// 늘 떠 있는 목록 카드에서 한 번(끄는 사본은 enabled = false)
export function useUpdWatch(enabled: boolean) {
  const status = useSocketStatus()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const refetch = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void invalidateUpdates(), BURST_MS)
  }
  useSocketEvent<ChangeEvent>('UPD:CHANGE', (ev) => {
    if (!enabled) return
    if (ev.runId) logReloadStore.set({ ...logReloadStore.get(), [ev.runId]: (logReloadStore.get()[ev.runId] ?? 0) + 1 })
    refetch()
  })
  useSocketEvent<OutputEvent>('UPD:OUTPUT', (ev) => {
    if (!enabled) return
    const set = outputs.get(ev.runId)
    if (!set) return
    const bytes = base64ToBytes(ev.data)
    set.forEach((fn) => fn(bytes, ev.off))
  })
  // 연결될 때마다 구독(서버는 탭 소켓이 끊기면 구독을 버림)
  useEffect(() => {
    if (!enabled || status !== 'CONNECTED') return
    appSocket.emit('UPD:WATCH', { on: true })
    return () => appSocket.emit('UPD:WATCH', { on: false })
  }, [enabled, status])
  // 다시 연결이면 놓친 알림 대신 한 번 다시 조회
  useSocketResync(() => enabled && refetch())
  useEffect(() => () => clearTimeout(timer.current), [])
}

import { useCallback, useEffect, useRef, useState } from 'react'
import type { CatchErrorResponse } from '@/common/api/api.util'
import type { Zone } from '../api/desk.api'
import { listInvites, type Invite } from '../api/zone.api'
import { deskStore, notify } from '../store/desk.store'

export const errText = (e: unknown) => (e as CatchErrorResponse)?.message || '요청에 실패했습니다'

// 한 번에 하나만 도는 요청 + 창 안 실패 글자. 창이 닫힌 뒤의 실패는 탁자 알림으로
export function useRun() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => void (alive.current = false)
  }, [])
  const run = useCallback(async (job: () => Promise<unknown>) => {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try {
      await job()
    } catch (e) {
      if (alive.current) setError(errText(e))
      else notify(errText(e))
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [])
  return { busy, error, setError, run }
}

// 구역 = 스토어 값 + 방금 받은 응답. 순서 의존: 회원 목록을 통째로 PUT하므로, 다시 읽기가 오기 전의 두 번째 누름이
// 옛 목록으로 앞 바꿈을 되돌리지 않게 응답을 덧씌운다. 스토어가 구역을 새로 읽으면(객체가 바뀌면) 덧씌움은 버려진다
export function useZoneView(stored: Zone) {
  const [over, setOver] = useState<{ base: Zone; patch: Partial<Zone> } | null>(null)
  const id = stored.id
  const apply = useCallback(
    (patch: Partial<Zone>) => {
      const base = deskStore.get().zones.find((z) => z.id === id)
      if (base) setOver((o) => ({ base, patch: o?.base === base ? { ...o.patch, ...patch } : patch }))
    },
    [id],
  )
  const zone: Zone = over?.base === stored ? { ...stored, ...over.patch } : stored
  return [zone, apply] as const
}

// 살아 있는 링크 목록. key(사람·손님 구성)가 바뀌면 다시 읽음(손님 수), 늦게 온 앞 응답은 버림
export function useInvites(zoneId: number, key: string) {
  const [list, setList] = useState<Invite[] | null>(null)
  const [error, setError] = useState('')
  const seq = useRef(0)
  const load = useCallback(async () => {
    const n = ++seq.current
    try {
      const next = await listInvites(zoneId)
      if (n !== seq.current) return
      setList(next)
      setError('')
    } catch (e) {
      if (n === seq.current) setError(errText(e))
    }
  }, [zoneId])
  useEffect(() => void load(), [load, key])

  // 남은 시간 글을 30초마다 고치고, 지난 링크가 보이면 다시 읽음(손님 없는 링크는 끝나도 신호가 없음)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  const listRef = useRef(list)
  listRef.current = list
  useEffect(() => {
    if (listRef.current?.some((i) => i.expiresAt * 1000 <= now)) void load()
  }, [now, load])

  return { list, error, load, now }
}
export type Invites = ReturnType<typeof useInvites>

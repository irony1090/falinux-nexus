import { useMemo, useRef, useState } from 'react'
import type { Rect } from '../core/types'
import type { WinRect } from './BoardWindow'

// GT1 탁자 위 창 목록(H4: 상태는 사용처가 가짐, 이 훅이 그 상태를 들고 있음). 여러 창 동시(GT-D4) · 마지막에 누른 창 맨 위(GT-D8) · 포커스 = 창 하나(WF-D4: 열거나 누른 창, 닫히면 없음)
// 같은 key 다시 열기 = 새 창 대신 맨 위로 + 흔들기(GT-D9). 개수 상한 없음(GT-D10)

// GP-D2: parent = 이 창을 연 창(key)과 그 안 항목(item, 이음선 시작). 부모를 닫으면 자식도 같이 닫힘
export interface WinParent { key: string; item?: string }
// closing = 닫힘 연출 중(WA): 목록·개수·포커스에선 빠지고 그리기(all)에만 남음, 연출이 끝나면 BoardWindow onGone -> gone
export interface Win<D> { key: string; rect: WinRect; z: number; shake: number; from?: Rect; parent?: WinParent; closing?: boolean; data: D }

/** keys와 그 자손 창 전부의 key(닫을 때 같이) */
export function withKids<D>(wins: readonly Win<D>[], keys: ReadonlySet<string>): Set<string> {
  const out = new Set(keys)
  for (let grew = true; grew; ) {
    grew = false
    for (const w of wins) if (w.parent && out.has(w.parent.key) && !out.has(w.key)) (out.add(w.key), (grew = true))
  }
  return out
}

/** 몇 단째 창인지(GP-D6): 부모를 거슬러 세되 counts(부모)가 false인 부모(프로세스 창)는 안 셈. 끊긴 부모 = 0단 */
export function depthOf<D>(wins: readonly Win<D>[], key: string, counts: (w: Win<D>) => boolean = () => true): number {
  let n = 0
  const seen = new Set<string>()
  for (let w = wins.find((x) => x.key === key); w?.parent && !seen.has(w.key); ) {
    seen.add(w.key)
    const up = wins.find((x) => x.key === w!.parent!.key)
    if (!up) break
    if (counts(up)) n++
    w = up
  }
  return n
}

const CLOSE_SAFETY_MS = 3000 // 닫힘 연출 끝(onGone)이 안 오면(창을 안 그림) 이 뒤에 지움

export function useWindows<D>() {
  const [all, setAll] = useState<readonly Win<D>[]>([])
  const [focus, setFocus] = useState<string>()
  const cur = useRef(all)
  cur.current = all
  const wins = useMemo(() => all.filter((w) => !w.closing), [all])
  const put = (f: (o: readonly Win<D>[]) => readonly Win<D>[]) => {
    cur.current = f(cur.current) // 같은 틱에 이어 부를 때 옛 값을 읽지 않게
    setAll(cur.current)
  }
  const alive = () => cur.current.filter((w) => !w.closing)
  const top = () => Math.max(0, ...cur.current.map((w) => w.z)) + 1
  const remove = (keys: ReadonlySet<string>, onlyClosing: boolean) => put((o) => o.filter((x) => !(keys.has(x.key) && (!onlyClosing || x.closing))))
  const drop = (f: (w: Win<D>) => boolean, now = false) => {
    const live = alive()
    const gone = withKids(live, new Set(live.filter(f).map((w) => w.key)))
    if (gone.size) {
      if (now) remove(gone, false)
      else {
        put((o) => o.map((x) => (gone.has(x.key) ? { ...x, closing: true } : x)))
        setTimeout(() => remove(gone, true), CLOSE_SAFETY_MS)
      }
      setFocus((k) => (k !== undefined && gone.has(k) ? undefined : k))
    }
    return gone.size > 0
  }
  const raise = (key: string) => {
    const w = alive().find((x) => x.key === key)
    if (w) setFocus(key)
    if (w && w.z !== top() - 1) put((o) => o.map((x) => (x.key === key ? { ...x, z: top() } : x)))
  }
  return {
    wins,
    /** 그릴 창 = 닫힘 연출 중인 창 포함 */
    all,
    focus,
    /** 창 밖을 누름(WF-D4) */
    blur: () => setFocus(undefined),
    get: (key: string) => alive().find((x) => x.key === key),
    /** 없으면 make()로 엶(true), 있으면 맨 위로 + 흔들기(false) */
    open(key: string, make: () => { rect: WinRect; data: D; from?: Rect; parent?: WinParent }): boolean {
      setFocus(key)
      const was = cur.current.find((x) => x.key === key)
      if (was) {
        put((o) => o.map((x) => (x.key === key ? (was.closing ? { ...x, z: top(), closing: false } : { ...x, z: top(), shake: x.shake + 1 }) : x))) // 닫는 중 = 되돌려 다시 열림(흔들지 않음)
        return false
      }
      const m = make()
      put((o) => [...o, { key, z: top(), shake: 0, ...m }])
      return true
    },
    close: (key: string) => void drop((x) => x.key === key),
    closeWhere: (f: (w: Win<D>) => boolean) => drop(f),
    /** 연출 없이 바로 지움: 닫고 같은 틱에 새로 열 때(찾기·글귀·인용 창 = 새 자리로) */
    closeNow: (key: string) => void drop((x) => x.key === key, true),
    /** 닫힘 연출이 끝남(BoardWindow onGone) */
    gone: (key: string) => remove(new Set([key]), true),
    depth: (key: string, counts?: (w: Win<D>) => boolean) => depthOf(alive(), key, counts),
    raise,
    move: (key: string, rect: WinRect) => put((o) => o.map((x) => (x.key === key ? { ...x, rect } : x))),
    update: (key: string, f: (d: D) => D) => put((o) => o.map((x) => (x.key === key ? { ...x, data: f(x.data) } : x))),
  }
}
export type Windows<D> = ReturnType<typeof useWindows<D>>

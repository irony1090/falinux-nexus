import { useEffect, useRef, useState } from 'react'
import type { Rect } from '../core/types'

const same = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
const mix = (a: Rect, b: Rect, e: number): Rect => ({ x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, w: a.w + (b.w - a.w) * e, h: a.h + (b.h - a.h) * e })

// 항목 사각형이 바뀌면 ms 동안 미끄러지는 값(연결선도 이 값을 씀). instant(id)·처음 보이는 항목 = 바로 새 값
export function useGlide(target: ReadonlyMap<string, Rect>, ms: number, instant: (id: string) => boolean): ReadonlyMap<string, Rect> {
  const shown = useRef(new Map<string, Rect>())
  const tweens = useRef(new Map<string, { from: Rect; to: Rect; t0: number }>())
  const [, tick] = useState(0)
  const now = typeof performance === 'undefined' ? 0 : performance.now()
  const out = new Map<string, Rect>()
  for (const [id, to] of target) {
    const prev = shown.current.get(id)
    let tw = tweens.current.get(id)
    if (!prev || ms <= 0 || instant(id) || (!tw && same(prev, to))) {
      tweens.current.delete(id)
      out.set(id, to)
      continue
    }
    if (!tw || !same(tw.to, to)) tweens.current.set(id, (tw = { from: prev, to, t0: now })) // 도중에 목표가 바뀌면 지금 보이는 자리에서 다시 출발
    const t = Math.min(1, (now - tw.t0) / ms)
    if (t >= 1) tweens.current.delete(id)
    out.set(id, t >= 1 ? to : mix(tw.from, to, 1 - (1 - t) ** 3))
  }
  for (const id of [...tweens.current.keys()]) if (!target.has(id)) tweens.current.delete(id)
  const prev = shown.current
  const unchanged = out.size === prev.size && [...out].every(([id, r]) => prev.get(id) === r) // PF3: 같으면 같은 Map(연결선 층이 다시 재지 않게)
  if (!unchanged) shown.current = out
  useEffect(() => {
    if (!tweens.current.size) return
    const raf = requestAnimationFrame(() => tick((n) => n + 1))
    return () => cancelAnimationFrame(raf)
  })
  return shown.current
}

import { useLayoutEffect, useRef } from 'react'

// 순서가 바뀌면 칸이 새 자리로 미끄러짐(Vue TransitionGroup 비켜 가기 대신, FLIP). attr = 칸 표시 속성(값 = 키), order = 지금 순서 글자
// 판정은 offsetLeft·Top(배치 위치)으로 하므로 transform이 판정을 흔들지 않음 — 흔들림 방지 ①(REF-tile-drag-impl.md)
const MOVE_MS = 180

export function useFlip(grid: HTMLElement | null, attr: string, order: string) {
  const prev = useRef(new Map<string, { x: number; y: number }>())
  useLayoutEffect(() => {
    if (!grid) return
    const next = new Map<string, { x: number; y: number }>()
    for (const c of grid.children) {
      const el = c as HTMLElement
      const k = el.getAttribute(attr)
      if (k === null) continue
      next.set(k, { x: el.offsetLeft, y: el.offsetTop })
      const p = prev.current.get(k)
      if (!p || (p.x === el.offsetLeft && p.y === el.offsetTop)) continue
      el.style.transition = 'none'
      el.style.transform = `translate(${p.x - el.offsetLeft}px, ${p.y - el.offsetTop}px)`
      void el.offsetWidth // 이 자리에서 한 번 그려야 다음 transform이 전환됨
      el.style.transition = `transform ${MOVE_MS}ms ease`
      el.style.transform = ''
    }
    prev.current = next
  }, [grid, attr, order])
}

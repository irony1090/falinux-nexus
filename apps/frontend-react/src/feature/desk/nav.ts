import type { Rect } from '@/board'

// 카드 사이 이동(결정-E, 12-01 사용자 -> 12-09 CM4·CM5): 간이 이동 모드의 Alt+화살표 = 그 방향 가장 가까운 카드, 이동 모드의 숫자 = 모아 보기 목록 n번째.
// 카메라 = 화면 밖일 때만 보이는 만큼 옮김(배율 유지), 닫은 뒤에는 아무것도 안 고름

export type Dir = 'left' | 'right' | 'up' | 'down'
export const ARROW: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }

const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

// from 가운데에서 dir 쪽(주축 거리 > 0이고 주축이 옆축보다 큼) 카드 중 주축 거리 + 옆축 거리 x2 가 가장 작은 것
export function nearestInDir<T extends Rect>(from: Rect, cards: readonly T[], dir: Dir): T | undefined {
  const c0 = center(from)
  let best: T | undefined, score = Infinity
  for (const c of cards) {
    const p = center(c), dx = p.x - c0.x, dy = p.y - c0.y
    const main = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy
    const side = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx)
    if (main <= 0 || main < side) continue
    const s = main + side * 2
    if (s < score) (best = c), (score = s)
  }
  return best
}

// revealShift 결과를 카메라에 적용(화면 = 보드 x s + t 이므로 카드를 dx 옮기면 tx + dx*s, 시험-F2-1)
export function revealCam(k: { s: number; tx: number; ty: number }, d: { dx: number; dy: number }) {
  return { s: k.s, tx: k.tx + d.dx * k.s, ty: k.ty + d.dy * k.s }
}

// 카드가 다 보이도록 옮길 거리(보드 좌표). 이미 보이면 0. 카드가 화면보다 크면 왼쪽 위를 맞춤. top = 위 여백(작업H: 탁자는 0, 없으면 margin)
export function revealShift(card: Rect, view: Rect, margin: number, top = margin): { dx: number; dy: number } {
  const axis = (a: number, len: number, v: number, vlen: number, lo: number) => {
    if (len + lo + margin >= vlen) return v + lo - a
    if (a < v + lo) return v + lo - a
    if (a + len > v + vlen - margin) return v + vlen - margin - (a + len)
    return 0
  }
  return { dx: axis(card.x, card.w, view.x, view.w, margin), dy: axis(card.y, card.h, view.y, view.h, top) }
}

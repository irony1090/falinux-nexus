import type { Dir } from './nav'

// 알림 패널 안 화살표(vault REF-pill-focus.md FK3): 보이는 방향으로 가장 가까운 것(순수 함수). 넓은 줄과 작은 단추가 섞여 가운데가 아니라 변 사이 거리로 잼
export interface Box { left: number; top: number; right: number; bottom: number }

const EPS = 1 // 반올림 오차로 맞닿은 줄을 놓치지 않게
const inside = (a: Box, b: Box) => a !== b && a.left >= b.left - EPS && a.right <= b.right + EPS && a.top >= b.top - EPS && a.bottom <= b.bottom + EPS
const gapOf = (a1: number, a2: number, b1: number, b2: number) => Math.max(0, b1 - a2, a1 - b2) // 두 구간 사이 거리(겹치면 0)

export function stepBox<T extends { box: Box }>(from: Box, list: readonly T[], dir: Dir): T | undefined {
  const flat = dir === 'left' || dir === 'right'
  let best: T | undefined, score = Infinity
  for (const it of list) {
    const b = it.box
    if (b === from) continue
    const main = dir === 'left' ? from.left - b.right : dir === 'right' ? b.left - from.right : dir === 'up' ? from.top - b.bottom : b.top - from.bottom
    // 줄 안의 단추(받은 알림의 [열기]) = 줄에서 아래로 들어가고 위로 나옴
    const nested = (dir === 'down' && inside(b, from)) || (dir === 'up' && inside(from, b))
    if (!nested && main < -EPS) continue
    const side = flat ? gapOf(from.top, from.bottom, b.top, b.bottom) : gapOf(from.left, from.right, b.left, b.right)
    if (flat && side > 0) continue // 옆은 같은 줄에서만
    // 겹치는 열이 먼저: 60 = 줄 하나쯤 더 멀어도 같은 열로(지우기 단추 -> 다음 줄 지우기)
    const center = flat ? Math.abs(from.top + from.bottom - b.top - b.bottom) : Math.abs(from.left + from.right - b.left - b.right)
    const s = (nested ? 0 : Math.max(0, main)) + (side && side * 2 + 60) + center * 0.001 // 가운데 차이 = 같은 거리일 때만
    if (s < score) (best = it), (score = s)
  }
  return best
}

import type { Card, CardKind, SnapSlot, SplitDir } from './api/desk.api'
import { CARD_MAX, sizeLimit } from './kinds'
import { slotRect, type Rect } from './zone/snap'

// FL-5(위치 영역)의 칸 계산(순수 함수) — 배치는 flingSpot.ts, 규칙 = vault REF-fling.md "위치 영역"
const SLOTS: readonly SnapSlot[] = ['l', 'r', 't', 'b', 'full', 'tl', 'tr', 'bl', 'br']
const NEAR = 1 // 칸 자리와 이만큼(px) 안쪽으로 같으면 그 칸의 카드
export const dirOf = (slot: SnapSlot): SplitDir => (slot === 't' || slot === 'b' ? 'row' : 'col')

// 그 종류 카드가 영역의 칸에 놓일 자리: 반반으로 나눈 칸(네 귀·꽉은 방향과 무관), 종류 한계를 넘으면 그 크기로 칸 가운데 — FL-Q17(아주 큰 영역)
export function spotSlotRect(area: Rect, slot: SnapSlot, kind: CardKind): Rect {
  const r = slotRect(area, { dir: dirOf(slot), x: 0.5, yl: 0.5, yr: 0.5, y: 0.5, xt: 0.5, xb: 0.5 }, slot), lim = sizeLimit(kind)
  const w = Math.min(CARD_MAX, Math.max(lim.minW, r.w)), h = Math.min(CARD_MAX, Math.max(lim.minH, r.h))
  return { x: Math.round(r.x + (r.w - w) / 2), y: Math.round(r.y + (r.h - h) / 2), w, h }
}

// 카드가 놓인 칸(자리·크기가 그 칸과 같을 때). 없으면 null
export function spotSlotOf(area: Rect, c: Pick<Card, 'x' | 'y' | 'w' | 'h' | 'kind'>): SnapSlot | null {
  const same = (r: Rect) => Math.abs(r.x - c.x) <= NEAR && Math.abs(r.y - c.y) <= NEAR && Math.abs(r.w - c.w) <= NEAR && Math.abs(r.h - c.h) <= NEAR
  return SLOTS.find((s) => same(spotSlotRect(area, s, c.kind))) ?? null
}

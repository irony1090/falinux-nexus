import type { SnapSlot } from './api/desk.api'
import { CARD_MAX } from './kinds'
import { slotRect, type Rect, type Split } from './zone/snap'

// 위치 영역의 칸 계산(순수 함수) — 배치는 spotSnap.ts, 규칙 = vault REF-fling.md "FL-6(위치 영역을 구역처럼)"
export const HALF: Split = { dir: 'col', x: 0.5, yl: 0.5, yr: 0.5, y: 0.5, xt: 0.5, xb: 0.5 }
const NEAR = 1 // 칸 자리와 이만큼(px) 안쪽으로 같으면 그 칸에 놓인 카드

// 칸 자리 = 구역 칸 식 그대로. 서버 최대 크기를 넘는 칸이면 그 크기로 칸 가운데 — FL-Q17(아주 큰 영역)
export function spotSlotRect(area: Rect, split: Split, slot: SnapSlot): Rect {
  const r = slotRect(area, split, slot), w = Math.min(CARD_MAX, r.w), h = Math.min(CARD_MAX, r.h)
  return { x: Math.round(r.x + (r.w - w) / 2), y: Math.round(r.y + (r.h - h) / 2), w, h }
}

export const sameRect = (a: Rect, b: Rect) => Math.abs(a.x - b.x) <= NEAR && Math.abs(a.y - b.y) <= NEAR && Math.abs(a.w - b.w) <= NEAR && Math.abs(a.h - b.h) <= NEAR

// 저장값(localStorage)에서 읽은 비율이 쓸 수 있는 값인지
export function validSplit(v: unknown): v is Split {
  const s = v as Split | undefined
  return !!s && typeof s === 'object' && (s.dir === 'col' || s.dir === 'row') && (['x', 'yl', 'yr', 'y', 'xt', 'xb'] as const).every((k) => Number.isFinite(s[k]) && s[k] > 0 && s[k] < 1)
}

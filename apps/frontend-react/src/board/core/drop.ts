import type { BoardItem, Pt, Rect } from './types'

// 끄는 카드의 겹침 대상 판정(A4-6a). 무엇을 할지(묶기·넣기)는 사용처가 정한다

export interface DropTargetOptions {
  inset: number // 대상 안쪽 판정 영역 = 사방 가장자리에서 이 비율을 뺀 곳(0.25 = 가운데 절반)
  dwellMs: number // 대상 위에 이만큼 머물면 armed
}
export const DEFAULT_DROP: DropTargetOptions = { inset: 0.25, dwellMs: 600 }

export const center = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
export const inRect = (p: Pt, r: Rect) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h

/** 사각형 안쪽(가장자리 inset 비율 제외) */
export const innerRect = (r: Rect, inset: number): Rect => ({ x: r.x + r.w * inset, y: r.y + r.h * inset, w: r.w * (1 - 2 * inset), h: r.h * (1 - 2 * inset) })

/** 끄는 사각형의 중심이 안쪽에 든 항목 중 맨 위(z 큰 것). 자기 자신은 뺀다 */
export function dropTargetAt(items: readonly BoardItem[], dragId: string, drag: Rect, inset: number): string | undefined {
  const c = center(drag)
  let best: BoardItem | undefined
  for (const it of items) {
    if (it.id === dragId || !inRect(c, innerRect(it, inset))) continue
    if (!best || it.z > best.z) best = it
  }
  return best?.id
}

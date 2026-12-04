import type { Cam } from '@/board/core/types'
import { GRID } from '../kinds'
import { ZONE_LABEL_H, type Rect } from './snap'

// 구역 카메라(카메라-1(과녁 = 가로 맞춤)·카메라-2(변 두 번 누르기)). 약속 = vault REF-react-rework-f5.md
// 두 기능이 같은 여백을 써야 네 변을 다 누른 구역에서 과녁을 눌러도 카메라가 그대로다(카메라-3(네 변 = 과녁))
export const CAM_PAD = 24 // 화면 px
export const CAM_PAD_TOP = CAM_PAD + ZONE_LABEL_H // 위 = 이름표 자리
export const CAM_PAD_BOTTOM = CAM_PAD + 48 // 아래 = 배율 알약 띠
export type Side = 't' | 'r' | 'b' | 'l'

// 카메라-1: 구역 가로가 여백 뺀 화면 가로를 채움. 세로가 남으면 가운데, 넘치면 이름표가 화면 위
export function focusCam(z: Rect, vw: number, vh: number, maxS: number): Cam {
  const bw = vw - 2 * CAM_PAD, bh = vh - CAM_PAD_TOP - CAM_PAD_BOTTOM
  const s = Math.min(maxS, bw / z.w)
  const tx = CAM_PAD + (bw - z.w * s) / 2 - z.x * s
  const ty = z.h * s <= bh ? CAM_PAD_TOP + (bh - z.h * s) / 2 - z.y * s : CAM_PAD_TOP - z.y * s
  return { s, tx, ty }
}

// 지금 화면(보드 좌표 v, 배율 s)에서 여백을 뺀 상자. 정수로 안쪽에 맞춤
export function viewBox(v: Rect, s: number): Rect {
  const x = Math.ceil(v.x + CAM_PAD / s), y = Math.ceil(v.y + CAM_PAD_TOP / s)
  return { x, y, w: Math.floor(v.x + v.w - CAM_PAD / s) - x, h: Math.floor(v.y + v.h - CAM_PAD_BOTTOM / s) - y }
}

const edgeOf = (r: Rect, side: Side) => (side === 'l' ? r.x : side === 'r' ? r.x + r.w : side === 't' ? r.y : r.y + r.h)
export function withEdge(r: Rect, side: Side, e: number): Rect {
  if (side === 'l') return { ...r, x: e, w: r.x + r.w - e }
  if (side === 'r') return { ...r, w: e - r.x }
  if (side === 't') return { ...r, y: e, h: r.y + r.h - e }
  return { ...r, h: e - r.y }
}

// 카메라-2: 변 하나를 상자 끝까지. 가는 길에 ok가 아니면(다른 구역·맞춘 카드 최소·안 들어가는 카드) 그 앞까지만.
// 격자 한 칸씩 가다가 처음 막힌 칸과 그 앞 사이를 1px까지 좁힌다(다른 구역에 딱 붙게)
export function reachEdge(r: Rect, side: Side, box: Rect, ok: (r: Rect) => boolean): Rect {
  const cur = edgeOf(r, side), to = edgeOf(box, side)
  if (cur === to) return r
  const dir = Math.sign(to - cur)
  let good = cur, bad: number | null = null
  for (let v = cur; v !== to; ) {
    v = dir > 0 ? Math.min(to, v + GRID) : Math.max(to, v - GRID)
    if (!ok(withEdge(r, side, v))) {
      bad = v
      break
    }
    good = v
  }
  while (bad !== null && Math.abs(bad - good) > 1) {
    const mid = Math.round((good + bad) / 2)
    if (ok(withEdge(r, side, mid))) good = mid
    else bad = mid
  }
  return withEdge(r, side, good)
}

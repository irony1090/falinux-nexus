import type { Cam } from '@/board/core/types'
import { GRID } from '../kinds'
import type { Rect } from './snap'

// 구역·카드 카메라: 맞춤(HD1·HD2, vault REF-move-mode.md "다음 묶음")·카메라-2(변 두 번 누르기, REF-react-rework-f5.md)
export const PILL_BAND = 40 // 화면 아래 배율 알약이 차지하는 높이(알약 30 + 띄움 8 + 여유) — 크기 라벨이 피함(작업M)
export const CAM_PAD_BOTTOM = 32 // 아래 = 배율 알약 띠(알약 38px에 살짝 가려도 됨, 12-07 사용자). 옆·위 = 0
export type Side = 't' | 'r' | 'b' | 'l'

// 맞춤(HD1·HD2): 100%로 다 들어가면 100%, 아니면 다 들어가는 가장 큰 배율. 아래 띠를 뺀 화면 가운데(옆·위 여백 0)
// label = 상자 위에 붙는 이름표 높이(화면 px, 구역 HD2). 이름표는 배율 0.5 아래에서만 같이 줄어듦(ZoneLayer KEEP)
export function fitCam(r: Rect, vw: number, vh: number, label = 0): Cam {
  const bh = vh - CAM_PAD_BOTTOM
  let s = Math.min(1, vw / r.w, (bh - label) / r.h)
  if (s < 0.5) s = Math.min(vw / r.w, bh / (r.h + 2 * label)) // 이름표 화면 높이 = label x s / 0.5
  const lh = label * Math.min(1, s / 0.5), top = (bh - (r.h * s + lh)) / 2 + lh
  return { s, tx: (vw - r.w * s) / 2 - r.x * s, ty: top - r.y * s }
}

// ZL1(이름표 따라오기): 이름표(보드 좌표 크기 w·h)의 왼쪽 아래 기준점. 평소 = 구역 왼쪽 위 바깥(r.x + inset, r.y)
// 평소 자리가 화면(vb)에서 잘리면: 구역이 다 보이면 구역 안 왼쪽 위 · 화면을 다 덮으면 화면 왼쪽 위 · 그 밖 = 구역의 보이는 부분에서 화면 가운데에 가장 가까운 모서리 안쪽
export type LabelAt = 'home' | 'in' | 'view' | 'tl' | 'tr' | 'bl' | 'br'
export function labelSpot(r: Rect, vb: Rect, w: number, h: number, inset: number, pad: number): { x: number; y: number; at: LabelAt } {
  const home = { x: r.x + inset, y: r.y }
  const inV = (x: number, y: number) => x >= vb.x && y - h >= vb.y && x + w <= vb.x + vb.w && y <= vb.y + vb.h
  if (inV(home.x, home.y)) return { ...home, at: 'home' }
  const x1 = Math.max(r.x, vb.x), y1 = Math.max(r.y, vb.y), x2 = Math.min(r.x + r.w, vb.x + vb.w), y2 = Math.min(r.y + r.h, vb.y + vb.h)
  if (x1 >= x2 || y1 >= y2) return { ...home, at: 'home' } // 구역이 화면 밖 = 안 보이니 그대로
  if (x1 === r.x && y1 === r.y && x2 === r.x + r.w && y2 === r.y + r.h) return { x: r.x + inset, y: r.y + pad + h, at: 'in' }
  if (x1 === vb.x && y1 === vb.y && x2 === vb.x + vb.w && y2 === vb.y + vb.h) return { x: vb.x + pad, y: vb.y + pad + h, at: 'view' }
  const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2
  const right = Math.abs(x2 - cx) < Math.abs(x1 - cx), bottom = Math.abs(y2 - cy) < Math.abs(y1 - cy)
  return { x: right ? x2 - pad - w : x1 + pad, y: bottom ? y2 - pad : y1 + pad + h, at: `${bottom ? 'b' : 't'}${right ? 'r' : 'l'}` as LabelAt }
}

// 지금 화면(보드 좌표 v, 배율 s)에서 아래 여백을 뺀 상자. 정수로 안쪽에 맞춤
export function viewBox(v: Rect, s: number): Rect {
  const x = Math.ceil(v.x), y = Math.ceil(v.y)
  return { x, y, w: Math.floor(v.x + v.w) - x, h: Math.floor(v.y + v.h - CAM_PAD_BOTTOM / s) - y }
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

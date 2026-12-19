import type { Cam } from '@/board/core/types'
import { GRID } from '../kinds'
import type { Rect } from './snap'

// 구역·카드 카메라: 맞춤(HD1·HD2, vault REF-move-mode.md "다음 묶음")·카메라-2(변 두 번 누르기, REF-react-rework-f5.md)
export const PILL_BAND = 40 // 화면 아래 배율 알약이 차지하는 높이(알약 30 + 띄움 8 + 여유) — 크기 라벨이 피함(작업M)
export const CAM_PAD_BOTTOM = 32 // 아래 = 배율 알약 띠(알약 38px에 살짝 가려도 됨, 12-07 사용자). 옆·위 = 0
export type Side = 't' | 'r' | 'b' | 'l'

// 맞춤(HD1·HD2): max(BZ 기준 배율, 12-19 전엔 100%)로 다 들어가면 max, 아니면 다 들어가는 가장 큰 배율. 아래 띠를 뺀 화면 가운데(옆·위 여백 0)
// label = 상자 위에 붙는 이름표 높이(화면 px, 구역 HD2). 이름표는 배율 0.5 아래에서만 같이 줄어듦(ZoneLayer KEEP)
export function fitCam(r: Rect, vw: number, vh: number, label = 0, max = 1): Cam {
  const bh = vh - CAM_PAD_BOTTOM
  let s = Math.min(max, vw / r.w, (bh - label) / r.h)
  if (s < 0.5) s = Math.min(max, vw / r.w, bh / (r.h + 2 * label)) // 이름표 화면 높이 = label x s / 0.5
  const lh = label * Math.min(1, s / 0.5), top = (bh - (r.h * s + lh)) / 2 + lh
  return { s, tx: (vw - r.w * s) / 2 - r.x * s, ty: top - r.y * s }
}

// ZL1(이름표 따라오기)·ZL2(바깥 우선): 이름표(보드 좌표 크기 w·h)의 왼쪽 아래 기준점. 늘 구역 바깥 — 안쪽에 두면 카드를 가림(12-09 신고)
// 세로 = 위 변 위에 자리가 있으면 위 · 없고 아래 변 밑에 자리가 있으면 아래(under, 매달림) · 둘 다 없으면 숨김(none)
// 화면 가운데 기준으로 위아래를 고르지 않음: 가운데를 지날 때마다 뒤집혀 튐(12-09 신고). 자리가 있는지로만 정함
// 가로 = 왼쪽 변이 보이면 변에서 inset · 왼쪽이 잘리고 오른쪽 변이 보이면 오른쪽 끝 · 둘 다 잘리면 화면 왼쪽 끝에서 pad
export type LabelAt = 'home' | 'top' | 'under' | 'none'
export const LABEL_HANG: ReadonlySet<string> = new Set(['under']) // 아래 변 밑에 매달린 자리 = 위 평평·아래 둥긂
export function labelSpot(r: Rect, vb: Rect, w: number, h: number, inset: number, pad: number): { x: number; y: number; at: LabelAt } {
  const home = { x: r.x + inset, y: r.y }
  const x1 = Math.max(r.x, vb.x), x2 = Math.min(r.x + r.w, vb.x + vb.w)
  if (x1 >= x2 || r.y >= vb.y + vb.h || r.y + r.h <= vb.y) return { ...home, at: 'home' } // 구역이 화면 밖 = 안 보이니 그대로
  const up = r.y - h >= vb.y, down = r.y + r.h + h <= vb.y + vb.h
  if (!up && !down) return { ...home, at: 'none' }
  const x = x1 === r.x ? home.x : x2 === r.x + r.w ? x2 - inset - w : x1 + pad
  return up ? { x, y: r.y, at: x === home.x ? 'home' : 'top' } : { x, y: r.y + r.h + h, at: 'under' }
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

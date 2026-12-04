import type { LineStyle, Pt, Rect } from './types'

// 연결선 경로(프로토 legacy/table/view/Links.tsx route에서 옮김). 자유 배치라 대상이 있는 쪽 가장자리로 나간다.

export type Side = 'l' | 'r' | 't' | 'b'
const NORM: Record<Side, Pt> = { r: { x: 1, y: 0 }, l: { x: -1, y: 0 }, b: { x: 0, y: 1 }, t: { x: 0, y: -1 } }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const END_INSET = 16 // 선 끝이 대상 모서리에 너무 붙지 않게

export interface Route {
  d: string // SVG path
  s: Pt // 시작점(A 가장자리)
  e: Pt // 끝점(B 가장자리)
  mid: Pt // 배지 놓을 자리
  side: Side // A에서 나가는 쪽
  dir: Pt // 끝 화살표 방향(단위 벡터)
}

/** A 안의 점 P(앵커)에서 B로 가는 선. P가 없으면 A 가운데. gap = path가 끝점보다 일찍 끝나는 길이(화살표 안쪽에서 끝냄, e는 그대로) */
export function route(A: Rect, B: Rect, style: LineStyle, P: Pt = { x: A.x + A.w / 2, y: A.y + A.h / 2 }, gap = 0): Route {
  const side: Side = B.x >= A.x + A.w + 8 ? 'r' : B.x + B.w <= A.x - 8 ? 'l' : B.y >= A.y + A.h ? 'b' : 't'
  const horiz = side === 'l' || side === 'r'
  const s: Pt = side === 'r' ? { x: A.x + A.w, y: P.y } : side === 'l' ? { x: A.x, y: P.y } : side === 'b' ? { x: P.x, y: A.y + A.h } : { x: P.x, y: A.y }
  const e: Pt = horiz
    ? { x: side === 'r' ? B.x : B.x + B.w, y: clamp(P.y, B.y + END_INSET, B.y + B.h - END_INSET) }
    : { x: clamp(P.x, B.x + END_INSET, B.x + B.w - END_INSET), y: side === 'b' ? B.y : B.y + B.h }
  const dir = NORM[side]
  const t = { x: e.x - dir.x * gap, y: e.y - dir.y * gap } // path 끝
  if (style === 'straight') {
    const L = Math.hypot(e.x - s.x, e.y - s.y) || 1, u = { x: (e.x - s.x) / L, y: (e.y - s.y) / L }
    return { d: `M${s.x},${s.y} L${e.x - u.x * gap},${e.y - u.y * gap}`, s, e, mid: { x: (s.x + e.x) / 2, y: (s.y + e.y) / 2 }, side, dir: u }
  }
  if (style === 'elbow') {
    if (horiz) {
      const mx = (s.x + e.x) / 2
      return { d: `M${s.x},${s.y} H${mx} V${e.y} H${t.x}`, s, e, mid: { x: mx, y: (s.y + e.y) / 2 }, side, dir }
    }
    const my = (s.y + e.y) / 2
    return { d: `M${s.x},${s.y} V${my} H${e.x} V${t.y}`, s, e, mid: { x: (s.x + e.x) / 2, y: my }, side, dir }
  }
  const n = NORM[side], k = clamp(Math.hypot(e.x - s.x, e.y - s.y) * 0.4, 40, 160)
  const c1 = { x: s.x + n.x * k, y: s.y + n.y * k }, c2 = { x: e.x - n.x * k, y: e.y - n.y * k }
  const mid = { x: 0.125 * s.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * e.x, y: 0.125 * s.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * e.y }
  return { d: `M${s.x},${s.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${t.x},${t.y}`, s, e, mid, side, dir }
}

/** 선 끝 사각형 c를 영역 w 안으로: 겹치면 겹친 부분, 안 겹치면 c 가운데에서 가장 가까운 w 가장자리 점(크기 0) */
export function clampRect(c: Rect, w: Rect): Rect {
  const x0 = Math.max(c.x, w.x), y0 = Math.max(c.y, w.y), x1 = Math.min(c.x + c.w, w.x + w.w), y1 = Math.min(c.y + c.h, w.y + w.h)
  if (x1 > x0 && y1 > y0) return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
  return { x: clamp(c.x + c.w / 2, w.x, w.x + w.w), y: clamp(c.y + c.h / 2, w.y, w.y + w.h), w: 0, h: 0 }
}

/** r에서 o와 겹친 부분을 뺀 사각형들(서로 안 겹침, 최대 4개: 위·아래·왼쪽·오른쪽) */
export function minusRect(r: Rect, o: Rect): Rect[] {
  const x0 = Math.max(r.x, o.x), y0 = Math.max(r.y, o.y), x1 = Math.min(r.x + r.w, o.x + o.w), y1 = Math.min(r.y + r.h, o.y + o.h)
  if (x1 <= x0 || y1 <= y0) return [r]
  const out: Rect[] = []
  if (y0 > r.y) out.push({ x: r.x, y: r.y, w: r.w, h: y0 - r.y })
  if (y1 < r.y + r.h) out.push({ x: r.x, y: y1, w: r.w, h: r.y + r.h - y1 })
  if (x0 > r.x) out.push({ x: r.x, y: y0, w: x0 - r.x, h: y1 - y0 })
  if (x1 < r.x + r.w) out.push({ x: x1, y: y0, w: r.x + r.w - x1, h: y1 - y0 })
  return out
}

// 선 양 끝 항목 안쪽을 가리는 클립(evenodd path): A·B를 감싼 테두리(pad만큼 넓힘)에서 A·B를 뺀 모양.
// 재발 방지: 구멍끼리 겹치면 evenodd가 겹친 곳을 다시 드러내므로 B는 A와 안 겹치는 조각으로 나눈다
export function endClip(A: Rect, B: Rect, pad: number): string {
  const x0 = Math.min(A.x, B.x) - pad, y0 = Math.min(A.y, B.y) - pad, x1 = Math.max(A.x + A.w, B.x + B.w) + pad, y1 = Math.max(A.y + A.h, B.y + B.h) + pad
  const box = (r: Rect) => `M${r.x},${r.y}H${r.x + r.w}V${r.y + r.h}H${r.x}Z`
  return [{ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, A, ...minusRect(B, A)].map(box).join('')
}

/** 끝점 e에 방향 d로 놓는 삼각형 화살표 */
export function arrowPath(e: Pt, d: Pt, size = 9): string {
  const bx = e.x - d.x * size, by = e.y - d.y * size, px = -d.y * size * 0.5, py = d.x * size * 0.5
  return `M${e.x},${e.y} L${bx + px},${by + py} L${bx - px},${by - py} Z`
}

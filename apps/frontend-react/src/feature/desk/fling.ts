import type { FlingMotion } from '../../board/core/fling'
import type { Pt, Rect } from '../../board/core/types'
import type { FlingSide, FlingTilt } from './zone/flingZone'

// FL(던져 맞추기) 판정·닿는 곳 — 규칙 = vault REF-fling.md, 감각 숫자 = 시안 FL-A에서 사용자가 정함(12-10)
export const FLING_V = 1.5 // 이 속도(화면 px/ms) 이상이면 던지기
export const FLING_WIN_MS = 80 // 놓기 직전 이 구간으로 잼(= gesture.ts VEL_WINDOW, 측정은 보드가 함)
export const FLING_TURN_DEG = 30 // 그 구간 앞·뒤 절반 방향 차가 이 안쪽이어야
export const FLING_MIN_DRAG = 40 // 누른 곳 -> 놓은 곳 화면 px 이상
export const FLING_CORNER = 0.2 // 꼭지점 범위(화면 그 변의 비율)
export const FLING_TILT_DEG = 15 // 1/4 위아래(좌우)를 가르는 기울기
export const FLING_EDGE_GAP = 8 // 카메라 끝과 카드 사이(화면 px)
const CORNER_AXIS = 0.12 // 수직 성분(단위 벡터)이 이 이하면 꼭지점 판정 안 함
const AXIS_EPS = 1e-3 // 이보다 작은 방향 성분 = 그 축으로 안 움직임
const SPOT_RANK_PX = 0.5 // 같은 거리 판정 폭(화면 px): 이 안이면 구역 우선(FL-Q16)

export const isFling = (m: FlingMotion | undefined): m is FlingMotion => !!m && m.v >= FLING_V && m.turn <= FLING_TURN_DEG && m.dist >= FLING_MIN_DRAG

export interface FlingArea { id: string; kind: 'zone' | 'spot'; rect: Rect }
export interface FlingInput {
  card: Rect // 놓는 순간 카드(보드 좌표)
  dir: Pt // 단위 방향
  view: Rect // 지금 화면이 보는 보드 영역
  s: number // 배율
  areas: readonly FlingArea[]
  grid: number
}
export type FlingHit =
  | { kind: 'edge'; x: number; y: number; corner: boolean } // 카메라 끝에 멈춤(카드 새 자리, 크기 그대로)
  | { kind: 'area'; id: string; areaKind: 'zone' | 'spot'; side: FlingSide; tilt: FlingTilt; inside: boolean }

const isLR = (s: FlingSide) => s === 'l' || s === 'r'
const tiltOf = (d: Pt, side: FlingSide): FlingTilt => {
  const t = isLR(side) ? d.y : d.x, k = Math.sin((FLING_TILT_DEG * Math.PI) / 180)
  return t > k ? 1 : t < -k ? -1 : 0
}
const contains = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
// 한 축에서 카드 [p, p+len]이 영역 [rp, rp+rl]과 겹치는 이동 거리 구간
const span = (p: number, len: number, rp: number, rl: number, v: number): [number, number] | null => {
  if (Math.abs(v) < AXIS_EPS) return p + len > rp && p < rp + rl ? [-Infinity, Infinity] : null
  const a = (rp - (p + len)) / v, b = (rp + rl - p) / v
  return v > 0 ? [a, b] : [b, a]
}
const zonesFirst = (areas: readonly FlingArea[]) => [...areas.filter((a) => a.kind === 'zone'), ...areas.filter((a) => a.kind === 'spot')]

export function flingHit(i: FlingInput): FlingHit {
  const { card: c, dir: d, view: v, s, grid } = i
  const areas = zonesFirst(i.areas)
  // 1. 안에서 던짐 = 카드 가운데 점이 든 영역(구역 먼저), 쪽 = 방향의 큰 축
  const inA = areas.find((a) => contains(a.rect, c.x + c.w / 2, c.y + c.h / 2))
  if (inA) {
    const side: FlingSide = Math.abs(d.x) >= Math.abs(d.y) ? (d.x > 0 ? 'r' : 'l') : d.y > 0 ? 'b' : 't'
    return { kind: 'area', id: inA.id, areaKind: inA.kind, side, tilt: tiltOf(d, side), inside: true }
  }
  // 2. 밖에서 던짐 = 카메라 끝보다 먼저 닿는 영역(FL-Q5), 쪽 = 들어간 벽(FL-Q9)
  const gap = FLING_EDGE_GAP / s
  const loX = v.x + gap, hiX = v.x + v.w - gap - c.w, loY = v.y + gap, hiY = v.y + v.h - gap - c.h
  const sx = d.x > AXIS_EPS ? (hiX - c.x) / d.x : d.x < -AXIS_EPS ? (loX - c.x) / d.x : Infinity
  const sy = d.y > AXIS_EPS ? (hiY - c.y) / d.y : d.y < -AXIS_EPS ? (loY - c.y) / d.y : Infinity
  const near = Math.min(sx, sy), sCam = Number.isFinite(near) ? Math.max(0, near) : 0 // 이미 끝 밖·화면보다 큼 = 0(뒤로 안 감)
  let best: { a: FlingArea; side: FlingSide; rank: number } | undefined
  for (const a of areas) {
    const r = a.rect, ax = span(c.x, c.w, r.x, r.w, d.x), ay = span(c.y, c.h, r.y, r.h, d.y)
    if (!ax || !ay) continue
    if (r.x >= v.x + v.w || r.x + r.w <= v.x || r.y >= v.y + v.h || r.y + r.h <= v.y) continue // 화면에 안 보이는 영역(끝을 넘겨 끈 카드가 닿아 있어도, FL-Q5)
    let en = Math.max(ax[0], ay[0]), wallX = ax[0] > ay[0]
    const ex = Math.min(ax[1], ay[1])
    if (en > ex || ex <= 0 || en > sCam) continue
    if (en < 0) {
      // 이미 걸쳐 있는 영역(가운데는 밖): 카드 가운데가 그 영역으로 들어가는 방향일 때만 대상 — 반대쪽·벽을 따라 던지면 지나감(FL-B2)
      const cx = span(c.x + c.w / 2, 0, r.x, r.w, d.x), cy = span(c.y + c.h / 2, 0, r.y, r.h, d.y)
      if (!cx || !cy || Math.max(cx[0], cy[0]) > Math.min(cx[1], cy[1]) || Math.min(cx[1], cy[1]) <= 0) continue
      wallX = cx[0] > cy[0] // 쪽 = 가운데가 넘는 벽
      en = 0
    }
    const side: FlingSide = wallX ? (d.x > 0 ? 'l' : 'r') : d.y > 0 ? 't' : 'b'
    const rank = en + (a.kind === 'zone' ? 0 : SPOT_RANK_PX / s)
    if (!best || rank < best.rank) best = { a, side, rank }
  }
  if (best) return { kind: 'area', id: best.a.id, areaKind: best.a.kind, side: best.side, tilt: tiltOf(d, best.side), inside: false }
  // 4. 카메라 끝: 먼저 닿는 변, 옆 변이 가까우면 꼭지점(FL-Q10), 그 뒤 격자 안쪽으로(FL-Q18)
  let x = c.x + d.x * sCam, y = c.y + d.y * sCam, cornerX = false, cornerY = false
  const hitX = sx <= sy
  // 놓는 순간 이미 끝을 넘어 있던 카드(끌다 보면 카드 반대쪽이 화면 밖)는 끝 안쪽으로 되돌림 — 던진 카드는 늘 화면 안에 다 보이게
  if (hitX && loX <= hiX) x = d.x > 0 ? hiX : loX
  if (!hitX && loY <= hiY) y = d.y > 0 ? hiY : loY
  if (hitX && Math.abs(d.y) > CORNER_AXIS && (d.y > 0 ? hiY - y : y - loY) <= v.h * FLING_CORNER) (y = d.y > 0 ? hiY : loY), (cornerY = true)
  if (!hitX && Math.abs(d.x) > CORNER_AXIS && (d.x > 0 ? hiX - x : x - loX) <= v.w * FLING_CORNER) (x = d.x > 0 ? hiX : loX), (cornerX = true)
  return { kind: 'edge', x: snapIn(x, d.x, hitX || cornerX, loX, hiX, grid), y: snapIn(y, d.y, !hitX || cornerY, loY, hiY, grid), corner: cornerX || cornerY }
}

// 끝에 붙은 축 = 끝을 넘지 않는 쪽으로 올림·내림. 아닌 축 = 가까운 격자, 화면을 넘으면 안쪽으로
function snapIn(p: number, dv: number, atEdge: boolean, lo: number, hi: number, g: number) {
  const down = Math.floor(p / g) * g, up = Math.ceil(p / g) * g
  if (atEdge) return dv > 0 ? down : up
  const r = Math.round(p / g) * g
  if (lo > hi) return r // 카드가 화면보다 큼
  return r > hi ? Math.floor(hi / g) * g : r < lo ? Math.ceil(lo / g) * g : r
}

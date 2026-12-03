import type { Zoom } from './camera'
import { bounds } from './layout'
import type { BoardItem, Cam, Pt, Rect } from './types'

// 관성(R2)·자석(R6, 2차 N1~N7) 계산. 수치 = 레거시 글로벌 지도 I10(REF-v2-impl.md), 자석 = REF-util-board.md 9·11절

export interface Inertia { tau: number; min: number; max: number; stop: number } // tau = 감속 시간(초), 나머지 px/s
export const DEFAULT_INERTIA: Inertia = { tau: 0.35, min: 100, max: 5000, stop: 20 }

/** 뗄 때 속도 -> 관성 시작 속도. 느리면 undefined(관성 없음), 빠르면 상한으로 줄임 */
export function flingStart(v: Pt, o: Inertia = DEFAULT_INERTIA): Pt | undefined {
  const sp = Math.hypot(v.x, v.y)
  if (!o.tau || sp < o.min) return undefined
  const c = Math.min(1, o.max / sp)
  return { x: v.x * c, y: v.y * c }
}

/** dt초 동안의 관성 이동. 지수 감속: 이동 거리 = v * tau * (1 - e^(-dt/tau)) */
export function flingStep(v: Pt, dt: number, o: Inertia = DEFAULT_INERTIA): { d: Pt; v: Pt | undefined } {
  const decay = Math.exp(-dt / o.tau)
  const k = o.tau * (1 - decay)
  const nv = { x: v.x * decay, y: v.y * decay }
  return { d: { x: v.x * k, y: v.y * k }, v: Math.hypot(nv.x, nv.y) < o.stop ? undefined : nv }
}

export interface MagnetOptions {
  distance: number // 범위 끝 너머로 화면 크기 대비 이만큼 끌면 다음 카드(0~1, N3)
  speed: number // 끝에 닿은 채 이 속도(px/s) 이상 튕기면 거리가 모자라도 다음 카드
  cone: number // 방향 허용 각(도, 한쪽)
  margin: number // N4 카드(묶음)와 화면 사이 여백(화면 px, 사방). 바뀌면 지금 카드를 다시 맞춘다
  // 맞춤 방식: scale = 카드 기준(카드 본래 크기의 몇 배, 넘치면 카드 안에서 이동) / maxWidth = 화면 기준(화면 가로 - 마진, 상한 px).
  // 둘 다 주면 scale 우선, 둘 다 없으면 scale 1
  scale?: number
  maxWidth?: number
  groups?: readonly (readonly string[])[] // N6 한 화면에 같이 맞출 카드 묶음
  resist: number // N3 범위 끝 너머로 끈 양 중 화면이 따라가는 비율
  unlock: number // 끌기 축 고정을 푸는 각도(도): 처음부터 끈 방향이 고정 축에서 이만큼 벗어나면 대각선으로
}
export const DEFAULT_MAGNET: MagnetOptions = { distance: 0.2, speed: 400, cone: 45, margin: 16, resist: 0.35, unlock: 25 }
export const DEFAULT_MAGNET_SCALE = 1

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/** N6: 자석이 맞추는 단위. 묶음 = 묶인 카드 전체 사각형, id = 묶음 첫 카드. 묶음에 없는 카드는 혼자 한 단위 */
export interface MagnetUnit extends BoardItem { ids: readonly string[] }

export function magnetUnits(items: readonly BoardItem[], groups: MagnetOptions['groups'] = []): MagnetUnit[] {
  const byId = new Map(items.map((it) => [it.id, it]))
  const seen = new Set<string>(), out: MagnetUnit[] = []
  for (const g of groups) {
    const its = g.map((id) => byId.get(id)).filter((it): it is BoardItem => !!it && !seen.has(it.id))
    if (!its.length) continue
    for (const it of its) seen.add(it.id)
    out.push({ ...bounds(its)!, id: its[0].id, z: 0, ids: its.map((it) => it.id) })
  }
  for (const it of items) if (!seen.has(it.id)) out.push({ id: it.id, x: it.x, y: it.y, w: it.w, h: it.h, z: it.z, ids: [it.id] })
  return out
}

export const unitOf = (units: readonly MagnetUnit[], id: string | undefined) => (id ? units.find((u) => u.ids.includes(id)) : undefined)

export type Range = [lo: number, hi: number]
export interface MagnetRange { x: Range; y: Range }

/** 한 축 이동 범위: hi = 시작 끝이 마진에, lo = 반대 끝이 반대 마진에 닿음. 화면보다 작으면 둘 다 가운데 */
function axisRange(start: number, len: number, view: number, s: number, margin: number): Range {
  const hi = margin - start * s, lo = view - margin - (start + len) * s
  if (lo >= hi) {
    const c = view / 2 - (start + len / 2) * s
    return [c, c]
  }
  return [lo, hi]
}

/** N2: 카메라 이동 범위(tx·ty). 화면보다 큰 축만 카드 끝에서 끝까지 움직일 수 있다 */
export const magnetRange = (r: Rect, vp: { w: number; h: number }, s: number, margin: number): MagnetRange => ({
  x: axisRange(r.x, r.w, vp.w, s, margin),
  y: axisRange(r.y, r.h, vp.h, s, margin),
})

/** 맞춤 배율. scale(카드 기준)이 있거나 maxWidth가 없으면 scale, 아니면 화면 가로 - 마진 x 2(상한 maxWidth) */
export function magnetScale(r: Rect, vp: { w: number }, o: Pick<MagnetOptions, 'margin' | 'maxWidth' | 'scale'>, z: Zoom) {
  if (o.scale != null || o.maxWidth == null) return clamp(o.scale ?? DEFAULT_MAGNET_SCALE, z.min, z.max)
  return clamp(Math.min(vp.w - o.margin * 2, o.maxWidth) / r.w, z.min, z.max)
}

// B1 follow(자석 카메라 규칙): always = 항상 맞춤 위치로 / ifHidden = 지금 배율로 마진까지 다 보이면 카메라 그대로·선택만
export interface CameraOptions { follow: 'always' | 'ifHidden' }
export const DEFAULT_CAMERA: CameraOptions = { follow: 'always' }

/** ifHidden 이동 범위: 축마다 단위가 마진 안에 다 보이는 카메라 위치 전체(넘치는 축은 magnetRange와 같음) */
export function magnetZone(r: Rect, vp: { w: number; h: number }, s: number, margin: number): MagnetRange {
  const ax = (start: number, len: number, view: number): Range => {
    const hi = margin - start * s, lo = view - margin - (start + len) * s
    return [Math.min(lo, hi), Math.max(lo, hi)]
  }
  return { x: ax(r.x, r.w, vp.w), y: ax(r.y, r.h, vp.h) }
}

const within = (v: number, [lo, hi]: Range) => v >= lo - 0.5 && v <= hi + 0.5

/** 그 카메라에서 사각형이 마진까지 화면 안에 다 들어오는지 */
export function rectVisible(r: Rect, k: Cam, vp: { w: number; h: number }, margin: number) {
  const x0 = k.tx + r.x * k.s, y0 = k.ty + r.y * k.s
  return x0 >= margin - 0.5 && y0 >= margin - 0.5 && x0 + r.w * k.s <= vp.w - margin + 0.5 && y0 + r.h * k.s <= vp.h - margin + 0.5
}

/** ifHidden에서 카메라를 그대로 둘지: 배율이 맞춤 배율과 같고, 단위 범위(zone) 안이고, 고른 카드가 다 보임 */
export function keepCamera(k: Cam, unit: Rect, card: Rect, vp: { w: number; h: number }, o: Pick<MagnetOptions, 'margin' | 'maxWidth' | 'scale'>, z: Zoom) {
  if (Math.abs(k.s - magnetScale(unit, vp, o, z)) > 1e-3) return false
  const zn = magnetZone(unit, vp, k.s, o.margin)
  return within(k.tx, zn.x) && within(k.ty, zn.y) && rectVisible(card, k, vp, o.margin)
}

export type Align = 'start' | 'end'

/** N1·N2: 맞춘 카메라. 넘치는 축은 align 끝에서 시작(start = 왼쪽·위끝, end = 오른쪽·아래끝), 안 넘치면 가운데 */
export function magnetFit(r: Rect, vp: { w: number; h: number }, o: Pick<MagnetOptions, 'margin' | 'maxWidth' | 'scale'>, z: Zoom, align: { x?: Align; y?: Align } = {}): Cam {
  const s = magnetScale(r, vp, o, z)
  const rg = magnetRange(r, vp, s, o.margin)
  return { s, tx: align.x === 'end' ? rg.x[0] : rg.x[1], ty: align.y === 'end' ? rg.y[0] : rg.y[1] }
}

/** N3: 범위 밖으로 나간 양은 resist 비율만큼만 따라감 */
export const rubber = (v: number, [lo, hi]: Range, resist: number) => (v > hi ? hi + (v - hi) * resist : v < lo ? lo + (v - lo) * resist : v)

const overOf = (v: number, [lo, hi]: Range) => (v > hi ? v - hi : v < lo ? v - lo : 0)

/**
 * N3: 끌기를 뗄 때 넘어갈 방향(가려는 카드 쪽, 길이 1). 넘어가지 않으면 undefined.
 * raw = 손가락을 그대로 따른 카메라 위치, cur = 지금 위치, v = 뗄 때 속도. 고정된 축만 쓰려면 다른 축 raw·v를 범위 안·0으로 넘긴다.
 * ① 범위 끝 너머로 화면 distance 이상 끌었으면 그 반대쪽 ② 끝에 닿은 축에서 바깥쪽으로 speed 이상 튕겼으면 그 반대쪽(끝에 안 닿은 축은 관성 몫)
 */
export function magnetExit(raw: Pt, cur: Pt, rg: MagnetRange, v: Pt, view: { w: number; h: number }, o: Pick<MagnetOptions, 'distance' | 'speed'>): Pt | undefined {
  const over = { x: overOf(raw.x, rg.x), y: overOf(raw.y, rg.y) }
  const norm = (p: Pt) => {
    const L = Math.hypot(p.x, p.y)
    return L ? { x: -p.x / L, y: -p.y / L } : undefined
  }
  if (Math.abs(over.x) >= view.w * o.distance || Math.abs(over.y) >= view.h * o.distance) return norm(over)
  const atEdge = (c: number, vel: number, [lo, hi]: Range) => (vel > 0 ? c >= hi - 0.5 : c <= lo + 0.5)
  const e = { x: atEdge(cur.x, v.x, rg.x) ? v.x : 0, y: atEdge(cur.y, v.y, rg.y) ? v.y : 0 }
  return Math.hypot(e.x, e.y) >= o.speed ? norm(e) : undefined
}

/** 축 고정: 처음부터 끈 양(d)이 고정 축에서 unlock도 이상 벗어났는지 */
export function axisUnlocked(d: Pt, axis: 'x' | 'y', unlock: number) {
  const along = Math.abs(axis === 'x' ? d.x : d.y), across = Math.abs(axis === 'x' ? d.y : d.x)
  return Math.atan2(across, along) * (180 / Math.PI) >= unlock
}

const center = (r: BoardItem): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

/** from 카드에서 dir 방향 ±cone 안의 가장 가까운 카드(중심 거리). 없으면 undefined */
export function nearestInDirection(items: readonly BoardItem[], fromId: string, dir: Pt, cone = DEFAULT_MAGNET.cone): BoardItem | undefined {
  const from = items.find((x) => x.id === fromId)
  if (!from) return undefined
  const c0 = center(from), cos = Math.cos((cone * Math.PI) / 180)
  let best: BoardItem | undefined, bestD = Infinity
  for (const it of items) {
    if (it.id === fromId) continue
    const c = center(it), dx = c.x - c0.x, dy = c.y - c0.y, d = Math.hypot(dx, dy)
    if (!d || (dx * dir.x + dy * dir.y) / d < cos) continue
    if (d < bestD) [best, bestD] = [it, d]
  }
  return best
}

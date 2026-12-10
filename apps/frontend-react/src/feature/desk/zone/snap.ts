import type { Card, SnapSlot, SplitDir, Zone } from '../api/desk.api'
import { KINDS } from '../kinds'

// 구역 안 맞춤(가장자리 스냅)의 계산 — 서버 internal/supervisor/board/snap.go와 식이 같아야 한다(약속 = vault REF-react-rework-f5.md "S5(서버 보강) 약속" · 위아래 나눔 = REF-fling.md FL-1(칸 구조 확장))
// 맞춘 카드의 자리·크기는 저장한 값이 아니라 구역 자리 + 나눔 + 칸에서 나온다. 여기 값은 끄는 동안의 미리보기용이고 정답은 서버 응답

export const SNAP_GAP = 8 // 구역 벽·경계선과 카드 사이
export const SPLIT_SHARE = 0.15 // 경계선을 끌어도 한쪽 칸은 구역의 이만큼 이상
export const ZONE_LABEL_H = 40 // 구역 위 변 바깥 라벨 띠(다른 구역이 못 덮음)
export const ZONE_MIN = 208 // 구역 최소 한 변(서버 200을 16px 격자에 맞춰 올림)
export const ZONE_MAX = 20000
export const SHARE_AT = 0.5 // 카드 넓이의 이만큼이 구역 위면 그 구역의 카드(구역-6(50% 이상))

export interface Rect { x: number; y: number; w: number; h: number }
// 나눔: dir 방향의 경계선 셋만 칸 계산에 쓴다. col = 세로 경계선 x + 열마다 yl·yr, row = 가로 경계선 y + 행마다 xt·xb
export interface Split { dir: SplitDir; x: number; yl: number; yr: number; y: number; xt: number; xb: number }
export interface Size { w: number; h: number }
export interface Snapped { slot: SnapSlot; min: Size }

// 먼저 나눈 축(main)과 그 안에서 다시 나눈 축(sub)에서의 자리. 0 = 전체, 1 = 앞(왼쪽·위), 2 = 뒤
type Cell = { main: 0 | 1 | 2; sub: 0 | 1 | 2 }
const COL: Partial<Record<SnapSlot, Cell>> = { l: { main: 1, sub: 0 }, r: { main: 2, sub: 0 }, full: { main: 0, sub: 0 }, tl: { main: 1, sub: 1 }, bl: { main: 1, sub: 2 }, tr: { main: 2, sub: 1 }, br: { main: 2, sub: 2 } }
const ROW: Partial<Record<SnapSlot, Cell>> = { t: { main: 1, sub: 0 }, b: { main: 2, sub: 0 }, full: { main: 0, sub: 0 }, tl: { main: 1, sub: 1 }, tr: { main: 1, sub: 2 }, bl: { main: 2, sub: 1 }, br: { main: 2, sub: 2 } }
const FULL: Cell = { main: 0, sub: 0 }
const cellOf = (dir: SplitDir, slot: SnapSlot): Cell => (dir === 'row' ? ROW : COL)[slot] ?? FULL // 그 방향에 없는 칸은 꽉으로(서버는 저장하지 않음)
export const SLOT_LABEL: Record<SnapSlot, string> = { l: '1/2', r: '1/2', t: '1/2', b: '1/2', full: '꽉', tl: '1/4', tr: '1/4', bl: '1/4', br: '1/4' }

// 그 칸이 요구하는 방향(l·r = col, t·b = row). null = 어느 방향이든(꽉·네 귀)
export const slotDir = (slot: SnapSlot): SplitDir | null => (slot === 'l' || slot === 'r' ? 'col' : slot === 't' || slot === 'b' ? 'row' : null)
export const slotIn = (dir: SplitDir, slot: SnapSlot) => !!(dir === 'row' ? ROW : COL)[slot]

export const splitOf = (z: Zone): Split => ({ dir: z.splitDir ?? 'col', x: z.splitX, yl: z.splitYl, yr: z.splitYr, y: z.splitY ?? 0.5, xt: z.splitXt ?? 0.5, xb: z.splitXb ?? 0.5 })
export const sameSplit = (a: Split, b: Split) => a.dir === b.dir && a.x === b.x && a.yl === b.yl && a.yr === b.yr && a.y === b.y && a.xt === b.xt && a.xb === b.xb
const cut = (len: number, ratio: number) => Math.round(len * ratio) // 그 변의 시작에서 경계선까지(px)
// x·y를 맞바꿈: row 구역은 맞바꿔서 col 식 하나로 계산한 뒤 되돌린다(서버 turn과 같음)
const turn = (r: Rect): Rect => ({ x: r.y, y: r.x, w: r.h, h: r.w })
const lines = (sp: Split) => (sp.dir === 'row' ? { main: sp.y, a: sp.xt, b: sp.xb } : { main: sp.x, a: sp.yl, b: sp.yr })
const withLines = (sp: Split, main: number, a: number, b: number): Split => (sp.dir === 'row' ? { ...sp, y: main, xt: a, xb: b } : { ...sp, x: main, yl: a, yr: b })

export function slotRect(zone: Rect, sp: Split, slot: SnapSlot): Rect {
  const s = cellOf(sp.dir, slot), row = sp.dir === 'row', z = row ? turn(zone) : zone, ln = lines(sp)
  let x0 = z.x + SNAP_GAP, x1 = z.x + z.w - SNAP_GAP, sub = ln.a
  if (s.main === 1) x1 = z.x + cut(z.w, ln.main) - SNAP_GAP / 2
  else if (s.main === 2) (x0 = z.x + cut(z.w, ln.main) + SNAP_GAP / 2), (sub = ln.b)
  let y0 = z.y + SNAP_GAP, y1 = z.y + z.h - SNAP_GAP
  if (s.sub === 1) y1 = z.y + cut(z.h, sub) - SNAP_GAP / 2
  else if (s.sub === 2) y0 = z.y + cut(z.h, sub) + SNAP_GAP / 2
  const out = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
  return row ? turn(out) : out
}

// 맞춘 카드가 전부 종류 최소 이상인지(구역 크기를 줄일 때 = 비율 그대로)
export const slotsFit = (zone: Rect, sp: Split, cards: readonly Snapped[]) =>
  cards.every((c) => {
    const r = slotRect(zone, sp, c.slot)
    return r.w >= c.min.w && r.h >= c.min.h
  })

// 지금 방향의 경계선을 맞춘 카드가 모두 들어가는 범위 안으로(범위 안이면 그대로). null = 어떻게 놓아도 안 들어감
export function clampSplit(zone: Rect, sp: Split, cards: readonly Snapped[]): Split | null {
  const row = sp.dir === 'row', z = row ? turn(zone) : zone
  const need = (main: number, sub: number, w: boolean) =>
    cards.reduce((n, c) => {
      const s = cellOf(sp.dir, c.slot), mw = row ? c.min.h : c.min.w, mh = row ? c.min.w : c.min.h
      if (w) return s.main === main ? Math.max(n, mw) : n
      return s.main === main && s.sub === sub ? Math.max(n, mh) : n
    }, 0)
  let ok = true
  const fit = (len: number, ratio: number, before: number, after: number) => {
    const share = Math.ceil(len * SPLIT_SHARE), pad = SNAP_GAP + SNAP_GAP / 2
    const lo = Math.max(before, share) + pad, hi = len - Math.max(after, share) - pad, at = cut(len, ratio)
    if (lo > hi) ok = false
    else if (at < lo) return lo / len
    else if (at > hi) return hi / len
    return ratio
  }
  const ln = lines(sp)
  const out = withLines(sp, fit(z.w, ln.main, need(1, 0, true), need(2, 0, true)), fit(z.h, ln.a, need(1, 1, false), need(1, 2, false)), fit(z.h, ln.b, need(2, 1, false), need(2, 2, false)))
  return ok && slotsFit(zone, out, cards) ? out : null
}

// 구역 크기가 바뀔 때 맞추지 않은 카드를 새 구역 안으로(크기 그대로). null = 줄인 쪽으로 안 들어감
export function pushIn(card: Rect, old: Rect, zone: Rect): Rect | null {
  const axis = (pos: number, size: number, oldLen: number, lo: number, len: number) => {
    if (size > len - 2 * SNAP_GAP) return len >= oldLen ? pos : null
    return Math.max(lo + SNAP_GAP, Math.min(pos, lo + len - SNAP_GAP - size))
  }
  const x = axis(card.x, card.w, old.w, zone.x, zone.w), y = axis(card.y, card.h, old.h, zone.y, zone.h)
  return x === null || y === null ? null : { ...card, x, y }
}

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const withLabel = (r: Rect): Rect => ({ x: r.x, y: r.y - ZONE_LABEL_H, w: r.w, h: r.h + ZONE_LABEL_H })
// 두 구역이 겹치거나 한쪽 라벨 띠를 다른 쪽이 덮는지
export const zonesClash = (a: Rect, b: Rect) => overlaps(withLabel(a), b) || overlaps(withLabel(b), a)
export const clashesAny = (rect: Rect, zones: readonly Zone[], self?: number) => zones.some((z) => z.id !== self && zonesClash(rect, z))

// 카드 넓이 중 구역 위에 있는 비율
export function shareIn(card: Rect, zone: Rect) {
  const w = Math.min(card.x + card.w, zone.x + zone.w) - Math.max(card.x, zone.x)
  const h = Math.min(card.y + card.h, zone.y + zone.h) - Math.max(card.y, zone.y)
  return w <= 0 || h <= 0 || card.w <= 0 || card.h <= 0 ? 0 : (w * h) / (card.w * card.h)
}

export const snappedOf = (cards: Iterable<Card>, zoneId: number, skip?: number): Snapped[] =>
  [...cards].filter((c) => c.snap && c.zoneId === zoneId && c.id !== skip).map((c) => ({ slot: c.snap!.slot, min: KINDS[c.kind].min }))

const EDGE = 36 // 벽에서 이 안(화면 px)이면 맞춤 후보
// 포인터 자리 -> 맞춤 칸. 왼쪽·오른쪽 벽 = 반(위·아래 1/4 구간은 귀), 위·아래 벽 가운데 = 위·아래 반(양 끝 1/4은 귀). s = 지금 배율
// 꽉은 칸이 아니라 시간으로: 위 벽 가운데에 더 머물면 꽉(FL-Q12(머물러 맞추기도 바꿈), zone.store hoverSnap)
export function snapSlotAt(zone: Rect, p: { x: number; y: number }, s: number): SnapSlot | null {
  if (p.x < zone.x || p.x > zone.x + zone.w || p.y < zone.y || p.y > zone.y + zone.h) return null
  const t = EDGE / s
  const L = p.x - zone.x < t, R = zone.x + zone.w - p.x < t, T = p.y - zone.y < t, B = zone.y + zone.h - p.y < t
  const top = p.y - zone.y < zone.h / 4, bot = zone.y + zone.h - p.y < zone.h / 4, left = p.x - zone.x < zone.w / 4, right = zone.x + zone.w - p.x < zone.w / 4
  if (L) return top ? 'tl' : bot ? 'bl' : 'l'
  if (R) return top ? 'tr' : bot ? 'br' : 'r'
  if (T) return left ? 'tl' : right ? 'tr' : 't'
  if (B) return left ? 'bl' : right ? 'br' : 'b'
  return null
}

// 구역을 rect·sp로 바꾸면 그 위 카드가 갈 자리(서버 fitZoneCards·setZoneSplit과 같은 규칙). null = 그렇게는 못 바꿈(서버가 400)
export function previewZone(zone: Zone, rect: Rect, sp: Split, cards: Iterable<Card>): Map<number, Rect> | null {
  const out = new Map<number, Rect>()
  const mine = [...cards].filter((c) => c.zoneId === zone.id)
  const moved = rect.w === zone.w && rect.h === zone.h
  const snapped = mine.filter((c) => c.snap).map((c) => ({ slot: c.snap!.slot, min: KINDS[c.kind].min }))
  if (!slotsFit(rect, sp, snapped)) return null
  for (const c of mine) {
    if (c.snap) out.set(c.id, slotRect(rect, sp, c.snap.slot))
    else if (moved) out.set(c.id, { x: c.x + rect.x - zone.x, y: c.y + rect.y - zone.y, w: c.w, h: c.h })
    else {
      const to = pushIn(c, zone, rect)
      if (!to) return null
      out.set(c.id, { x: to.x, y: to.y, w: c.w, h: c.h })
    }
  }
  return out
}

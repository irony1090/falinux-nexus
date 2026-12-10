import type { Card, SnapSlot, Zone } from '../api/desk.api'
import { KINDS } from '../kinds'

// 구역 안 맞춤(가장자리 스냅)의 계산 — 서버 internal/supervisor/board/snap.go와 식이 같아야 한다(약속 = vault REF-react-rework-f5.md "S5(서버 보강) 약속")
// 맞춘 카드의 자리·크기는 저장한 값이 아니라 구역 자리 + 비율 + 칸에서 나온다. 여기 값은 끄는 동안의 미리보기용이고 정답은 서버 응답

export const SNAP_GAP = 8 // 구역 벽·경계선과 카드 사이
export const SPLIT_SHARE = 0.15 // 경계선을 끌어도 한쪽 칸은 구역의 이만큼 이상
export const ZONE_LABEL_H = 40 // 구역 위 변 바깥 라벨 띠(다른 구역이 못 덮음)
export const ZONE_MIN = 208 // 구역 최소 한 변(서버 200을 16px 격자에 맞춰 올림)
export const ZONE_MAX = 20000
export const SHARE_AT = 0.5 // 카드 넓이의 이만큼이 구역 위면 그 구역의 카드(구역-6(50% 이상))

export interface Rect { x: number; y: number; w: number; h: number }
export interface Split { x: number; yl: number; yr: number }
export interface Size { w: number; h: number }
export interface Snapped { slot: SnapSlot; min: Size }

const SLOTS: Record<SnapSlot, { col: 0 | 1 | 2; row: 0 | 1 | 2 }> = {
  l: { col: 1, row: 0 }, r: { col: 2, row: 0 }, full: { col: 0, row: 0 },
  tl: { col: 1, row: 1 }, tr: { col: 2, row: 1 }, bl: { col: 1, row: 2 }, br: { col: 2, row: 2 },
}
export const SLOT_LABEL: Record<SnapSlot, string> = { l: '1/2', r: '1/2', full: '꽉', tl: '1/4', tr: '1/4', bl: '1/4', br: '1/4' }

export const splitOf = (z: Zone): Split => ({ x: z.splitX, yl: z.splitYl, yr: z.splitYr })
const cut = (len: number, ratio: number) => Math.round(len * ratio) // 그 변의 시작에서 경계선까지(px)

export function slotRect(zone: Rect, sp: Split, slot: SnapSlot): Rect {
  const s = SLOTS[slot]
  let x0 = zone.x + SNAP_GAP, x1 = zone.x + zone.w - SNAP_GAP, ry = sp.yl
  if (s.col === 1) x1 = zone.x + cut(zone.w, sp.x) - SNAP_GAP / 2
  else if (s.col === 2) (x0 = zone.x + cut(zone.w, sp.x) + SNAP_GAP / 2), (ry = sp.yr)
  let y0 = zone.y + SNAP_GAP, y1 = zone.y + zone.h - SNAP_GAP
  if (s.row === 1) y1 = zone.y + cut(zone.h, ry) - SNAP_GAP / 2
  else if (s.row === 2) y0 = zone.y + cut(zone.h, ry) + SNAP_GAP / 2
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

// 맞춘 카드가 전부 종류 최소 이상인지(구역 크기를 줄일 때 = 비율 그대로)
export const slotsFit = (zone: Rect, sp: Split, cards: readonly Snapped[]) =>
  cards.every((c) => {
    const r = slotRect(zone, sp, c.slot)
    return r.w >= c.min.w && r.h >= c.min.h
  })

// 경계선을 맞춘 카드가 모두 들어가는 범위 안으로(범위 안이면 그대로). null = 어떻게 놓아도 안 들어감
export function clampSplit(zone: Rect, sp: Split, cards: readonly Snapped[]): Split | null {
  const need = (col: number, row: number, w: boolean) =>
    cards.reduce((n, c) => {
      const s = SLOTS[c.slot]
      if (w) return s.col === col ? Math.max(n, c.min.w) : n
      return s.col === col && s.row === row ? Math.max(n, c.min.h) : n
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
  const out: Split = {
    x: fit(zone.w, sp.x, need(1, 0, true), need(2, 0, true)),
    yl: fit(zone.h, sp.yl, need(1, 1, false), need(1, 2, false)),
    yr: fit(zone.h, sp.yr, need(2, 1, false), need(2, 2, false)),
  }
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
// 포인터 자리 -> 맞춤 칸. 왼쪽·오른쪽 벽 = 반(위·아래 1/4 구간은 귀), 위 벽 = 꽉(양 끝 1/4은 귀), 아래 벽 = 귀만. s = 지금 배율
export function snapSlotAt(zone: Rect, p: { x: number; y: number }, s: number): SnapSlot | null {
  if (p.x < zone.x || p.x > zone.x + zone.w || p.y < zone.y || p.y > zone.y + zone.h) return null
  const t = EDGE / s
  const L = p.x - zone.x < t, R = zone.x + zone.w - p.x < t, T = p.y - zone.y < t, B = zone.y + zone.h - p.y < t
  const top = p.y - zone.y < zone.h / 4, bot = zone.y + zone.h - p.y < zone.h / 4, left = p.x - zone.x < zone.w / 4, right = zone.x + zone.w - p.x < zone.w / 4
  if (L) return top ? 'tl' : bot ? 'bl' : 'l'
  if (R) return top ? 'tr' : bot ? 'br' : 'r'
  if (T) return left ? 'tl' : right ? 'tr' : 'full'
  if (B) return left ? 'bl' : right ? 'br' : null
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

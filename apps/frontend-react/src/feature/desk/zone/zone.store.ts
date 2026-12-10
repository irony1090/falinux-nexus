import type { CatchErrorResponse } from '@/common/api/api.util'
import { createStore, type ReadStore } from '@/common/util/store'
import { heldSize, type Card, type SnapSlot, type Zone } from '../api/desk.api'
import * as deskApi from '../api/desk.api'
import * as api from '../api/zone.api'
import { KINDS } from '../kinds'
import { applyCard, applyZone, deskStore, notify, reload } from '../store/desk.store'
import { dwell, fling, type FlingPlan, type Placed } from './fling'
import type { FlingSide, FlingTilt } from './flingZone'
import { clampSplit, clashesAny, previewZone, pushIn, sameSplit, slotDir, slotRect, snapSlotAt, snappedOf, splitOf, ZONE_MAX, ZONE_MIN, type Rect, type Snapped, type Split } from './snap'
import { openZoneSettings, setZoneDrawing } from './zoneUi.store'

// 구역을 끄는 동안의 값(React 밖): 놓기 전까지는 화면에만 있고, 놓으면 서버에 보낸 뒤 탁자를 다시 읽는다 — F5(구역·방문자 화면)
// draft.cards = 그 구역 위 카드가 같이 갈 자리(서버와 같은 규칙, snap.ts previewZone). Table이 카드 자리에 덮어씀

export interface ZoneDraft {
  id: number
  rect: Rect
  split: Split
  bad: boolean // 다른 구역과 겹침 = 놓으면 되돌아감
  cards: ReadonlyMap<number, Rect>
}

// 카드를 끄는 동안의 맞춤 미리보기(F5-3(맞춤)). armed = 머문 시간이 차서 놓으면 맞춤
export interface SnapPreview {
  cardId: number
  zoneId: number // 위치 영역이면 0
  spot?: string // 위치 영역의 열쇠(FL-6c) — 있으면 구역이 아니라 그 영역의 칸
  slot: SnapSlot
  rect: Rect
  armed: boolean
  hover?: SnapSlot // 포인터가 가리키는 칸(slot과 다르면 = 위 가운데에 더 머물러 꽉으로 넘어감)
  next?: SnapSlot // 더 머물면 이 칸으로(FL-Q12(머물러 맞추기도 바꿈): 위 1/2 -> 꽉)
  swap?: { withId: number; rect: Rect } // 작업N: 맞춘 카드 위 = 그 카드와 칸 맞바꾸기(rect = 끄는 카드가 갈 B 칸, swap.rect = B가 갈 A 칸)
  bad?: boolean // 바꾸면 칸이 종류 최소보다 좁음 = 못 바꿈(armed 안 됨)
}

export interface ZoneLive {
  draft: ZoneDraft | null
  draw: { rect: Rect; bad: boolean; why: string } | null // 그리는 중인 새 구역
  snap: SnapPreview | null
  lifted: number | null // 맞춤에서 끌어낸 카드(끄는 동안 맞추기 전 크기로 보임)
  out: Rect | null // 방문자가 구역 밖으로 끄는 카드의 자리(빨간 점선, 놓으면 제자리로)
  resizing: { id: number; at: string } | null // 손잡이로 크기를 바꾸는 중인 구역·잡은 손잡이(작업M 크기 라벨)
  spotDraft: SpotDraft | null // 위치 영역의 경계선을 끄는 중(FL-6d)
}
// 위치 영역의 경계선을 끄는 동안: 그 영역의 칸에 놓인 카드가 갈 자리(구역의 draft.cards와 같은 쓰임)
export interface SpotDraft { key: string; split: Split; cards: ReadonlyMap<number, Rect> }

const store = createStore<ZoneLive>({ draft: null, draw: null, snap: null, lifted: null, out: null, resizing: null, spotDraft: null })
export const zoneLiveStore: ReadStore<ZoneLive> = store
const patch = (p: Partial<ZoneLive>) => store.set({ ...store.get(), ...p })
const errText = (e: unknown) => (e as CatchErrorResponse)?.message || '요청에 실패했습니다'

const zoneRect = (z: Zone): Rect => ({ x: z.x, y: z.y, w: z.w, h: z.h })
const sizeOk = (r: Rect) => r.w >= ZONE_MIN && r.h >= ZONE_MIN && r.w <= ZONE_MAX && r.h <= ZONE_MAX

// 구역을 rect로(옮기기·크기). false = 그 자리로는 못 감(맞춘 카드 최소·안 들어가는 카드) -> 부른 쪽이 앞 값을 유지
export function draftZone(zone: Zone, rect: Rect): boolean {
  if (!sizeOk(rect)) return false
  const desk = deskStore.get()
  // 크기가 바뀌면 경계선을 새 크기에 맞춤(서버 fitZoneCards와 같은 Clamp)
  const resized = rect.w !== zone.w || rect.h !== zone.h
  const split = resized ? clampSplit(rect, splitOf(zone), snappedOf(desk.cards.values(), zone.id)) : splitOf(zone)
  const cards = split && previewZone(zone, rect, split, desk.cards.values())
  if (!split || !cards) return false
  patch({ draft: { id: zone.id, rect, split, bad: clashesAny(rect, desk.zones, zone.id), cards } })
  return true
}

// 경계선을 sp로(맞춘 카드가 들어가는 범위로 맞춤)
export function draftSplit(zone: Zone, sp: Split) {
  const desk = deskStore.get(), rect = zoneRect(zone)
  const split = clampSplit(rect, sp, snappedOf(desk.cards.values(), zone.id))
  const cards = split && previewZone(zone, rect, split, desk.cards.values())
  if (split && cards) patch({ draft: { id: zone.id, rect, split, bad: false, cards } })
}

export const cancelDraft = () => patch({ draft: null, resizing: null })
export const setResizing = (resizing: ZoneLive['resizing']) => patch({ resizing })

// 놓음: 서버에 보내고 탁자를 다시 읽은 뒤에 미리보기를 지운다(그 사이 옛 자리로 튀지 않게)
export async function commitDraft() {
  const d = store.get().draft
  const zone = d && deskStore.get().zones.find((z) => z.id === d.id)
  if (!d || !zone) return cancelDraft()
  if (d.bad) {
    notify('구역끼리는 겹칠 수 없습니다(이름표 자리 포함)')
    return cancelDraft()
  }
  const r = d.rect, s0 = splitOf(zone)
  try {
    if (r.x !== zone.x || r.y !== zone.y || r.w !== zone.w || r.h !== zone.h) await api.patchZone(zone.id, r)
    else if (!sameSplit(d.split, s0)) await api.splitZone(zone.id, { x: d.split.x, yl: d.split.yl, yr: d.split.yr, y: d.split.y, xt: d.split.xt, xb: d.split.xb })
    else return cancelDraft()
    await reload()
  } catch (e) {
    notify(errText(e))
  }
  if (store.get().draft === d) cancelDraft()
}

// ===== 새 구역 그리기 =====
export function drawZone(rect: Rect | null) {
  if (!rect) return patch({ draw: null })
  const clash = clashesAny(rect, deskStore.get().zones)
  const small = rect.w < ZONE_MIN || rect.h < ZONE_MIN
  patch({ draw: { rect, bad: clash || small || !sizeOk(rect), why: clash ? '다른 구역과 겹침' : small ? '너무 작음' : !sizeOk(rect) ? '너무 큼' : '' } })
}

export async function commitDraw() {
  const d = store.get().draw, hash = deskStore.get().hash
  patch({ draw: null })
  if (!d || !hash) return
  if (d.bad) return notify(d.why === '다른 구역과 겹침' ? '구역끼리는 겹칠 수 없습니다(이름표 자리 포함)' : d.why === '너무 큼' ? `구역은 한 변 ${ZONE_MAX}까지입니다` : `구역은 한 변 ${ZONE_MIN} 이상이어야 합니다`)
  try {
    const n = deskStore.get().zones.length + 1
    const z = await api.createZone(hash, { ...d.rect, name: `구역 ${n}` })
    setZoneDrawing(false)
    await reload()
    openZoneSettings(z.id, true)
  } catch (e) {
    notify(errText(e))
  }
}

// ===== 카드 맞춤 — F5-3(맞춤) =====
export const SNAP_MS = 600 // 가장자리에 이만큼 머물면 놓을 때 맞춤(분할-1(구역 가장자리 스냅))
export const SNAP_KEEP = 48 // 맞춘 카드는 이만큼(화면 px) 끌어야 풀림(분할-4(맞춤 유지 여유))

let snapTimer = 0
export const setLifted = (lifted: number | null) => patch({ lifted })
export const setSpotDraft = (spotDraft: SpotDraft | null) => patch({ spotDraft })
// 맞춤 미리보기·머묾 시계·끌어낸 표시를 지움(던져 맞춘 뒤)
export function clearSnap() {
  window.clearTimeout(snapTimer)
  patch({ lifted: null, snap: null })
}

// 맞출 곳(구역 또는 위치 영역의 칸). full = 위 1/2에 더 머물면 갈 꽉 칸 자리(그때 계산, null = 꽉은 안 들어감)
export interface SnapTarget { zoneId: number; spot?: string; slot: SnapSlot; rect: Rect; full: (() => Rect | null) | null }
type SwapAim = Pick<SnapPreview, 'zoneId' | 'spot' | 'slot' | 'rect' | 'bad'> & { swap: NonNullable<SnapPreview['swap']> }
// 위치 영역 쪽 구현 — spotSnap.ts가 등록한다(여기서 spotSnap을 import하면 순환)
export interface SpotSnapHooks {
  target(card: Card, p: { x: number; y: number }, s: number): SnapTarget | null
  swap(card: Card, p: { x: number; y: number }): SwapAim | null
  drop(n: SnapPreview): void
}
let spot: SpotSnapHooks | null = null
export const bindSpotSnap = (h: SpotSnapHooks | null) => void (spot = h)
export function setOut(out: Rect | null) {
  const o = store.get().out
  if (o === out || (o && out && o.x === out.x && o.y === out.y && o.w === out.w && o.h === out.h)) return
  patch({ out })
}

// 카드를 끄는 동안: 포인터(보드 좌표 p, 배율 s)가 구역 가장자리면 맞춤 미리보기, 같은 칸에 SNAP_MS 머물면 armed.
// 주인 = 어느 구역이든 / 방문자 = 카드가 놓인 구역만, 둘 다 그 구역에서 조작 이상(분할-3(누가 쓸 수 있나)).
// 포인터가 쓸 수 있는 구역 안이 아니면 위치 영역(주인만, FL-6c) — 둘 다의 안이면 구역 우선(FL-Q16(구역과 겹칠 때))
export function hoverSnap(cardId: number, p: { x: number; y: number } | undefined, s: number) {
  const desk = deskStore.get(), card = desk.cards.get(cardId), cur = store.get().snap
  const clear = () => {
    window.clearTimeout(snapTimer)
    if (cur) patch({ snap: null })
  }
  if (!card || !p) return clear()
  if (hoverSwap(card, p, cur)) return
  const zone = desk.zones.find((z) => z.level >= 20 && (desk.owner || z.id === card.zoneId) && p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h)
  const areas = !zone && desk.owner ? spot : null
  const swap = areas?.swap(card, p)
  if (swap) return aimSwap(card.id, cur, swap)
  const t = zone ? zoneTarget(zone, card, p, s) : (areas?.target(card, p, s) ?? null)
  if (!t) return clear()
  if (cur?.cardId === cardId && cur.zoneId === t.zoneId && cur.spot === t.spot && (cur.hover ?? cur.slot) === t.slot && !cur.swap) return // 같은 칸에 머무는 중
  window.clearTimeout(snapTimer)
  patch({ snap: { cardId, zoneId: t.zoneId, spot: t.spot, slot: t.slot, hover: t.slot, rect: t.rect, armed: false } })
  const mine = (n: SnapPreview | null): n is SnapPreview => !!n && n.cardId === cardId && n.zoneId === t.zoneId && n.spot === t.spot && n.hover === t.slot && !n.swap
  snapTimer = window.setTimeout(() => {
    const n = store.get().snap
    if (!mine(n)) return
    const full = t.full?.() ?? null // FL-Q12: 위 벽 가운데 = 위 1/2, 더 머물면 꽉
    patch({ snap: { ...n, armed: true, next: full ? 'full' : undefined } })
    if (!full) return
    snapTimer = window.setTimeout(() => {
      const m = store.get().snap
      if (mine(m) && m.next === 'full') patch({ snap: { ...m, slot: 'full', next: undefined, rect: full } })
    }, SNAP_MS)
  }, SNAP_MS)
}

function zoneTarget(zone: Zone, card: Card, p: { x: number; y: number }, s: number): SnapTarget | null {
  const slot = snapSlotAt(zone, p, s)
  // 칸이 그 카드 종류 최소보다 좁으면 서버가 경계선을 옮겨 준다 -> 미리보기도 옮긴 뒤의 칸
  const split = slot ? splitFor(zone, card, slot) : null
  if (!slot || !split) return null
  const full = () => {
    const sp = clampSplit(zone, splitOf(zone), [...snappedOf(deskStore.get().cards.values(), zone.id, card.id), { slot: 'full', min: KINDS[card.kind].min }])
    return sp && slotRect(zone, sp, 'full')
  }
  return { zoneId: zone.id, slot, rect: slotRect(zone, split, slot), full: slot === 't' ? full : null }
}

// 맞바꾸기 미리보기를 걸고 머묾 시계를 켬(못 바꾸는 칸이면 시계 없음)
function aimSwap(cardId: number, cur: SnapPreview | null, f: SwapAim) {
  if (cur?.cardId === cardId && cur.spot === f.spot && cur.swap?.withId === f.swap.withId) return // 같은 카드 위에 머무는 중
  window.clearTimeout(snapTimer)
  const n: SnapPreview = { cardId, armed: false, ...f }
  patch({ snap: n })
  if (!f.bad) snapTimer = window.setTimeout(() => store.get().snap === n && patch({ snap: { ...n, armed: true } }), SNAP_MS)
}

// 그 구역의 맞춘 카드(skip 빼고) — 같은 칸이면 위에 그려진 것 먼저(z 큰 쪽, 같으면 id 큰 쪽 = 서버 placedList)
const othersIn = (zoneId: number, skip: number) =>
  [...deskStore.get().cards.values()].filter((c) => c.snap && c.zoneId === zoneId && c.id !== skip).sort((a, b) => b.z - a.z || b.id - a.id)
const placed = (cards: readonly Card[]): Placed[] => cards.map((c) => ({ id: c.id, slot: c.snap!.slot }))
// plan을 적용한 뒤 그 구역에 남는 다른 카드의 칸
function slotsAfter(others: readonly Card[], plan: FlingPlan): Map<number, SnapSlot> {
  const out = new Map(others.map((c) => [c.id, c.snap!.slot]))
  for (const m of plan.moves) out.set(m.id, m.slot)
  for (const id of plan.free) out.delete(id)
  if (plan.out !== null) out.delete(plan.out)
  return out
}
// plan대로 놓았을 때의 나눔(서버 arrangeZone과 같은 Clamp). null = 구역이 좁아 못 놓음
function splitAfter(zone: Zone, card: Card, others: readonly Card[], plan: FlingPlan): Split | null {
  const slots = slotsAfter(others, plan)
  const fit: Snapped[] = [{ slot: plan.slot, min: KINDS[card.kind].min }, ...others.filter((c) => slots.has(c.id)).map((c) => ({ slot: slots.get(c.id)!, min: KINDS[c.kind].min }))]
  return clampSplit(zone, { ...splitOf(zone), dir: plan.dir }, fit)
}
// 머물러 맞추기의 배치(서버 snapCard와 같은 규칙): 구역과 다른 방향의 반 칸이면 방향을 바꾸고, 새 방향에 없는 칸의 카드가 있을 때만 다시 나눔(FL-Q11)
const snapPlan = (zone: Zone, others: readonly Card[], slot: SnapSlot): FlingPlan => dwell(zone.splitDir ?? 'col', placed(others), slot)
const splitFor = (zone: Zone, card: Card, slot: SnapSlot) => {
  const others = othersIn(zone.id, card.id)
  return splitAfter(zone, card, others, snapPlan(zone, others, slot))
}

// 카드를 놓음. true = 맞춤으로 처리함(부른 쪽은 자리 저장을 하지 않음)
export function dropSnap(cardId: number): boolean {
  window.clearTimeout(snapTimer)
  const n = store.get().snap
  patch({ snap: null })
  if (n?.swap && n.bad && n.cardId === cardId) return patch({ lifted: null }), true // NQ5: 못 바꾸는 채 놓음 = 원래 칸 그대로(맞춤 유지)
  if (!n?.armed || n.cardId !== cardId) return false
  if (n.spot) spot?.drop(n)
  else if (n.swap) void swapCard(cardId, n.swap.withId, n.rect, n.swap.rect)
  else void snapCard(cardId, n.zoneId, n.slot, n.rect)
  return true
}

// 작업N(맞춘 카드끼리 자리 바꾸기): 맞춘 카드 A를 같은 구역의 다른 칸 맞춘 카드 B 위로 끌면 맞바꾸기 미리보기(NQ1·NQ3).
// B = 포인터 아래 맞춘 카드 중 맨 위(z, 같으면 id 큰 쪽 = 서버 topSnapped와 같음, NQ4). 처리했으면 true
function hoverSwap(card: Card, p: { x: number; y: number }, cur: SnapPreview | null): boolean {
  const desk = deskStore.get(), zone = card.snap && desk.zones.find((z) => z.id === card.zoneId && z.level >= 20)
  if (!zone || !card.snap) return false
  let b: Card | undefined
  for (const c of desk.cards.values()) {
    if (c.id === card.id || !c.snap || c.zoneId !== zone.id || c.snap.slot === card.snap.slot || c.level < 20) continue
    if (p.x < c.x || p.x > c.x + c.w || p.y < c.y || p.y > c.y + c.h) continue
    if (!b || c.z > b.z || (c.z === b.z && c.id > b.id)) b = c
  }
  if (!b?.snap) return false
  if (cur?.cardId === card.id && cur.swap?.withId === b.id) return true // 같은 카드 위에 머무는 중
  const rest = [...desk.cards.values()].filter((c) => c.id !== b.id)
  const split = clampSplit(zone, splitOf(zone), [...snappedOf(rest, zone.id, card.id), { slot: b.snap.slot, min: KINDS[card.kind].min }, { slot: card.snap.slot, min: KINDS[b.kind].min }])
  const sp = split ?? splitOf(zone)
  window.clearTimeout(snapTimer)
  const n: SnapPreview = { cardId: card.id, zoneId: zone.id, slot: b.snap.slot, rect: slotRect(zone, sp, b.snap.slot), armed: false, swap: { withId: b.id, rect: slotRect(zone, sp, card.snap.slot) }, bad: !split }
  patch({ snap: n })
  if (split) snapTimer = window.setTimeout(() => store.get().snap === n && patch({ snap: { ...n, armed: true } }), SNAP_MS)
  return true
}

// 맞바꾸기: 화면에 먼저 반영(맞추기 전 크기는 각자 그대로)하고 응답 두 카드로 맞춤. 경계선이 옮겨졌으면 ZONES:CHANGE로 다시 읽음
async function swapCard(id: number, withId: number, rect: Rect, other: Rect) {
  const cards = deskStore.get().cards, a = cards.get(id), b = cards.get(withId)
  if (!a?.snap || !b?.snap) return
  applyCard({ ...a, ...rect, snap: { ...a.snap, slot: b.snap.slot } })
  applyCard({ ...b, ...other, snap: { ...b.snap, slot: a.snap.slot } })
  patch({ lifted: null })
  try {
    for (const c of (await deskApi.swapCards(id, withId)).cards) applyCard(c)
  } catch (e) {
    notify(errText(e))
    void reload()
  }
}

// plan을 화면에 먼저 반영(서버 arrangeZone과 같은 순서): 구역 나눔 -> 이웃 카드 -> 던진(맞춘) 카드. false = 구역이 좁아 못 놓음
function applyPlan(zone: Zone, card: Card, others: readonly Card[], plan: FlingPlan): boolean {
  const split = splitAfter(zone, card, others, plan)
  if (!split) return false
  const slots = slotsAfter(others, plan), desk = deskStore.get()
  if (!sameSplit(split, splitOf(zone))) applyZone({ id: zone.id, splitDir: split.dir, splitX: split.x, splitYl: split.yl, splitYr: split.yr, splitY: split.y, splitXt: split.xt, splitXb: split.xb })
  for (const o of others) {
    const slot = slots.get(o.id)
    if (slot) applyCard({ ...o, ...slotRect(zone, split, slot), snap: { ...o.snap!, slot } })
    else if (o.id === plan.out) {
      // 밀려난 카드 = 던진 카드가 떠난 자리로: 다른 구역의 칸이면 그 칸, 아니면 그 자리에 맞추기 전 크기로(FL-Q14)
      const from = card.snap && card.zoneId !== zone.id ? desk.zones.find((z) => z.id === card.zoneId) : undefined
      if (from && card.snap) applyCard({ ...o, ...slotRect(from, splitOf(from), card.snap.slot), zoneId: from.id, snap: { ...o.snap!, slot: card.snap.slot } })
      else applyCard({ ...o, x: card.x, y: card.y, w: o.snap!.preW, h: o.snap!.preH, snap: null })
    } else {
      const at = pushIn({ x: o.x, y: o.y, w: o.snap!.preW, h: o.snap!.preH }, zone, zone) // 칸이 모자라 풀림: 제자리에서 맞추기 전 크기로
      applyCard({ ...o, x: at?.x ?? o.x, y: at?.y ?? o.y, w: o.snap!.preW, h: o.snap!.preH, snap: null })
    }
  }
  const pre = heldSize(card) // 위치 영역의 칸에서 왔으면 그 놓기 전 크기를 넘겨받음(서버 arrangeZone과 같음)
  applyCard({ ...card, ...slotRect(zone, split, plan.slot), zoneId: zone.id, area: null, snap: { slot: plan.slot, preW: pre?.preW ?? card.w, preH: pre?.preH ?? card.h } })
  return true
}

// 던져 맞추기(FL): 카드를 구역의 side 쪽 1/2로. 규칙 = fling.ts(서버 board.Fling과 같음), 화면에 먼저 반영하고 응답으로 맞춤.
// false = 못 놓음(구역이 좁음 등) -> 부른 쪽이 그냥 놓기로
export function flingCard(cardId: number, zoneId: number, side: FlingSide, tilt: FlingTilt): boolean {
  const desk = deskStore.get(), card = desk.cards.get(cardId), zone = desk.zones.find((z) => z.id === zoneId)
  if (!card || !zone) return false
  const others = othersIn(zone.id, card.id)
  const plan = fling(zone.splitDir ?? 'col', placed(others), side, tilt, card.snap && card.zoneId === zone.id ? card.snap.slot : null)
  if (!applyPlan(zone, card, others, plan)) return notify('구역이 좁아 여기에 맞출 수 없습니다'), false
  window.clearTimeout(snapTimer)
  patch({ lifted: null, snap: null })
  deskApi.flingCard(cardId, { zoneId, side, tilt }).then(
    (r) => {
      applyZone(r.zone)
      for (const c of r.cards) applyCard(c)
    },
    (e) => {
      notify(errText(e))
      void reload()
    },
  )
  return true
}

// 맞춤: 화면에 먼저 반영하고 응답으로 맞춤. 서버가 경계선·방향을 바꿨으면 ZONES:CHANGE로 탁자를 다시 읽는다
async function snapCard(id: number, zoneId: number, slot: SnapSlot, rect: Rect) {
  const desk = deskStore.get(), cur = desk.cards.get(id), zone = desk.zones.find((z) => z.id === zoneId)
  if (!cur) return
  const others = othersIn(zoneId, id)
  // 방향이 바뀌는 맞춤은 이웃 카드도 같이 옮겨 그림(서버가 다시 나눔), 그 밖은 맞춘 카드만
  if (!(zone && slotDir(slot) && slotDir(slot) !== (zone.splitDir ?? 'col') && applyPlan(zone, cur, others, snapPlan(zone, others, slot))))
    applyCard({ ...cur, ...rect, zoneId, area: null, snap: { slot, preW: heldSize(cur)?.preW ?? cur.w, preH: heldSize(cur)?.preH ?? cur.h } })
  patch({ lifted: null })
  try {
    applyCard(await deskApi.patchCard(id, { snap: { zoneId, slot }, front: true }))
  } catch (e) {
    notify(errText(e))
    void reload()
  }
}

// 맞춘 카드(구역의 칸·위치 영역의 칸)를 끌어내 놓음: 그 자리에 맞추기 전 크기로(분할-2(빼면 원래 크기))
export async function unsnapCard(id: number, x: number, y: number) {
  const cur = deskStore.get().cards.get(id), pre = cur && heldSize(cur)
  if (!cur || !pre) return
  const to = { x, y, w: pre.preW, h: pre.preH }
  applyCard({ ...cur, ...to, snap: null, area: null })
  patch({ lifted: null })
  try {
    applyCard(await deskApi.patchCard(id, to))
  } catch (e) {
    notify(errText(e))
    void reload()
  }
}

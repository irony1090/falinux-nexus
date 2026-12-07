import type { CatchErrorResponse } from '@/common/api/api.util'
import { createStore, type ReadStore } from '@/common/util/store'
import type { Card, SnapSlot, Zone } from '../api/desk.api'
import * as deskApi from '../api/desk.api'
import * as api from '../api/zone.api'
import { KINDS } from '../kinds'
import { applyCard, deskStore, notify, reload } from '../store/desk.store'
import { clampSplit, clashesAny, previewZone, slotRect, snapSlotAt, snappedOf, splitOf, ZONE_MAX, ZONE_MIN, type Rect, type Split } from './snap'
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
  zoneId: number
  slot: SnapSlot
  rect: Rect
  armed: boolean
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
}

const store = createStore<ZoneLive>({ draft: null, draw: null, snap: null, lifted: null, out: null, resizing: null })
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
    else if (d.split.x !== s0.x || d.split.yl !== s0.yl || d.split.yr !== s0.yr) await api.splitZone(zone.id, d.split)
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
export function setOut(out: Rect | null) {
  const o = store.get().out
  if (o === out || (o && out && o.x === out.x && o.y === out.y && o.w === out.w && o.h === out.h)) return
  patch({ out })
}

// 카드를 끄는 동안: 포인터(보드 좌표 p, 배율 s)가 구역 가장자리면 맞춤 미리보기, 같은 칸에 SNAP_MS 머물면 armed.
// 주인 = 어느 구역이든 / 방문자 = 카드가 놓인 구역만, 둘 다 그 구역에서 조작 이상(분할-3(누가 쓸 수 있나))
export function hoverSnap(cardId: number, p: { x: number; y: number } | undefined, s: number) {
  const desk = deskStore.get(), card = desk.cards.get(cardId), cur = store.get().snap
  const clear = () => {
    window.clearTimeout(snapTimer)
    if (cur) patch({ snap: null })
  }
  if (!card || !p) return clear()
  if (hoverSwap(card, p, cur)) return
  const zone = desk.zones.find((z) => z.level >= 20 && (desk.owner || z.id === card.zoneId) && p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h)
  const slot = zone ? snapSlotAt(zone, p, s) : null
  // 칸이 그 카드 종류 최소보다 좁으면 서버가 경계선을 옮겨 준다 -> 미리보기도 옮긴 뒤의 칸
  const split = zone && slot ? clampSplit(zone, splitOf(zone), [...snappedOf(desk.cards.values(), zone.id, cardId), { slot, min: KINDS[card.kind].min }]) : null
  if (!zone || !slot || !split) return clear()
  if (cur?.cardId === cardId && cur.zoneId === zone.id && cur.slot === slot && !cur.swap) return // 같은 칸에 머무는 중
  window.clearTimeout(snapTimer)
  patch({ snap: { cardId, zoneId: zone.id, slot, rect: slotRect(zone, split, slot), armed: false } })
  snapTimer = window.setTimeout(() => {
    const n = store.get().snap
    if (n && n.cardId === cardId && n.zoneId === zone.id && n.slot === slot) patch({ snap: { ...n, armed: true } })
  }, SNAP_MS)
}

// 카드를 놓음. true = 맞춤으로 처리함(부른 쪽은 자리 저장을 하지 않음)
export function dropSnap(cardId: number): boolean {
  window.clearTimeout(snapTimer)
  const n = store.get().snap
  patch({ snap: null })
  if (n?.swap && n.bad && n.cardId === cardId) return patch({ lifted: null }), true // NQ5: 못 바꾸는 채 놓음 = 원래 칸 그대로(맞춤 유지)
  if (!n?.armed || n.cardId !== cardId) return false
  if (n.swap) void swapCard(cardId, n.swap.withId, n.rect, n.swap.rect)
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

// 맞춤: 화면에 먼저 반영하고 응답으로 맞춤. 서버가 경계선을 옮겼으면 ZONES:CHANGE로 탁자를 다시 읽는다
async function snapCard(id: number, zoneId: number, slot: SnapSlot, rect: Rect) {
  const cur = deskStore.get().cards.get(id)
  if (!cur) return
  applyCard({ ...cur, ...rect, zoneId, snap: { slot, preW: cur.snap?.preW ?? cur.w, preH: cur.snap?.preH ?? cur.h } })
  patch({ lifted: null })
  try {
    applyCard(await deskApi.patchCard(id, { snap: { zoneId, slot }, front: true }))
  } catch (e) {
    notify(errText(e))
    void reload()
  }
}

// 맞춘 카드를 끌어내 놓음: 그 자리에 맞추기 전 크기로(분할-2(빼면 원래 크기))
export async function unsnapCard(id: number, x: number, y: number) {
  const cur = deskStore.get().cards.get(id)
  if (!cur?.snap) return
  const to = { x, y, w: cur.snap.preW, h: cur.snap.preH }
  applyCard({ ...cur, ...to, snap: null })
  patch({ lifted: null })
  try {
    applyCard(await deskApi.patchCard(id, to))
  } catch (e) {
    notify(errText(e))
    void reload()
  }
}

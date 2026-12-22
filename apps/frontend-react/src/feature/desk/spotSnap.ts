import type { CatchErrorResponse } from '@/common/api/api.util'
import { heldSize, type Card, type SnapSlot } from './api/desk.api'
import * as deskApi from './api/desk.api'
import { fillSpots, setSpotSplit, spotAreaRect, spotScreen, spotStore, watchSpots, type CamSpot } from './camSpots'
import { KINDS, LEVEL } from './kinds'
import { HALF, sameRect, spotSlotRect, validSplit } from './spotSlots'
import { applyCard, deskStore, notify, reload } from './store/desk.store'
import { dwell, fling, type FlingPlan, type Placed } from './zone/fling'
import type { FlingSide, FlingTilt } from './zone/flingZone'
import { clampSplit, sameSplit, SHARE_AT, shareIn, snapSlotAt, type Rect, type Snapped, type Split } from './zone/snap'
import { bindSpotSnap, clearSnap, setSpotDraft, zoneLiveStore, type SnapPreview, type SnapTarget } from './zone/zone.store'

// FL-6(위치 영역을 구역처럼, vault REF-fling.md "FL-6"): 이동 모드에서 등록한 위치(A~Z)를 구역처럼 칸으로 나눠 카드를 맞춘다.
// 영역(자리·크기·경계선 비율)은 이 브라우저에만 있고(camSpots), 서버는 카드마다 "어느 영역(열쇠)의 어느 칸 + 놓기 전 크기"만 기억한다(card.area).
// 그 영역의 카드 = 열쇠가 같고 자리가 그 칸과 같은 카드. 서버나 다른 기기가 옮긴 카드는 자리가 달라 영역에서 빠진 것으로 본다(끌면 놓기 전 크기로 풀리는 것은 그대로)
export interface SpotArea { id: string; letter: string; rect: Rect; split: Split } // id = 열쇠, rect = 보드 좌표(정수)

const errText = (e: unknown) => (e as CatchErrorResponse)?.message || '요청에 실패했습니다'
const round = (r: Rect): Rect => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) })
// 영역 크기 = 등록한 순간의 화면(아래 띠 pad 뺌) ÷ 배율(창 크기가 바뀌어도 그대로, Q-FL8("변경"의 뜻)). 열쇠·화면 크기가 아직 없는 옛 저장값은 null
const areaOf = (letter: string, p: CamSpot): SpotArea | null =>
  p.id && p.sw && p.sh ? { id: p.id, letter, rect: round(spotAreaRect(p, p.sw, p.sh)), split: validSplit(p.split) ? p.split : HALF } : null

export function spotAreas(): SpotArea[] {
  const { spots } = spotStore.get()
  // 옛 저장값은 지금 화면 크기로 채움 — 그리는 도중에 저장소를 바꾸지 않게 뒤로 미룸(화면을 아직 모르면 아무것도 안 함)
  if (spotScreen() && Object.values(spots).some((p) => !p.id || !p.sw || !p.sh)) queueMicrotask(() => fillSpots())
  return Object.entries(spots).flatMap(([l, p]) => areaOf(l, p) ?? [])
}

const inSpot = (a: SpotArea, c: Card) => !!c.area && c.area.key === a.id && sameRect(spotSlotRect(a.rect, a.split, c.area.slot), c)
// 그 영역의 칸에 놓인 카드(skip 빼고) — 같은 칸이면 위에 그려진 것 먼저(구역의 othersIn과 같은 순서)
const members = (a: SpotArea, skip?: number) =>
  [...deskStore.get().cards.values()].filter((c) => c.id !== skip && inSpot(a, c)).sort((x, y) => y.z - x.z || y.id - x.id)
const placed = (cs: readonly Card[]): Placed[] => cs.map((c) => ({ id: c.id, slot: c.area!.slot }))
const snapped = (cs: readonly Card[], slots?: ReadonlyMap<number, SnapSlot>): Snapped[] => cs.map((c) => ({ slot: slots?.get(c.id) ?? c.area!.slot, min: KINDS[c.kind].min }))
// 경계선 띠를 그릴 칸(FL-6d)
export const spotSlotsOf = (a: SpotArea): ReadonlySet<SnapSlot> => new Set(members(a).map((c) => c.area!.slot))

interface Put { card: Card; slot: SnapSlot }
interface Free { card: Card; x?: number; y?: number }
// 영역에 놓기·빼기를 한 요청으로: 화면에 먼저 반영하고 응답으로 맞춤(실패 = 알림 + 다시 읽기). 비율이 바뀌었으면 이 브라우저에 저장
function commit(a: SpotArea, split: Split, puts: readonly Put[], frees: readonly Free[], front?: number) {
  const hash = deskStore.get().hash
  if (!sameSplit(split, a.split)) setSpotSplit(a.letter, split)
  if (!hash || (!puts.length && !frees.length)) return
  const items = puts.map(({ card, slot }) => ({ id: card.id, slot, ...spotSlotRect(a.rect, split, slot) }))
  puts.forEach(({ card, slot }, i) => {
    const pre = heldSize(card), { id: _id, slot: _slot, ...rect } = items[i]
    applyCard({ ...card, ...rect, snap: null, area: { key: a.id, slot, preW: pre?.preW ?? card.w, preH: pre?.preH ?? card.h } })
  })
  for (const f of frees) if (f.card.area) applyCard({ ...f.card, x: f.x ?? f.card.x, y: f.y ?? f.card.y, w: f.card.area.preW, h: f.card.area.preH, area: null })
  const free = frees.map((f) => ({ id: f.card.id, ...(f.x !== undefined && f.y !== undefined && { x: f.x, y: f.y }) }))
  deskApi.areaCards(hash, { key: a.id, items, free, front }).then(
    (r) => r.cards.forEach(applyCard),
    (e) => {
      notify(errText(e))
      void reload()
    },
  )
}

// plan(던지기·머물러 맞추기 규칙의 결과)대로 card를 영역에 놓는다 — 구역의 arrangeZone과 같은 순서. false = 영역이 좁아 못 놓음
function place(a: SpotArea, card: Card, plan: FlingPlan): boolean {
  const desk = deskStore.get(), others = members(a, card.id)
  const slots = new Map(others.map((c) => [c.id, c.area!.slot]))
  for (const m of plan.moves) slots.set(m.id, m.slot)
  for (const id of plan.free) slots.delete(id)
  const frees: Free[] = others.filter((c) => plan.free.includes(c.id)).map((c) => ({ card: c })) // 칸이 모자라 풀림: 제자리에서 놓기 전 크기로
  const out = plan.out === null ? undefined : others.find((c) => c.id === plan.out)
  if (out) {
    // 밀려난 카드 = 던진 카드가 있던 자리로, 놓기 전 크기로(FL-Q14). 그 자리가 공유 구역 위(던진 카드가 구역에 맞춰져 있던 경우 포함)면
    // 옮기지 않고 칸에 겹쳐 둔다: 던지기 한 번으로 남의 카드가 구역에 들어가 공유되면 안 됨(FL-D7)
    const to = { x: card.x, y: card.y, w: out.area!.preW, h: out.area!.preH }
    if (!card.snap && !desk.zones.some((z) => shareIn(to, z) >= SHARE_AT)) {
      slots.delete(out.id)
      frees.push({ card: out, x: to.x, y: to.y })
    }
  }
  const stay = others.filter((c) => slots.has(c.id))
  const split = clampSplit(a.rect, { ...a.split, dir: plan.dir }, [{ slot: plan.slot, min: KINDS[card.kind].min }, ...snapped(stay, slots)])
  if (!split) return notify('영역이 좁아 여기에 맞출 수 없습니다'), false
  const moved = stay.filter((c) => slots.get(c.id) !== c.area!.slot || !sameRect(spotSlotRect(a.rect, split, slots.get(c.id)!), c))
  commit(a, split, [{ card, slot: plan.slot }, ...moved.map((c) => ({ card: c, slot: slots.get(c.id)! }))], frees, card.id)
  return true
}

// 던져 맞추기: 카드를 영역의 side 쪽 1/2로(규칙은 구역과 같음 = zone/fling.ts). 처리했으면 true(부른 쪽은 자리 저장을 하지 않음)
export function flingIntoSpot(cardId: number, a: SpotArea, side: FlingSide, tilt: FlingTilt): boolean {
  const card = deskStore.get().cards.get(cardId)
  if (!card || card.level < LEVEL.operate) return false
  const plan = fling(a.split.dir, placed(members(a, card.id)), side, tilt, inSpot(a, card) ? card.area!.slot : null)
  if (!place(a, card, plan)) return false
  clearSnap()
  return true
}

// ===== 머물러 맞추기·자리 바꾸기(FL-6c) — zone.store의 hoverSnap·dropSnap이 부른다 =====
const FULL = (dir: Split['dir']): FlingPlan => ({ dir, slot: 'full', moves: [], free: [], out: null })
// plan대로 놓은 뒤의 나눔(place와 같은 계산, 밀려난 카드는 머물러 맞추기에 없음). null = 영역이 좁음
function splitAfter(a: SpotArea, card: Card, plan: FlingPlan): Split | null {
  const others = members(a, card.id), slots = new Map(others.map((c) => [c.id, c.area!.slot]))
  for (const m of plan.moves) slots.set(m.id, m.slot)
  for (const id of plan.free) slots.delete(id)
  return clampSplit(a.rect, { ...a.split, dir: plan.dir }, [{ slot: plan.slot, min: KINDS[card.kind].min }, ...snapped(others.filter((c) => slots.has(c.id)), slots)])
}

function target(card: Card, p: { x: number; y: number }, s: number): SnapTarget | null {
  for (const a of spotAreas()) {
    const slot = snapSlotAt(a.rect, p, s)
    const split = slot && splitAfter(a, card, dwell(a.split.dir, placed(members(a, card.id)), slot))
    if (!slot || !split) continue
    const full = () => {
      const now = spotAreas().find((x) => x.id === a.id), sp = now && splitAfter(now, card, FULL(now.split.dir))
      return now && sp ? spotSlotRect(now.rect, sp, 'full') : null
    }
    return { zoneId: 0, spot: a.id, slot, rect: spotSlotRect(a.rect, split, slot), full: slot === 't' ? full : null }
  }
  return null
}

// 영역의 칸에 놓인 카드 A를 같은 영역의 다른 칸 카드 B 위로 끌면 맞바꾸기(작업N과 같은 규칙). B = 포인터 아래 맨 위
function swapWith(card: Card, p: { x: number; y: number }) {
  const a = spotAreas().find((x) => inSpot(x, card))
  if (!a) return null
  const b = members(a, card.id).find((c) => c.area!.slot !== card.area!.slot && p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h)
  if (!b) return null
  const rest = members(a, card.id).filter((c) => c.id !== b.id)
  const split = clampSplit(a.rect, a.split, [...snapped(rest), { slot: b.area!.slot, min: KINDS[card.kind].min }, { slot: card.area!.slot, min: KINDS[b.kind].min }])
  return { a, b, rest, split }
}
function swap(card: Card, p: { x: number; y: number }) {
  const w = swapWith(card, p)
  if (!w) return null
  const sp = w.split ?? w.a.split
  return { zoneId: 0, spot: w.a.id, slot: w.b.area!.slot, rect: spotSlotRect(w.a.rect, sp, w.b.area!.slot), swap: { withId: w.b.id, rect: spotSlotRect(w.a.rect, sp, card.area!.slot) }, bad: !w.split }
}

function drop(n: SnapPreview) {
  const card = deskStore.get().cards.get(n.cardId), a = spotAreas().find((x) => x.id === n.spot)
  if (!card || !a) return clearSnap()
  if (n.swap) {
    const b = deskStore.get().cards.get(n.swap.withId)
    if (b && inSpot(a, card) && inSpot(a, b)) {
      const rest = members(a, card.id).filter((c) => c.id !== b.id)
      const split = clampSplit(a.rect, a.split, [...snapped(rest), { slot: b.area!.slot, min: KINDS[card.kind].min }, { slot: card.area!.slot, min: KINDS[b.kind].min }])
      if (split) commit(a, split, [{ card, slot: b.area!.slot }, { card: b, slot: card.area!.slot }, ...rest.filter((c) => !sameRect(spotSlotRect(a.rect, split, c.area!.slot), c)).map((c) => ({ card: c, slot: c.area!.slot }))], [], card.id)
    }
  } else place(a, card, n.slot === 'full' ? FULL(a.split.dir) : dwell(a.split.dir, placed(members(a, card.id)), n.slot))
  clearSnap()
}
bindSpotSnap({ target, swap, drop })

// ===== 경계선 끌기(FL-6d): 끄는 동안은 화면에만, 놓으면 비율을 저장하고 그 영역의 카드를 새 칸 자리로 =====
export function draftSpotSplit(a: SpotArea, sp: Split) {
  const m = members(a), split = clampSplit(a.rect, sp, snapped(m))
  if (split) setSpotDraft({ key: a.id, split, cards: new Map(m.map((c) => [c.id, spotSlotRect(a.rect, split, c.area!.slot)])) })
}
export function commitSpotDraft() {
  const d = zoneLiveStore.get().spotDraft, a = d && spotAreas().find((x) => x.id === d.key)
  if (d && a && !sameSplit(d.split, a.split)) commit(a, d.split, members(a).map((c) => ({ card: c, slot: c.area!.slot })), [])
  setSpotDraft(null)
}

// ===== 위치를 다시 등록·지움(FL-6e): 다시 등록 = 그 영역의 카드가 새 자리·크기로 따라감, 지움 = 제자리에서 놓기 전 크기로 =====
watchSpots((letter, before, after) => {
  const old = before && areaOf(letter, before)
  if (!deskStore.get().owner || !old) return
  if (!after) {
    const all = [...deskStore.get().cards.values()].filter((c) => c.area?.key === old.id)
    return void commit(old, old.split, [], all.map((card) => ({ card })))
  }
  const now = areaOf(letter, after), m = members(old)
  if (!now || !m.length) return
  const split = clampSplit(now.rect, now.split, snapped(m))
  if (split) return void commit(now, split, m.map((c) => ({ card: c, slot: c.area!.slot })), [])
  void commit(old, old.split, [], m.map((card) => ({ card })))
  return '새 영역이 좁아 맞춤을 풀었습니다' // 등록 알림에 붙여 보임(따로 띄우면 덮임, FL-C4)
})

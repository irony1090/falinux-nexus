import type { SplitDir } from './api/desk.api'
import { spotRect, spotScreen, spotStore } from './camSpots'
import { LEVEL } from './kinds'
import { dirOf, spotSlotOf, spotSlotRect } from './spotSlots'
import { deskStore, moveCard } from './store/desk.store'
import { fling, type Placed } from './zone/fling'
import type { FlingSide, FlingTilt } from './zone/flingZone'
import { SHARE_AT, shareIn, type Rect } from './zone/snap'
import { setLifted } from './zone/zone.store'

// FL-5(위치 영역): 이동 모드에서 등록한 위치(A~Z)를 던지기 대상으로 — vault REF-fling.md "위치 영역".
// 서버는 위치를 모른다 -> 맞춘 상태를 저장하지 않는 1회성 배치(카드 x·y·w·h만 PATCH). 어느 칸에 있는지는 카드 자리로 판정한다
export interface SpotArea { id: string; letter: string; rect: Rect } // rect = 보드 좌표(정수)

const round = (r: Rect): Rect => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) })

// 지금 탁자의 위치 영역 = 등록 화면이 덮는 자리(지금 화면 크기 ÷ 등록 배율 -> 기기마다 크기 다름)
export function spotAreas(): SpotArea[] {
  const scr = spotScreen()
  if (!scr) return []
  return Object.entries(spotStore.get().spots).map(([letter, p]) => ({ id: `spot-${letter}`, letter, rect: round(spotRect(p, scr.sw, scr.sh)) }))
}

// 던진 카드를 위치 영역의 side 쪽 1/2로(규칙은 구역과 같음 = zone/fling.ts). 처리했으면 true(부른 쪽은 자리 저장을 하지 않음)
export function flingIntoSpot(cardId: number, spot: SpotArea, side: FlingSide, tilt: FlingTilt): boolean {
  const desk = deskStore.get(), card = desk.cards.get(cardId)
  if (!card || card.level < LEVEL.operate) return false
  // 영역의 칸에 놓인 다른 카드(구역에 맞춘 카드는 구역의 것) — 같은 칸이면 위에 그려진 것 먼저
  const others = [...desk.cards.values()]
    .filter((c) => c.id !== card.id && !c.snap && c.level >= LEVEL.operate)
    .sort((a, b) => b.z - a.z || b.id - a.id)
    .flatMap((c) => {
      const slot = spotSlotOf(spot.rect, c)
      return slot ? [{ c, slot }] : []
    })
  const placed: Placed[] = others.map((o) => ({ id: o.c.id, slot: o.slot }))
  // 영역의 방향 = 놓인 반 칸이 정함(l·r = 좌우, t·b = 위아래), 반 칸이 없으면 던진 쪽
  const dir: SplitDir = placed.some((p) => p.slot === 'l' || p.slot === 'r') ? 'col' : placed.some((p) => p.slot === 't' || p.slot === 'b') ? 'row' : dirOf(side)
  const plan = fling(dir, placed, side, tilt, card.snap ? null : spotSlotOf(spot.rect, card))
  for (const m of plan.moves) {
    const o = others.find((x) => x.c.id === m.id)
    if (o) void moveCard(o.c.id, spotSlotRect(spot.rect, m.slot, o.c.kind))
  }
  // 밀려난 카드 = 던진 카드가 있던 자리로(크기 그대로 — 영역 배치는 맞추기 전 크기를 기억하지 않음).
  // 그 자리가 공유 구역 위면 옮기지 않는다: 던지기 한 번으로 남의 카드가 구역에 들어가 공유되면 안 됨(그대로 겹쳐 둠)
  const out = plan.out !== null ? others.find((x) => x.c.id === plan.out)?.c : undefined
  if (out) {
    const to = { x: card.x, y: card.y, w: out.w, h: out.h }
    if (!card.snap && !desk.zones.some((z) => shareIn(to, z) >= SHARE_AT)) void moveCard(out.id, { x: to.x, y: to.y })
  }
  // plan.free(다시 나눌 때 칸이 모자란 카드)는 그대로 둔다: 저장한 맞춤이 없어 풀 것이 없음
  void moveCard(card.id, { ...spotSlotRect(spot.rect, plan.slot, card.kind), front: true }) // 크기를 같이 줌 = 구역 맞춤이 있었으면 풀림
  setLifted(null)
  return true
}

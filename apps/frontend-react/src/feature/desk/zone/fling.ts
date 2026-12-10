import type { SnapSlot, SplitDir } from '../api/desk.api'
import type { FlingSide, FlingTilt } from './flingZone'
import { slotDir, slotIn } from './snap'

// 던져 맞추기의 칸 규칙 — 서버 internal/supervisor/board/fling.go와 같은 규칙(vault REF-fling.md "칸 채우기").
// 여기 결과는 화면에 먼저 그리는 용도이고 정답은 서버 응답. 시험 값 = 서버 testdata/fling.json을 같이 읽는다

export interface Placed<Id = number> { id: Id; slot: SnapSlot }
export interface FlingPlan<Id = number> {
  dir: SplitDir // 구역이 나뉘는 방향
  slot: SnapSlot // 던진 카드의 칸
  moves: Placed<Id>[] // 칸이 바뀌는 다른 카드
  free: Id[] // 다시 나눌 때 칸이 모자라 맞춤이 풀리는 카드(제자리, 맞추기 전 크기)
  out: Id | null // 맞바꿈으로 밀려난 카드 — 던진 카드가 떠난 자리로(FL-Q14(맞바꿀 때 밀려난 카드))
}

const OPPOSITE: Record<FlingSide, FlingSide> = { l: 'r', r: 'l', t: 'b', b: 't' }
// 그 쪽 1/2을 둘로 나눈 1/4 칸: 앞(위·왼쪽), 뒤(아래·오른쪽)
export const SIDE_QUARTERS: Record<FlingSide, readonly [SnapSlot, SnapSlot]> = { l: ['tl', 'bl'], r: ['tr', 'br'], t: ['tl', 'tr'], b: ['bl', 'br'] }
// 칸 가운데 자리(구역을 4x4로 봤을 때 x, y) — 다시 나눌 때 왼쪽·위에 있던 카드를 앞 칸에
const SPOT: Record<SnapSlot, readonly [number, number]> = { l: [1, 2], r: [3, 2], t: [2, 1], b: [2, 3], tl: [1, 1], tr: [3, 1], bl: [1, 3], br: [3, 3], full: [2, 2] }

// side 쪽 1/2로 던졌을 때의 칸 배치. dir = 지금 구역 방향, others = 던진 카드를 뺀 그 구역의 맞춘 카드(같은 칸이면 위에 그려진 것 먼저),
// from = 던진 카드가 이 구역에 맞춰져 있던 칸(null = 아님)
export function fling<Id>(dir: SplitDir, others: readonly Placed<Id>[], side: FlingSide, tilt: FlingTilt, from: SnapSlot | null): FlingPlan<Id> {
  const want = slotDir(side)!
  if (others.length > 0 && (dir !== want || others.some((o) => o.slot === 'full'))) return resplit(others, side) // FL-Q11(좌우·위아래 섞임)
  const plan: FlingPlan<Id> = { dir: want, slot: side, moves: [], free: [], out: null }
  const top = (slot: SnapSlot) => others.find((o) => o.slot === slot)
  const q = SIDE_QUARTERS[side], x = top(side)
  if (x) {
    // 1/2이 차 있음 = 둘 다 1/4. 기울기가 없으면 원래 카드가 앞(FL-Q7·FL-Q13)
    plan.slot = tilt < 0 ? q[0] : q[1]
    plan.moves = [{ id: x.id, slot: tilt < 0 ? q[1] : q[0] }]
    return plan
  }
  const a = top(q[0]), b = top(q[1])
  if (!a && !b) return plan // 빈 1/2
  if (!a) return { ...plan, slot: q[0] }
  if (!b) return { ...plan, slot: q[1] }
  // 1/4 둘 다 참 = 기울기로 고른 칸의 카드와 맞바꿈(FL-Q8)
  plan.slot = tilt < 0 ? q[0] : q[1]
  const y = top(plan.slot)!
  if (from === plan.slot) return plan // 제 칸으로 돌아옴
  if (from && slotIn(want, from)) plan.moves = [{ id: y.id, slot: from }]
  else plan.out = y.id
  return plan
}

// 구역을 side의 방향으로 다시 나눔: 던진(맞춘) 카드 = side 쪽 1/2, 원래 카드 = 반대쪽 1/2(두 장이면 1/4 두 칸, 더 많으면 나머지는 풀림).
// moves에는 칸 이름이 바뀌는 카드만(이름이 같아도 자리는 새 방향의 식으로 다시 계산됨)
export function resplit<Id>(others: readonly Placed<Id>[], side: FlingSide): FlingPlan<Id> {
  const want = slotDir(side)!, opp = OPPOSITE[side]
  const plan: FlingPlan<Id> = { dir: want, slot: side, moves: [], free: [], out: null }
  const key = (p: Placed<Id>) => (want === 'row' ? SPOT[p.slot][0] * 10 + SPOT[p.slot][1] : SPOT[p.slot][1] * 10 + SPOT[p.slot][0])
  const sorted = others.map((o, i) => ({ o, i })).sort((p, q) => key(p.o) - key(q.o) || p.i - q.i).map((p) => p.o)
  const to: readonly SnapSlot[] = sorted.length > 1 ? SIDE_QUARTERS[opp] : [opp]
  sorted.forEach((o, i) => {
    if (i >= to.length) plan.free.push(o.id)
    else if (o.slot !== to[i]) plan.moves.push({ id: o.id, slot: to[i] })
  })
  return plan
}

// 머물러 맞추기의 배치(서버 snapCard와 같은 규칙): 지금과 다른 방향의 반 칸이면 방향을 바꾸고, 새 방향에 없는 칸의 카드가 있을 때만 다시 나눔(FL-Q11)
export function dwell<Id>(dir: SplitDir, others: readonly Placed<Id>[], slot: SnapSlot): FlingPlan<Id> {
  const want = slotDir(slot)
  if (want && want !== dir && others.some((o) => !slotIn(want, o.slot))) return resplit(others, slot as FlingSide)
  return { dir: want ?? dir, slot, moves: [], free: [], out: null }
}

package board

import "sort"

// 던져 맞추기의 칸 규칙 — FL(던져 맞추기), vault REF-fling.md "칸 채우기".
// 프론트(feature/desk/zone/fling.ts)가 같은 규칙으로 미리 그린다. 시험 값 = testdata/fling.json(Go·vitest가 같은 파일을 읽음)

// Placed: 구역에 맞춰 둔 카드 하나
type Placed struct {
	ID   int64  `json:"id"`
	Slot string `json:"slot"`
}

// FlingPlan: 카드를 던진 결과
type FlingPlan struct {
	Dir   string   `json:"dir"`   // 구역이 나뉘는 방향
	Slot  string   `json:"slot"`  // 던진 카드의 칸
	Moves []Placed `json:"moves"` // 칸이 바뀌는 다른 카드
	Free  []int64  `json:"free"`  // 다시 나눌 때 칸이 모자라 맞춤이 풀리는 카드(제자리에서 맞추기 전 크기로)
	Out   int64    `json:"out"`   // 맞바꿈으로 밀려난 카드(0 = 없음). 갈 곳 = 던진 카드가 떠난 자리(호출자가 정함, FL-Q14(맞바꿀 때 밀려난 카드))
}

var (
	sideOpposite = map[string]string{SlotLeft: SlotRight, SlotRight: SlotLeft, SlotTop: SlotBottom, SlotBottom: SlotTop}
	// 그 쪽 1/2을 둘로 나눈 1/4 칸: 앞(위·왼쪽), 뒤(아래·오른쪽)
	sideQuarters = map[string][2]string{SlotLeft: {"tl", "bl"}, SlotRight: {"tr", "br"}, SlotTop: {"tl", "tr"}, SlotBottom: {"bl", "br"}}
	// 칸 가운데 자리(구역을 4x4로 봤을 때 x, y) — 다시 나눌 때 왼쪽·위에 있던 카드를 앞 칸에 두려고
	slotSpot = map[string][2]int{SlotLeft: {1, 2}, SlotRight: {3, 2}, SlotTop: {2, 1}, SlotBottom: {2, 3}, "tl": {1, 1}, "tr": {3, 1}, "bl": {1, 3}, "br": {3, 3}, SlotFull: {2, 2}}
)

// ValidSide: 던져 맞출 수 있는 쪽(l·r·t·b)
func ValidSide(side string) bool { return SlotDir(side) != "" }

// Fling: side 쪽 1/2로 던졌을 때의 칸 배치.
// dir = 지금 구역 방향, others = 던진 카드를 뺀 그 구역의 맞춘 카드(같은 칸이면 위에 그려진 것 먼저),
// tilt = 던진 방향 기울기(-1 = 위·왼쪽, +1 = 아래·오른쪽, 0 = 거의 없음), from = 던진 카드가 이 구역에 맞춰져 있던 칸("" = 아님)
func Fling(dir string, others []Placed, side string, tilt int, from string) FlingPlan {
	want := SlotDir(side)
	full := false
	for _, o := range others {
		full = full || o.Slot == SlotFull
	}
	if len(others) > 0 && (dir != want || full) {
		return Resplit(others, side) // FL-Q11(좌우·위아래 섞임): 던진 방향이 이김. 꽉 찬 카드도 반대쪽으로 비킴
	}
	plan := FlingPlan{Dir: want, Slot: side}
	top := func(slot string) int64 {
		for _, o := range others {
			if o.Slot == slot {
				return o.ID
			}
		}
		return 0
	}
	q := sideQuarters[side]
	if x := top(side); x != 0 { // 1/2이 차 있음 = 둘 다 1/4. FL-Q7(1/4로 나눌 때 위아래)·FL-Q13(기울기가 거의 없을 때 = 원래 카드가 앞)
		mine, theirs := q[1], q[0]
		if tilt < 0 {
			mine, theirs = q[0], q[1]
		}
		plan.Slot, plan.Moves = mine, []Placed{{ID: x, Slot: theirs}}
		return plan
	}
	a, b := top(q[0]), top(q[1])
	switch {
	case a == 0 && b == 0: // 빈 1/2
	case a == 0:
		plan.Slot = q[0]
	case b == 0:
		plan.Slot = q[1]
	default: // 1/4 둘 다 참 = 기울기로 고른 칸의 카드와 맞바꿈 — FL-Q8(1/4 다 참)
		plan.Slot = q[1]
		if tilt < 0 {
			plan.Slot = q[0]
		}
		switch y := top(plan.Slot); {
		case from == plan.Slot: // 제 칸으로 돌아옴
		case from != "" && SlotIn(want, from):
			plan.Moves = []Placed{{ID: y, Slot: from}}
		default:
			plan.Out = y
		}
	}
	return plan
}

// Resplit: 구역을 side의 방향으로 다시 나눈다 — 던진(맞춘) 카드 = side 쪽 1/2, 원래 카드 = 반대쪽 1/2(두 장이면 1/4 두 칸, 그보다 많으면 나머지는 맞춤이 풀림).
// 앞 칸에는 왼쪽(위)에 있던 카드가 간다. Moves에는 칸 이름이 바뀌는 카드만 담는다(이름이 같아도 자리는 새 방향의 식으로 다시 계산됨)
func Resplit(others []Placed, side string) FlingPlan {
	want, opp := SlotDir(side), sideOpposite[side]
	plan := FlingPlan{Dir: want, Slot: side}
	sorted := append([]Placed(nil), others...)
	key := func(p Placed) int { // row로 나누면 반대쪽 1/2이 좌우로 갈림 = x 먼저, col이면 y 먼저
		s := slotSpot[p.Slot]
		if want == DirRow {
			return s[0]*10 + s[1]
		}
		return s[1]*10 + s[0]
	}
	sort.SliceStable(sorted, func(i, j int) bool { return key(sorted[i]) < key(sorted[j]) })
	to := []string{opp}
	if len(sorted) > 1 {
		q := sideQuarters[opp]
		to = q[:]
	}
	for i, o := range sorted {
		switch {
		case i >= len(to):
			plan.Free = append(plan.Free, o.ID)
		case o.Slot != to[i]:
			plan.Moves = append(plan.Moves, Placed{ID: o.ID, Slot: to[i]})
		}
	}
	return plan
}

package board

import "math"

// 구역 안 맞춤(가장자리 스냅) — S5(서버 보강), REF-react-rework-f5.md
// 맞춘 카드의 자리·크기는 저장한 값이 아니라 구역 자리 + 비율(Split) + 칸에서 계산한다. 프론트(snap.ts)와 식이 같아야 한다

const (
	SnapGap    = 8    // 구역 벽·경계선과 카드 사이 간격
	SplitShare = 0.15 // 경계선을 끌어도 한쪽 칸은 구역의 이만큼 이상
	ZoneLabelH = 40   // 구역 위 변 바깥의 라벨 탭 높이 — 다른 구역이 이 띠를 덮지 못한다(라벨-1(구역 머리 라벨))
)

// 맞춤 칸: 왼쪽·오른쪽 반(l·r), 꽉(full), 네 귀(tl·tr·bl·br)
const (
	SlotLeft  = "l"
	SlotRight = "r"
	SlotFull  = "full"
)

type slot struct {
	col int // 0 = 구역 폭 전체, 1 = 왼쪽 열, 2 = 오른쪽 열
	row int // 0 = 구역 높이 전체, 1 = 위, 2 = 아래
}

var slots = map[string]slot{
	SlotLeft: {1, 0}, SlotRight: {2, 0}, SlotFull: {0, 0},
	"tl": {1, 1}, "tr": {2, 1}, "bl": {1, 2}, "br": {2, 2},
}

func ValidSlot(name string) bool { _, ok := slots[name]; return ok }

// Split: 구역의 경계선 비율. X = 세로 경계선(폭에서), YL·YR = 왼쪽·오른쪽 열의 가로 경계선(높이에서)
type Split struct{ X, YL, YR float64 }

func (s Split) Valid() bool {
	for _, v := range []float64{s.X, s.YL, s.YR} {
		if !(v > 0 && v < 1) { // NaN도 거름
			return false
		}
	}
	return true
}

// cut: 구역의 한 변(length)에서 비율이 가리키는 경계선 자리(px, 그 변의 시작에서)
func cut(length int, ratio float64) int { return int(math.Round(float64(length) * ratio)) }

// SlotRect: 그 칸의 자리·크기. 벽에서는 SnapGap, 경계선에서는 SnapGap / 2씩 띄운다
func SlotRect(zone Rect, sp Split, name string) Rect {
	s := slots[name]
	x0, x1 := zone.X+SnapGap, zone.X+zone.W-SnapGap
	ry := sp.YL
	switch s.col {
	case 1:
		x1 = zone.X + cut(zone.W, sp.X) - SnapGap/2
	case 2:
		x0, ry = zone.X+cut(zone.W, sp.X)+SnapGap/2, sp.YR
	}
	y0, y1 := zone.Y+SnapGap, zone.Y+zone.H-SnapGap
	switch s.row {
	case 1:
		y1 = zone.Y + cut(zone.H, ry) - SnapGap/2
	case 2:
		y0 = zone.Y + cut(zone.H, ry) + SnapGap/2
	}
	return Rect{X: x0, Y: y0, W: x1 - x0, H: y1 - y0}
}

// Snapped: 구역에 맞춰 둔 카드 하나(칸 + 그 종류의 최소 크기)
type Snapped struct {
	Slot string
	Min  Size
}

// SlotsFit: 맞춘 카드가 전부 종류 최소 크기 이상인지 — 구역 크기를 줄일 때(비율은 그대로, F5-Q9(맞춘 카드는 종류 최소까지))
func SlotsFit(zone Rect, sp Split, cards []Snapped) bool {
	for _, c := range cards {
		if r := SlotRect(zone, sp, c.Slot); r.W < c.Min.W || r.H < c.Min.H {
			return false
		}
	}
	return true
}

// Clamp: 경계선을 맞춘 카드가 모두 들어가는 범위 안으로 옮긴다(범위 안이면 그대로). 양쪽 칸 = 종류 최소 이상 + 구역의 SplitShare 이상.
// false = 어떻게 놓아도 안 들어감(구역이 좁음)
func (s Split) Clamp(zone Rect, cards []Snapped) (Split, bool) {
	need := func(col, row int, w bool) int { // 그 열(행)에 놓인 카드의 최소 폭(높이) 중 가장 큰 값
		n := 0
		for _, c := range cards {
			sl := slots[c.Slot]
			switch {
			case w && sl.col == col:
				n = max(n, c.Min.W)
			case !w && sl.col == col && sl.row == row:
				n = max(n, c.Min.H)
			}
		}
		return n
	}
	ok := true
	// fit: 경계선 자리를 [앞 칸 최소, 뒤 칸 최소]가 지켜지는 범위로. 경계선 양옆 간격 = SnapGap(벽) + SnapGap / 2
	fit := func(length int, ratio float64, before, after int) float64 {
		share, pad := int(math.Ceil(float64(length)*SplitShare)), SnapGap+SnapGap/2
		lo, hi := max(before, share)+pad, length-max(after, share)-pad
		at := cut(length, ratio)
		switch {
		case lo > hi:
			ok = false
		case at < lo:
			return float64(lo) / float64(length)
		case at > hi:
			return float64(hi) / float64(length)
		}
		return ratio
	}
	out := Split{
		X:  fit(zone.W, s.X, need(1, 0, true), need(2, 0, true)),
		YL: fit(zone.H, s.YL, need(1, 1, false), need(1, 2, false)),
		YR: fit(zone.H, s.YR, need(2, 1, false), need(2, 2, false)),
	}
	return out, ok && SlotsFit(zone, out, cards) // 열 전체·꽉 칸의 높이와 꽉 칸의 폭은 경계선으로 못 맞춤
}

// PushIn: 구역 크기가 바뀔 때 맞추지 않은 카드를 새 구역 안으로 민다 — 크기는 그대로(분할-8(줄여도 카드 크기 유지)).
// false = 줄인 쪽으로 카드가 안 들어감(그 크기로는 못 줄임). 안 줄인 쪽이 원래 구역보다 큰 카드면 그 축은 그대로 둔다
func PushIn(card, old, zone Rect) (Rect, bool) {
	axis := func(pos, size, oldLen, lo, length int) (int, bool) {
		if size > length-2*SnapGap {
			return pos, length >= oldLen
		}
		return max(lo+SnapGap, min(pos, lo+length-SnapGap-size)), true
	}
	x, okX := axis(card.X, card.W, old.W, zone.X, zone.W)
	y, okY := axis(card.Y, card.H, old.H, zone.Y, zone.H)
	card.X, card.Y = x, y
	return card, okX && okY
}

// ZonesClash: 두 구역이 겹치거나 한쪽의 라벨 띠(위 변 바깥 ZoneLabelH)를 다른 쪽이 덮는지 — 구역-7(구역끼리 안 겹침) + 라벨-1
func ZonesClash(a, b Rect) bool {
	label := func(r Rect) Rect { return Rect{X: r.X, Y: r.Y - ZoneLabelH, W: r.W, H: r.H + ZoneLabelH} }
	return label(a).overlaps(b) || label(b).overlaps(a)
}

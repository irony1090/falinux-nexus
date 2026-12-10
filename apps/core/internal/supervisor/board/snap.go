package board

import "math"

// 구역 안 맞춤(가장자리 스냅) — S5(서버 보강), REF-react-rework-f5.md · 위아래 나눔 = FL-1(칸 구조 확장), REF-fling.md
// 맞춘 카드의 자리·크기는 저장한 값이 아니라 구역 자리 + 나눔(Split) + 칸에서 계산한다. 프론트(snap.ts)와 식이 같아야 한다

const (
	SnapGap    = 8    // 구역 벽·경계선과 카드 사이 간격
	SplitShare = 0.15 // 경계선을 끌어도 한쪽 칸은 구역의 이만큼 이상
	ZoneLabelH = 40   // 구역 위 변 바깥의 라벨 탭 높이 — 다른 구역이 이 띠를 덮지 못한다(라벨-1(구역 머리 라벨))
)

// 구역을 먼저 나누는 방향
const (
	DirCol = "col" // 좌우 먼저: 세로 경계선 X + 열마다 가로 경계선 YL·YR
	DirRow = "row" // 위아래 먼저: 가로 경계선 Y + 행마다 세로 경계선 XT·XB — FL-Q6(위·아래로 던짐)
)

// 맞춤 칸: 반(l·r = col에서만, t·b = row에서만), 꽉(full), 네 귀(tl·tr·bl·br — 자리는 같고 식만 방향을 따름)
const (
	SlotLeft   = "l"
	SlotRight  = "r"
	SlotTop    = "t"
	SlotBottom = "b"
	SlotFull   = "full"
)

// slot: 먼저 나눈 축(main)과 그 안에서 다시 나눈 축(sub)에서의 자리. 0 = 전체, 1 = 앞(왼쪽·위), 2 = 뒤
type slot struct{ main, sub int }

var (
	colSlots = map[string]slot{SlotLeft: {1, 0}, SlotRight: {2, 0}, SlotFull: {0, 0}, "tl": {1, 1}, "bl": {1, 2}, "tr": {2, 1}, "br": {2, 2}}
	rowSlots = map[string]slot{SlotTop: {1, 0}, SlotBottom: {2, 0}, SlotFull: {0, 0}, "tl": {1, 1}, "tr": {1, 2}, "bl": {2, 1}, "br": {2, 2}}
)

func slotsOf(dir string) map[string]slot {
	if dir == DirRow {
		return rowSlots
	}
	return colSlots
}

func ValidDir(dir string) bool { return dir == DirCol || dir == DirRow }

// ValidSlot: 어느 방향에서든 있는 칸 이름인지
func ValidSlot(name string) bool { return SlotIn(DirCol, name) || SlotIn(DirRow, name) }

// SlotIn: 그 방향으로 나눈 구역에 있는 칸인지
func SlotIn(dir, name string) bool { _, ok := slotsOf(dir)[name]; return ok }

// SlotDir: 그 칸이 요구하는 방향(l·r = col, t·b = row). "" = 어느 방향이든(꽉·네 귀)
func SlotDir(name string) string {
	switch name {
	case SlotLeft, SlotRight:
		return DirCol
	case SlotTop, SlotBottom:
		return DirRow
	}
	return ""
}

// Split: 구역의 나눔. Dir 방향의 경계선 셋만 칸 계산에 쓰고, 다른 방향의 셋은 그 방향으로 돌아올 때를 위해 그대로 둔다.
// 비율 = 구역 폭(세로 경계선)·높이(가로 경계선)에서 경계선이 놓인 곳(0 ~ 1)
type Split struct {
	Dir       string
	X, YL, YR float64 // col: 세로 경계선, 왼쪽·오른쪽 열의 가로 경계선
	Y, XT, XB float64 // row: 가로 경계선, 위·아래 행의 세로 경계선
}

func (s Split) row() bool { return s.Dir == DirRow }

// lines: 지금 방향의 경계선 셋(먼저 나눈 선, 앞 칸의 선, 뒤 칸의 선)
func (s Split) lines() (main, a, b float64) {
	if s.row() {
		return s.Y, s.XT, s.XB
	}
	return s.X, s.YL, s.YR
}

func (s Split) withLines(main, a, b float64) Split {
	if s.row() {
		s.Y, s.XT, s.XB = main, a, b
	} else {
		s.X, s.YL, s.YR = main, a, b
	}
	return s
}

// Turned: 방향만 바꾼 나눔(비율은 그대로)
func (s Split) Turned(dir string) Split { s.Dir = dir; return s }

func (s Split) Valid() bool {
	for _, v := range []float64{s.X, s.YL, s.YR, s.Y, s.XT, s.XB} {
		if !(v > 0 && v < 1) { // NaN도 거름
			return false
		}
	}
	return ValidDir(s.Dir)
}

// turn: x·y를 맞바꾼 사각형·크기. row 구역은 맞바꿔서 col 식 하나로 계산한 뒤 되돌린다(식을 두 벌 두지 않음)
func (r Rect) turn() Rect { return Rect{X: r.Y, Y: r.X, W: r.H, H: r.W} }
func (s Size) turn() Size { return Size{W: s.H, H: s.W} }

// cut: 구역의 한 변(length)에서 비율이 가리키는 경계선 자리(px, 그 변의 시작에서)
func cut(length int, ratio float64) int { return int(math.Round(float64(length) * ratio)) }

// SlotRect: 그 칸의 자리·크기. 벽에서는 SnapGap, 경계선에서는 SnapGap / 2씩 띄운다. 그 방향에 없는 칸 이름은 꽉으로 본다(서버는 저장하지 않음)
func SlotRect(zone Rect, sp Split, name string) Rect {
	s := slotsOf(sp.Dir)[name]
	z := zone
	if sp.row() {
		z = zone.turn()
	}
	main, a, b := sp.lines()
	x0, x1, sub := z.X+SnapGap, z.X+z.W-SnapGap, a
	switch s.main {
	case 1:
		x1 = z.X + cut(z.W, main) - SnapGap/2
	case 2:
		x0, sub = z.X+cut(z.W, main)+SnapGap/2, b
	}
	y0, y1 := z.Y+SnapGap, z.Y+z.H-SnapGap
	switch s.sub {
	case 1:
		y1 = z.Y + cut(z.H, sub) - SnapGap/2
	case 2:
		y0 = z.Y + cut(z.H, sub) + SnapGap/2
	}
	out := Rect{X: x0, Y: y0, W: x1 - x0, H: y1 - y0}
	if sp.row() {
		return out.turn()
	}
	return out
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

// Clamp: 지금 방향의 경계선을 맞춘 카드가 모두 들어가는 범위 안으로 옮긴다(범위 안이면 그대로). 양쪽 칸 = 종류 최소 이상 + 구역의 SplitShare 이상.
// false = 어떻게 놓아도 안 들어감(구역이 좁음)
func (s Split) Clamp(zone Rect, cards []Snapped) (Split, bool) {
	z, table := zone, slotsOf(s.Dir)
	if s.row() {
		z = zone.turn()
	}
	need := func(main, sub int, w bool) int { // 그 열(행)에 놓인 카드의 최소 폭(높이) 중 가장 큰 값 — 맞바꾼 축 기준
		n := 0
		for _, c := range cards {
			sl, least := table[c.Slot], c.Min
			if s.row() {
				least = least.turn()
			}
			switch {
			case w && sl.main == main:
				n = max(n, least.W)
			case !w && sl.main == main && sl.sub == sub:
				n = max(n, least.H)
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
	main, a, b := s.lines()
	out := s.withLines(
		fit(z.W, main, need(1, 0, true), need(2, 0, true)),
		fit(z.H, a, need(1, 1, false), need(1, 2, false)),
		fit(z.H, b, need(2, 1, false), need(2, 2, false)),
	)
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

// ValidAreaKey: 위치 영역 열쇠(브라우저가 위치마다 만든 값, FL-6a(카드의 영역 기억)) — 영숫자·-·_ 1~64자(마이그레이션 00011의 CHECK와 같음)
func ValidAreaKey(k string) bool {
	if len(k) < 1 || len(k) > 64 {
		return false
	}
	for _, r := range k {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' || r == '_') {
			return false
		}
	}
	return true
}

package board

import (
	"math"
	"slices"
)

// 새 카드 자리 계산 — 자리-1(부모와 이음선) ~ 자리-3(완전히 가리면 사선으로), REF-react-rework-s1.md "자리 계산"

const (
	Gap        = 32  // 부모와의 간격·사선으로 비켜 놓는 양
	CoverRatio = 0.7 // 어떤 카드 넓이의 이만큼을 덮으면 "가림"
	maxShift   = 20
	maxRay     = 20 // 화면 쪽 자리가 막히면 같은 방향으로 Gap씩 더 멀리, 이만큼까지
)

type Point struct{ X, Y int }

type Rect struct{ X, Y, W, H int }

func (r Rect) overlaps(o Rect) bool {
	return r.X < o.X+o.W && o.X < r.X+r.W && r.Y < o.Y+o.H && o.Y < r.Y+r.H
}

// covers: r이 o 넓이의 CoverRatio 이상을 덮는지
func (r Rect) covers(o Rect) bool {
	w := min(r.X+r.W, o.X+o.W) - max(r.X, o.X)
	h := min(r.Y+r.H, o.Y+o.H) - max(r.Y, o.Y)
	if w <= 0 || h <= 0 || o.W <= 0 || o.H <= 0 {
		return false
	}
	return float64(w)*float64(h) >= CoverRatio*float64(o.W)*float64(o.H)
}

// Place: 새 카드의 왼쪽 위 자리. others = 그 탁자의 다른 카드 전부(부모 포함).
// at이 있으면 그 자리가 기준(프론트가 놓을 곳을 줌), 없으면 부모 주변. 둘 다 없으면 (0, 0).
// view = 연 사람 화면 가운데(탁자 좌표, 없으면 nil) — 부모 밖이면 부모 중심에서 그 방향으로 놓는다(towardView)
func Place(size Size, parent *Rect, at *Point, view *Point, others []Rect) Point {
	base := Point{}
	switch {
	case at != nil:
		base = *at
	case parent != nil:
		p := *parent
		if c, first, ok := towardView(size, p, view, others); ok {
			return c
		} else if first != nil {
			base = *first
			break
		}
		cands := around(size, p) // 조금도 안 겹치는 첫 후보
		for _, c := range cands {
			if !overlapsAny(Rect{c.X, c.Y, size.W, size.H}, others) {
				return c
			}
		}
		base = cands[0]
	}
	return stepOff(size, base, others)
}

// PlaceClear: blocks(카드·구역) 어느 것과도 조금도 안 겹치는 자리. 부모의 오른쪽 -> 아래 -> 왼쪽 -> 위, 다 막혔으면 오른쪽으로 막는 것을 하나씩 지나간다
func PlaceClear(size Size, parent *Rect, blocks []Rect) Point {
	var p Rect
	if parent != nil {
		p = *parent
	}
	for _, c := range around(size, p) {
		if !overlapsAny(Rect{c.X, c.Y, size.W, size.H}, blocks) {
			return c
		}
	}
	cur := Rect{p.X + p.W + Gap, p.Y, size.W, size.H}
	for moved := true; moved; { // X가 늘기만 하고 blocks는 유한해서 끝난다
		moved = false
		for _, b := range blocks {
			if cur.overlaps(b) {
				cur.X, moved = b.X+b.W+Gap, true
			}
		}
	}
	return Point{cur.X, cur.Y}
}

// around: 부모의 오른쪽 -> 아래 -> 왼쪽 -> 위
func around(size Size, p Rect) []Point {
	return []Point{
		{p.X + p.W + Gap, p.Y},
		{p.X, p.Y + p.H + Gap},
		{p.X - Gap - size.W, p.Y},
		{p.X, p.Y - Gap - size.H},
	}
}

// towardView: 작업D(REF-react-rework-s1.md "자리 계산") — 새 카드 중심을 부모 중심에서 view로 가는 선 위, 부모와 Gap 떨어지는
// 가장 가까운 곳에 둔다(줄 맞춤 없음, 사용자 12-06). 막히면 같은 방향으로 Gap씩 maxRay번까지 더 멀리.
// ok = 빈자리를 찾음 / first = 다 막혔을 때 비켜 놓기를 시작할 처음 자리 / 둘 다 없음 = view가 없거나 부모 안(상하좌우 그대로)
func towardView(size Size, p Rect, view *Point, others []Rect) (Point, *Point, bool) {
	if view == nil || (view.X >= p.X && view.X <= p.X+p.W && view.Y >= p.Y && view.Y <= p.Y+p.H) {
		return Point{}, nil, false
	}
	cx, cy := float64(p.X)+float64(p.W)/2, float64(p.Y)+float64(p.H)/2
	dx, dy := float64(view.X)-cx, float64(view.Y)-cy
	l := math.Hypot(dx, dy)
	dx, dy = dx/l, dy/l
	// 새 카드 중심이 이 상자(부모 + Gap + 새 카드 반 크기) 밖이면 부모와 Gap 이상 떨어진다 -> 선이 상자를 나가는 곳
	hw, hh := float64(size.W)/2, float64(size.H)/2
	ex, ey := float64(p.W)/2+Gap+hw, float64(p.H)/2+Gap+hh
	t := math.Inf(1)
	if dx != 0 {
		t = ex / math.Abs(dx)
	}
	if dy != 0 {
		t = min(t, ey/math.Abs(dy))
	}
	var first Point
	for k := range maxRay + 1 {
		d := t + float64(k*Gap)
		c := Point{int(math.Round(cx + dx*d - hw)), int(math.Round(cy + dy*d - hh))}
		if k == 0 {
			first = c
		}
		if !overlapsAny(Rect{c.X, c.Y, size.W, size.H}, others) {
			return c, nil, true
		}
	}
	return Point{}, &first, false
}

func overlapsAny(r Rect, others []Rect) bool {
	for _, o := range others {
		if r.overlaps(o) {
			return true
		}
	}
	return false
}

// stepOff: 가려지는 카드가 있으면 그 카드에서 (+Gap, +Gap)으로 비켜 놓는다(계단처럼 이어짐).
// 한 번 가려졌던 카드는 다시 보지 않는다 — 비켜 놓아도 넓이 대부분이 겹쳐서, 다시 보면 계단을 거슬러 올라가 같은 자리를 맴돈다
func stepOff(size Size, p Point, others []Rect) Point {
	seen := make([]bool, len(others))
	for range maxShift {
		cur := Rect{p.X, p.Y, size.W, size.H}
		pick := -1
		for i, o := range others {
			if seen[i] || !cur.covers(o) {
				continue
			}
			seen[i] = true
			// 가장 오른쪽 아래 카드에서 비켜야 계단 끝에 놓인다
			if pick < 0 || o.X+o.Y > others[pick].X+others[pick].Y {
				pick = i
			}
		}
		if pick < 0 {
			return p
		}
		p = Point{others[pick].X + Gap, others[pick].Y + Gap}
	}
	return p
}

// Side: 기준 카드의 어느 쪽에 놓을지
type Side string

const (
	SideRight Side = "right"
	SideBelow Side = "below"
	SideLeft  Side = "left"
	SideAbove Side = "above"
)

// PlaceSide: p의 side 쪽으로 Gap 띄운 자리. 막혔으면 같은 방향으로 막는 것을 하나씩 지나간다. 모르는 side = false
func PlaceSide(size Size, p Rect, side Side, blocks []Rect) (Point, bool) {
	i := slices.Index([]Side{SideRight, SideBelow, SideLeft, SideAbove}, side)
	if i < 0 {
		return Point{}, false
	}
	at := around(size, p)[i]
	cur := Rect{at.X, at.Y, size.W, size.H}
	for moved := true; moved; { // 한 방향으로만 가고 blocks는 유한해서 끝난다
		moved = false
		for _, b := range blocks {
			if !cur.overlaps(b) {
				continue
			}
			next := around(size, b)[i]
			if side == SideRight || side == SideLeft {
				cur.X = next.X
			} else {
				cur.Y = next.Y
			}
			moved = true
		}
	}
	return Point{cur.X, cur.Y}, true
}

// PlaceIn: area 안에 다 들어가고 blocks와 안 겹치는 자리 중 area 가운데에 가장 가까운 곳. Gap 띄운 자리가 없을 때만 붙여 놓는다. 없으면 false
func PlaceIn(size Size, area Rect, blocks []Rect) (Point, bool) {
	if p, ok := placeIn(size, area, blocks, Gap); ok {
		return p, true
	}
	return placeIn(size, area, blocks, 0)
}

func placeIn(size Size, area Rect, blocks []Rect, gap int) (Point, bool) {
	maxX, maxY := area.X+area.W-size.W, area.Y+area.H-size.H
	if maxX < area.X || maxY < area.Y {
		return Point{}, false
	}
	mid := Point{(area.X + maxX) / 2, (area.Y + maxY) / 2}
	xs, ys := []int{mid.X, area.X, maxX}, []int{mid.Y, area.Y, maxY}
	var near []Rect // 간격만큼 넓힌 막는 것
	for _, b := range blocks {
		b = Rect{b.X - gap, b.Y - gap, b.W + 2*gap, b.H + 2*gap}
		if !area.overlaps(b) {
			continue
		}
		near = append(near, b)
		xs = append(xs, b.X+b.W, b.X-size.W)
		ys = append(ys, b.Y+b.H, b.Y-size.H)
	}
	var best Point
	found, least := false, 0
	for _, y := range ys {
		for _, x := range xs {
			if x < area.X || x > maxX || y < area.Y || y > maxY {
				continue
			}
			d := (x-mid.X)*(x-mid.X) + (y-mid.Y)*(y-mid.Y)
			if (found && d >= least) || overlapsAny(Rect{x, y, size.W, size.H}, near) {
				continue
			}
			best, least, found = Point{x, y}, d, true
		}
	}
	return best, found
}

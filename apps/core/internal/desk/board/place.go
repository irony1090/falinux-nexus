package board

// 새 카드 자리 계산 — 자리-1(부모와 이음선) ~ 자리-3(완전히 가리면 사선으로), REF-react-rework-s1.md "자리 계산"

const (
	Gap        = 32  // 부모와의 간격·사선으로 비켜 놓는 양
	CoverRatio = 0.7 // 어떤 카드 넓이의 이만큼을 덮으면 "가림"
	maxShift   = 20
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
// at이 있으면 그 자리가 기준(프론트가 놓을 곳을 줌), 없으면 부모 주변. 둘 다 없으면 (0, 0)
func Place(size Size, parent *Rect, at *Point, others []Rect) Point {
	base := Point{}
	switch {
	case at != nil:
		base = *at
	case parent != nil:
		p := *parent
		// 오른쪽 -> 아래 -> 왼쪽 -> 위. 조금도 안 겹치는 첫 후보
		cands := []Point{
			{p.X + p.W + Gap, p.Y},
			{p.X, p.Y + p.H + Gap},
			{p.X - Gap - size.W, p.Y},
			{p.X, p.Y - Gap - size.H},
		}
		for _, c := range cands {
			if !overlapsAny(Rect{c.X, c.Y, size.W, size.H}, others) {
				return c
			}
		}
		base = cands[0]
	}
	return stepOff(size, base, others)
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

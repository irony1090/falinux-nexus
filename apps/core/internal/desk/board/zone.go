package board

import "strings"

// 공유 구역 — S3(카드로 판정), REF-react-rework-s3.md. 구역끼리는 안 겹친다(구역-7(구역끼리 안 겹침))

const (
	ZoneMin    = 200 // 구역 최소 크기(탁자 px)
	ZoneShare  = 0.5 // 카드 넓이의 이만큼이 구역 위면 그 구역의 카드 — 구역-6(50% 이상)
	zoneNoFind = -1
)

// Overlaps: 두 사각형이 겹치는지(변만 닿는 것은 안 겹침)
func (r Rect) Overlaps(o Rect) bool { return r.overlaps(o) }

// share: r 넓이 중 o 위에 있는 비율
func (r Rect) share(o Rect) float64 {
	w := min(r.X+r.W, o.X+o.W) - max(r.X, o.X)
	h := min(r.Y+r.H, o.Y+o.H) - max(r.Y, o.Y)
	if w <= 0 || h <= 0 || r.W <= 0 || r.H <= 0 {
		return 0
	}
	return float64(w) * float64(h) / (float64(r.W) * float64(r.H))
}

// ZoneOf: 카드가 놓인 구역의 순번(없으면 -1). 구역끼리 안 겹치므로 50% 이상인 구역은 많아야 둘(정확히 반반)이고 그때는 앞 순번
func ZoneOf(card Rect, zones []Rect) int {
	for i, z := range zones {
		if card.share(z) >= ZoneShare {
			return i
		}
	}
	return zoneNoFind
}

// FitZone: 카드를 구역 안에 놓는다 — 방문자가 연 카드는 같은 구역 위여야 한다(카드-나(방문자가 실행)).
// 크기는 구역보다 크면 구역에 맞춰 줄이되 종류 최소보다 작게는 안 줄이고, 자리는 구역 안으로 민다(최소 크기가 구역보다 크면 왼쪽 위를 맞춤).
// 구역 최소(200)와 종류 최소 크기로는 늘 50% 이상이 구역 위에 놓인다
func FitZone(card Rect, least Size, zone Rect) Rect {
	card.W = max(least.W, min(card.W, zone.W))
	card.H = max(least.H, min(card.H, zone.H))
	card.X = max(zone.X, min(card.X, zone.X+zone.W-card.W))
	card.Y = max(zone.Y, min(card.Y, zone.Y+zone.H-card.H))
	return card
}

// PathUnder: path가 root이거나 그 아래인지 — 장비 카드의 공유 뿌리(구역-15(방문자는 뿌리 아래에서만)). root "" = 최상위(전부).
// 글자로만 본다: 구분자는 / 와 \ 둘 다, 빈 칸·"."은 무시, ".."이 하나라도 있으면 false. 링크로 뿌리 밖을 가리키는 것은 worker가 거절한다
func PathUnder(root, path string) bool {
	r, ok := pathParts(root)
	if !ok {
		return false
	}
	p, ok := pathParts(path)
	if !ok || len(p) < len(r) {
		return false
	}
	for i := range r {
		if r[i] != p[i] {
			return false
		}
	}
	return true
}

func pathParts(path string) ([]string, bool) {
	var out []string
	for _, part := range strings.FieldsFunc(path, func(c rune) bool { return c == '/' || c == '\\' }) {
		switch part {
		case ".":
		case "..":
			return nil, false
		default:
			out = append(out, part)
		}
	}
	return out, true
}

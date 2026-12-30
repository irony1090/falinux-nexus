package board

import "testing"

func TestZoneOf(t *testing.T) {
	zones := []Rect{{0, 0, 400, 400}, {400, 0, 400, 400}, {0, 1000, 300, 300}}
	cases := []struct {
		card Rect
		want int
	}{
		{Rect{10, 10, 100, 100}, 0},      // 완전히 안
		{Rect{300, 0, 200, 100}, 0},      // 정확히 반반 -> 앞 순번
		{Rect{301, 0, 200, 100}, 1},      // 반 넘게 둘째 구역
		{Rect{-60, 0, 100, 100}, -1},     // 40%만
		{Rect{-50, 0, 100, 100}, 0},      // 정확히 50%
		{Rect{2000, 2000, 100, 100}, -1}, // 구역 밖
		{Rect{0, 900, 300, 200}, 2},      // 아래 반이 셋째 구역
		{Rect{0, 0, 0, 0}, -1},           // 넓이 0
	}
	for _, c := range cases {
		if got := ZoneOf(c.card, zones); got != c.want {
			t.Errorf("ZoneOf(%v) = %d, want %d", c.card, got, c.want)
		}
	}
	if !(Rect{0, 0, 10, 10}).Overlaps(Rect{9, 9, 10, 10}) || (Rect{0, 0, 10, 10}).Overlaps(Rect{10, 0, 10, 10}) {
		t.Error("Overlaps: 변만 닿으면 안 겹침이어야 한다")
	}
}

func TestFitZone(t *testing.T) {
	zone := Rect{1000, 1000, 800, 600}
	least := Size{320, 200}
	cases := []struct{ in, want Rect }{
		{Rect{1100, 1100, 720, 450}, Rect{1080, 1100, 720, 450}},   // 오른쪽으로 삐져나옴 -> 왼쪽으로 민다
		{Rect{0, 0, 720, 450}, Rect{1000, 1000, 720, 450}},         // 왼쪽 위 밖
		{Rect{5000, 5000, 720, 450}, Rect{1080, 1150, 720, 450}},   // 오른쪽 아래 밖
		{Rect{1010, 1010, 720, 450}, Rect{1010, 1010, 720, 450}},   // 이미 안
		{Rect{1000, 1000, 2000, 2000}, Rect{1000, 1000, 800, 600}}, // 구역보다 큼 -> 구역 크기로
	}
	for _, c := range cases {
		if got := FitZone(c.in, least, zone); got != c.want {
			t.Errorf("FitZone(%v) = %v, want %v", c.in, got, c.want)
		}
	}
	// 가장 작은 구역 + 가장 큰 최소 크기(터미널)여도 50% 이상이 구역 위
	small := Rect{0, 0, ZoneMin, ZoneMin}
	for name, k := range Kinds {
		if k.OwnerOnly {
			continue // FitZone = 방문자가 구역 안에 여는 카드·터미널만. 주인만 여는 종류(장비 상세 368x288 등)는 최소 구역보다 클 수 있음
		}
		got := FitZone(Rect{-900, 700, k.Default.W, k.Default.H}, k.Min, small)
		if ZoneOf(got, []Rect{small}) != 0 {
			t.Errorf("%s: FitZone 결과 %v가 최소 구역 위가 아님(share %.2f)", name, got, got.share(small))
		}
		if got.W < k.Min.W || got.H < k.Min.H {
			t.Errorf("%s: 최소 크기보다 작아짐 %v", name, got)
		}
	}
}

func TestPathUnder(t *testing.T) {
	cases := []struct {
		root, path string
		want       bool
	}{
		{"", "", true},
		{"", "/home/a", true},
		{"/home/a", "/home/a", true},
		{"/home/a", "/home/a/", true},
		{"/home/a", "/home/a/b/c.txt", true},
		{"/home/a/", "/home/a/b", true},
		{"/home/a", "/home/ab", false},     // 이름이 앞부분만 같음
		{"/home/a", "/home", false},        // 위
		{"/home/a", "/home/a/../b", false}, // ..
		{"/home/a", "/home/a/b/..", false},
		{"", "/..", false},
		{"/home/a", "/home/./a/b", true},
		{"/home/a", "//home//a//b", true},
		{`C:\Users\me`, `C:\Users\me\doc\a.txt`, true},
		{`C:\Users\me`, `C:/Users/me/doc`, true},
		{`C:\Users\me`, `C:\Users\other`, false},
		{`C:\Users\me`, `c:\Users\me\x`, false}, // 대소문자 다르면 거절(안전한 쪽)
		{"/home/a", "", false},
		{"/home/a/..", "/home/a", false}, // 뿌리에 ..
	}
	for _, c := range cases {
		if got := PathUnder(c.root, c.path); got != c.want {
			t.Errorf("PathUnder(%q, %q) = %v, want %v", c.root, c.path, got, c.want)
		}
	}
}

func TestPlaceClear(t *testing.T) {
	size, p := Size{W: 720, H: 480}, Rect{0, 0, 720, 480}
	for _, blocks := range [][]Rect{
		{p},
		{p, {740, 0, 900, 640}}, // 오른쪽 구역 -> 아래
		{p, {740, 0, 900, 640}, {-3000, 490, 9000, 900}, {-3000, -900, 2990, 1300}, {-10, -900, 800, 890}}, // 네 쪽 다 막힘
	} {
		c := PlaceClear(size, &p, blocks)
		if overlapsAny(Rect{c.X, c.Y, size.W, size.H}, blocks) {
			t.Errorf("겹침: %+v %+v", c, blocks)
		}
	}
	if c := PlaceClear(size, &p, []Rect{p}); c != (Point{752, 0}) {
		t.Errorf("빈 탁자면 오른쪽: %+v", c)
	}
}

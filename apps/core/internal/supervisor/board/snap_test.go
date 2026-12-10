package board

import "testing"

func TestSlotRect(t *testing.T) {
	zone, half := Rect{100, 200, 800, 600}, Split{0.5, 0.5, 0.5}
	cases := []struct {
		slot string
		sp   Split
		want Rect
	}{
		{"full", half, Rect{108, 208, 784, 584}},
		{"l", half, Rect{108, 208, 388, 584}},
		{"r", half, Rect{504, 208, 388, 584}},
		{"tl", half, Rect{108, 208, 388, 288}},
		{"bl", half, Rect{108, 504, 388, 288}},
		{"tr", half, Rect{504, 208, 388, 288}},
		{"br", half, Rect{504, 504, 388, 288}},
		{"tl", Split{0.25, 0.75, 0.5}, Rect{108, 208, 188, 438}}, // 왼쪽 열은 YL
		{"br", Split{0.25, 0.75, 0.5}, Rect{304, 504, 588, 288}}, // 오른쪽 열은 YR
	}
	for _, c := range cases {
		if got := SlotRect(zone, c.sp, c.slot); got != c.want {
			t.Errorf("SlotRect(%s, %v) = %v, want %v", c.slot, c.sp, got, c.want)
		}
	}
	// 구역을 옮기면 칸도 같은 양만큼만 옮겨진다(F5-Q3: 카드를 같이 옮긴 결과와 같아야 함)
	moved := Rect{zone.X + 37, zone.Y - 91, zone.W, zone.H}
	sp := Split{0.3333, 0.61, 0.47}
	for name := range slots {
		a, b := SlotRect(zone, sp, name), SlotRect(moved, sp, name)
		if b != (Rect{a.X + 37, a.Y - 91, a.W, a.H}) {
			t.Errorf("옮긴 구역의 칸 %s = %v, 원래 %v", name, b, a)
		}
	}
	if ValidSlot("x") || !ValidSlot("tl") {
		t.Error("ValidSlot")
	}
}

func TestSplitClamp(t *testing.T) {
	zone, half := Rect{0, 0, 800, 600}, Split{0.5, 0.5, 0.5}
	term, small := Size{320, 200}, Size{160, 120}

	// 범위 안이면 그대로
	if got, ok := half.Clamp(zone, []Snapped{{"l", term}, {"r", term}}); !ok || got != half {
		t.Errorf("범위 안: %v %v", got, ok)
	}
	// 왼쪽이 좁으면 경계선을 왼쪽 카드 최소 + 간격(12)까지 민다
	got, ok := Split{0.2, 0.5, 0.5}.Clamp(zone, []Snapped{{"l", term}})
	if !ok || cut(zone.W, got.X) != 332 || SlotRect(zone, got, "l").W != 320 {
		t.Errorf("왼쪽 최소: %v %v", got, ok)
	}
	// 카드가 없어도 한쪽은 구역의 15% 이상
	got, ok = Split{0.01, 0.99, 0.5}.Clamp(zone, nil)
	if !ok || cut(zone.W, got.X) != 120+12 || cut(zone.H, got.YL) != 600-90-12 {
		t.Errorf("15%%: %v %v", got, ok)
	}
	// 가로 경계선은 열마다 따로: 왼쪽 위 카드만 있으면 YR은 그대로
	got, ok = Split{0.5, 0.2, 0.2}.Clamp(zone, []Snapped{{"tl", term}})
	if !ok || SlotRect(zone, got, "tl").H != 200 || got.YR != 0.2 {
		t.Errorf("열마다: %v %v", got, ok)
	}
	// 양쪽 최소를 다 못 채우면 실패
	if _, ok := half.Clamp(Rect{0, 0, 600, 600}, []Snapped{{"l", term}, {"r", term}}); ok {
		t.Error("600 폭에 320 둘은 안 들어가야 한다")
	}
	// 꽉·열 전체의 높이는 경계선으로 못 맞춤
	if _, ok := half.Clamp(Rect{0, 0, 800, 200}, []Snapped{{"l", term}}); ok {
		t.Error("높이 200 구역에 높이 200 카드(간격 16)는 안 들어가야 한다")
	}
	if !SlotsFit(zone, half, []Snapped{{"tl", small}, {"br", term}}) || SlotsFit(Rect{0, 0, 600, 600}, half, []Snapped{{"l", term}}) {
		t.Error("SlotsFit")
	}
	if (Split{0, 0.5, 0.5}).Valid() || (Split{0.5, 1, 0.5}).Valid() || !half.Valid() {
		t.Error("Valid")
	}
}

func TestPushIn(t *testing.T) {
	old := Rect{0, 0, 800, 600}
	cases := []struct {
		card, zone, want Rect
		ok               bool
	}{
		{Rect{600, 100, 150, 100}, Rect{0, 0, 500, 600}, Rect{342, 100, 150, 100}, true},     // 오른쪽을 줄임 -> 안으로 밀림
		{Rect{100, 100, 150, 100}, Rect{0, 0, 500, 600}, Rect{100, 100, 150, 100}, true},     // 이미 안
		{Rect{0, 0, 150, 100}, Rect{0, 0, 500, 600}, Rect{8, 8, 150, 100}, true},             // 벽에 붙은 카드는 간격만큼 안으로
		{Rect{100, 100, 500, 100}, Rect{0, 0, 500, 600}, Rect{100, 100, 500, 100}, false},    // 줄인 폭에 안 들어감
		{Rect{100, 100, 484, 100}, Rect{0, 0, 500, 600}, Rect{8, 100, 484, 100}, true},       // 딱 맞음(간격 8씩)
		{Rect{-200, 100, 900, 100}, Rect{0, 0, 900, 500}, Rect{-200, 100, 900, 100}, true},   // 폭은 키웠고 원래도 구역보다 큼 -> 그 축은 그대로
		{Rect{100, 100, 150, 590}, Rect{0, 0, 800, 500}, Rect{100, 100, 150, 590}, false},    // 줄인 높이에 안 들어감
		{Rect{100, 100, 150, 100}, Rect{300, 200, 500, 400}, Rect{308, 208, 150, 100}, true}, // 왼쪽 위를 줄임
	}
	for _, c := range cases {
		got, ok := PushIn(c.card, old, c.zone)
		if got != c.want || ok != c.ok {
			t.Errorf("PushIn(%v -> %v) = %v %v, want %v %v", c.card, c.zone, got, ok, c.want, c.ok)
		}
	}
}

func TestZonesClash(t *testing.T) {
	a := Rect{0, 0, 400, 400}
	cases := []struct {
		b    Rect
		want bool
	}{
		{Rect{400, 0, 400, 400}, false},  // 옆에 붙음
		{Rect{0, 400, 400, 400}, true},   // 바로 아래: b의 라벨 띠가 a를 덮음
		{Rect{0, 440, 400, 400}, false},  // 라벨 높이만큼 띄움
		{Rect{0, -400, 400, 400}, true},  // 바로 위: a의 라벨 띠가 b를 덮음
		{Rect{0, -440, 400, 400}, false}, // 라벨 높이만큼 띄움
		{Rect{100, 100, 400, 400}, true}, // 겹침
		{Rect{400, 380, 400, 400}, false},
	}
	for _, c := range cases {
		if got := ZonesClash(a, c.b); got != c.want {
			t.Errorf("ZonesClash(%v) = %v, want %v", c.b, got, c.want)
		}
		if got := ZonesClash(c.b, a); got != c.want {
			t.Errorf("ZonesClash 뒤집음(%v) = %v, want %v", c.b, got, c.want)
		}
	}
}

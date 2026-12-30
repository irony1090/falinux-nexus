package board

import (
	"encoding/json"
	"math"
	"reflect"
	"testing"
)

func ptr[T any](v T) *T { return &v }

func TestCheck(t *testing.T) {
	dev := Refs{NodeID: ptr(int64(1)), Instance: ptr("m#s"), Path: ptr("")}
	cases := []struct {
		name string
		kind string
		refs Refs
		ok   bool
	}{
		{"루트 목록 폴더", KindFolder, Refs{}, true},
		{"폴더", KindFolder, Refs{NodeID: ptr(int64(3))}, true},
		{"폴더에 경로", KindFolder, Refs{Path: ptr("/a")}, false},
		{"장비 최상위", KindDevice, dev, true},
		{"장비 instance 없음", KindDevice, Refs{NodeID: ptr(int64(1)), Path: ptr("")}, false},
		{"장비 instance 모양", KindDevice, Refs{NodeID: ptr(int64(1)), Instance: ptr("m"), Path: ptr("")}, false},
		{"폴더 없는 장비", KindDevice, Refs{Instance: ptr("m#s"), Path: ptr("")}, true},
		{"폴더 없는 장비 instance 모양", KindDevice, Refs{Instance: ptr("m"), Path: ptr("")}, false},
		{"폴더 없는 장비 path 없음", KindDevice, Refs{Instance: ptr("m#s")}, false},
		{"장비 nodeId 0", KindDevice, Refs{NodeID: ptr(int64(0)), Instance: ptr("m#s"), Path: ptr("")}, false},
		{"장비 nodeId 음수", KindDevice, Refs{NodeID: ptr(int64(-1)), Instance: ptr("m#s"), Path: ptr("")}, false},
		{"장비에 processUid", KindDevice, Refs{Instance: ptr("m#s"), Path: ptr(""), ProcessUID: ptr("u1")}, false},
		{"폴더 없는 이미지", KindImage, Refs{Instance: ptr("m#s"), Path: ptr("/a.png")}, true},
		{"폴더 없는 이미지 경로 빔", KindImage, Refs{Instance: ptr("m#s"), Path: ptr("")}, false},
		{"폴더 없는 영상", KindVideo, Refs{Instance: ptr("m#s"), Path: ptr("/a.mp4")}, true},
		{"영상 nodeId 0", KindVideo, Refs{NodeID: ptr(int64(0)), Instance: ptr("m#s"), Path: ptr("/a.mp4")}, false},
		{"이미지 경로 빔", KindImage, dev, false},
		{"영상", KindVideo, Refs{NodeID: ptr(int64(1)), Instance: ptr("m#s"), Path: ptr("/a.mp4")}, true},
		{"터미널", KindTerminal, Refs{ProcessUID: ptr("u1")}, true},
		{"터미널에 노드", KindTerminal, Refs{ProcessUID: ptr("u1"), NodeID: ptr(int64(1))}, false},
		{"모아 보기", KindRoot, Refs{}, true},
		{"모아 보기에 노드", KindRoot, Refs{NodeID: ptr(int64(1))}, false},
		{"장비 상세", KindDevInfo, Refs{Instance: ptr("m")}, true},
		{"장비 상세 instance 없음", KindDevInfo, Refs{}, false},
		{"장비 상세 instance 빔", KindDevInfo, Refs{Instance: ptr("")}, false},
		{"장비 상세에 서브키", KindDevInfo, Refs{Instance: ptr("m#s")}, false},
		{"장비 상세에 노드", KindDevInfo, Refs{Instance: ptr("m"), NodeID: ptr(int64(1))}, false},
		{"장비 상세에 경로", KindDevInfo, Refs{Instance: ptr("m"), Path: ptr("")}, false},
		{"장비 등록", KindDevNew, Refs{}, true},
		{"장비 등록에 instance", KindDevNew, Refs{Instance: ptr("m")}, false},
		{"모르는 종류", "viewer", Refs{}, false},
	}
	for _, c := range cases {
		if err := Check(c.kind, c.refs); (err == nil) != c.ok {
			t.Errorf("%s: err = %v, 기대 ok = %v", c.name, err, c.ok)
		}
	}
}

func TestFit(t *testing.T) {
	k := Kinds[KindFolder]
	if got := k.Fit(10, 9999); got != (Size{240, MaxSize}) {
		t.Errorf("Fit = %+v", got)
	}
	if !ValidPos(-MaxCoord, MaxCoord) || ValidPos(MaxCoord+1, 0) {
		t.Error("ValidPos 경계가 틀림")
	}
}

func TestPlaceAroundParent(t *testing.T) {
	size := Size{400, 300}
	parent := Rect{0, 0, 400, 300}
	right := Rect{432, 0, 400, 300}
	below := Rect{0, 332, 400, 300}
	left := Rect{-432, 0, 400, 300}
	cases := []struct {
		name   string
		others []Rect
		want   Point
	}{
		{"빈 탁자 = 오른쪽", []Rect{parent}, Point{432, 0}},
		{"오른쪽이 차면 아래", []Rect{parent, right}, Point{0, 332}},
		{"아래도 차면 왼쪽", []Rect{parent, right, below}, Point{-432, 0}},
		{"왼쪽도 차면 위", []Rect{parent, right, below, left}, Point{0, -332}},
		// 오른쪽 후보를 1px만 건드려도 다음 후보로
		{"조금 겹쳐도 넘어감", []Rect{parent, {831, 299, 50, 50}}, Point{0, 332}},
	}
	for _, c := range cases {
		if got := Place(size, &parent, nil, nil, c.others); got != c.want {
			t.Errorf("%s: %+v, 기대 %+v", c.name, got, c.want)
		}
	}
}

// 네 곳이 다 차면 오른쪽 후보에서, 가려지는 카드의 사선으로 계단처럼
func TestPlaceStepOff(t *testing.T) {
	size := Size{400, 300}
	parent := Rect{0, 0, 400, 300}
	full := []Rect{parent, {432, 0, 400, 300}, {0, 332, 400, 300}, {-432, 0, 400, 300}, {0, -332, 400, 300}}
	if got := Place(size, &parent, nil, nil, full); got != (Point{464, 32}) {
		t.Errorf("한 장 가림: %+v", got)
	}
	stair := append(append([]Rect{}, full...), Rect{464, 32, 400, 300})
	if got := Place(size, &parent, nil, nil, stair); got != (Point{496, 64}) {
		t.Errorf("계단: %+v", got)
	}
}

// 큰 카드는 비켜 놓아도 앞 계단 카드를 70% 넘게 덮는다 -> 거슬러 올라가지 않고 계단 끝에 놓여야 한다(12-01 실제 호출에서 같은 자리가 나옴)
func TestPlaceStairBigCards(t *testing.T) {
	size := Size{480, 420}
	parent := Rect{0, 0, 420, 480}
	others := []Rect{parent, {452, 0, 480, 420}, {0, 512, 480, 420}, {-512, 0, 480, 420}, {0, -452, 480, 420}}
	want := []Point{{484, 32}, {516, 64}, {548, 96}}
	for i, w := range want {
		got := Place(size, &parent, nil, nil, others)
		if got != w {
			t.Fatalf("%d번째: %+v, 기대 %+v", i+1, got, w)
		}
		others = append(others, Rect{got.X, got.Y, size.W, size.H})
	}
}

// 일부만 겹치면(70% 미만) 그대로 둔다
func TestPlaceAtPartial(t *testing.T) {
	size := Size{400, 300}
	others := []Rect{{200, 150, 400, 300}}
	if got := Place(size, nil, &Point{0, 0}, nil, others); got != (Point{0, 0}) {
		t.Errorf("일부 겹침: %+v", got)
	}
	// 작은 새 카드는 큰 카드를 가리지 않는다
	if got := Place(Size{100, 100}, nil, &Point{10, 10}, nil, []Rect{{0, 0, 400, 300}}); got != (Point{10, 10}) {
		t.Errorf("작은 카드: %+v", got)
	}
	// at이 부모 주변 규칙보다 먼저
	parent := Rect{0, 0, 400, 300}
	if got := Place(size, &parent, &Point{1000, 1000}, nil, []Rect{parent}); got != (Point{1000, 1000}) {
		t.Errorf("at 우선: %+v", got)
	}
	// 같은 자리 카드가 maxShift보다 많아도 끝난다
	var pile []Rect
	for i := range 40 {
		pile = append(pile, Rect{i * Gap, i * Gap, 400, 300})
	}
	Place(size, nil, &Point{0, 0}, nil, pile)
}

func TestHistory(t *testing.T) {
	var h History
	h = h.Push("").Push("1").Push("2") // 지금 = 3
	if !reflect.DeepEqual(h.Back, []string{"", "1", "2"}) || h.Fwd != nil {
		t.Fatalf("Push: %+v", h)
	}
	h, to, ok := h.StepBack("3")
	if !ok || to != "2" || !reflect.DeepEqual(h.Fwd, []string{"3"}) {
		t.Fatalf("StepBack: %+v %q", h, to)
	}
	h, to, ok = h.StepBack("2")
	if !ok || to != "1" || !reflect.DeepEqual(h.Fwd, []string{"3", "2"}) {
		t.Fatalf("StepBack 2: %+v %q", h, to)
	}
	h, to, ok = h.StepFwd("1")
	if !ok || to != "2" || !reflect.DeepEqual(h.Back, []string{"", "1"}) || !reflect.DeepEqual(h.Fwd, []string{"3"}) {
		t.Fatalf("StepFwd: %+v %q", h, to)
	}
	// 새 곳으로 가면 앞으로 기록이 비워진다
	if h = h.Push("2"); h.Fwd != nil {
		t.Fatalf("Push 뒤 Fwd: %+v", h)
	}
	if _, _, ok := (History{}).StepBack("x"); ok {
		t.Error("빈 기록에서 뒤로")
	}
	if _, _, ok := (History{}).StepFwd("x"); ok {
		t.Error("빈 기록에서 앞으로")
	}
}

func TestHistoryMax(t *testing.T) {
	var h History
	for i := range HistMax + 5 {
		h = h.Push(string(rune('a' + i)))
	}
	if len(h.Back) != HistMax || h.Back[0] != "f" {
		t.Fatalf("Push 상한: %d %q", len(h.Back), h.Back[0])
	}
	// 뒤로·앞으로를 오가도 합이 HistMax를 넘지 않는다
	h, _, _ = h.StepBack("z")
	if len(h.Back)+len(h.Fwd) > HistMax {
		t.Fatalf("합 상한: %d", len(h.Back)+len(h.Fwd))
	}
}

// 빈 기록도 back·fwd 키가 []로 나와야 한다(S1-4 문제-1(기록 키 빠짐))
func TestHistoryJSON(t *testing.T) {
	cases := map[string]History{
		`{"back":[],"fwd":[]}`:       {},
		`{"back":["","7"],"fwd":[]}`: History{}.Push("").Push("7"),
		`{"back":[],"fwd":["a"]}`:    {Fwd: []string{"a"}},
	}
	for want, h := range cases {
		got, err := json.Marshal(h)
		if err != nil || string(got) != want {
			t.Errorf("Marshal(%+v) = %s, %v / want %s", h, got, err, want)
		}
	}
	if got := string(Kinds[KindFolder].InitState()); got != `{"back":[],"fwd":[]}` {
		t.Errorf("folder InitState = %s", got)
	}
	if got := string(Kinds[KindImage].InitState()); got != `{}` {
		t.Errorf("image InitState = %s", got)
	}
	var h History
	if err := json.Unmarshal([]byte(`{}`), &h); err != nil || len(h.Back)+len(h.Fwd) != 0 {
		t.Errorf("Unmarshal({}) = %+v, %v", h, err)
	}
}

func TestHide(t *testing.T) {
	cases := []struct {
		audience, hidden []int64
		all              bool
		watchers         int // me = 1
	}{
		{[]int64{1}, nil, false, 0},
		{[]int64{1}, []int64{1}, true, 0},
		{[]int64{1, 2, 3}, []int64{1}, false, 2},
		{[]int64{1, 2, 3}, []int64{1, 3}, false, 1},
		{[]int64{1, 2, 3}, []int64{3, 2, 1}, true, 0},
		{[]int64{1, 2}, []int64{2, 9}, false, 0}, // 9 = 볼 수 없는 사람이 치운 기록은 안 셈
		{nil, nil, true, 0},
	}
	for _, c := range cases {
		if got := AllHidden(c.audience, c.hidden); got != c.all {
			t.Errorf("AllHidden(%v, %v) = %v", c.audience, c.hidden, got)
		}
		if got := Watchers(c.audience, c.hidden, 1); got != c.watchers {
			t.Errorf("Watchers(%v, %v) = %d, want %d", c.audience, c.hidden, got, c.watchers)
		}
	}
}

func TestKindsWhere(t *testing.T) {
	got := KindsWhere(func(k Kind) bool { return k.ShowsFile })
	if len(got) != 2 || !((got[0] == KindImage && got[1] == KindVideo) || (got[0] == KindVideo && got[1] == KindImage)) {
		t.Errorf("ShowsFile kinds = %v", got)
	}
}

// 장비 카드 두 종류는 방문자에게 안 가고 다른 카드를 열지 않는다(프론트 계약)
func TestDevCardKinds(t *testing.T) {
	for _, name := range []string{KindDevInfo, KindDevNew} {
		k := Kinds[name]
		if !k.OwnerOnly || k.CanParent || k.HasHistory || k.ServerOnly || k.Default != (Size{480, 432}) || k.Min != (Size{368, 288}) {
			t.Errorf("%s: %+v", name, k)
		}
	}
}

// 폴더 없는 길은 장비를 가리키는 종류(장비·이미지·영상)에 node_id가 없을 때만
func TestFolderless(t *testing.T) {
	for name, k := range Kinds {
		want := name == KindDevice || name == KindImage || name == KindVideo
		if got := k.Folderless(false); got != want {
			t.Errorf("%s: Folderless(node 없음) = %v, 기대 %v", name, got, want)
		}
		if k.Folderless(true) {
			t.Errorf("%s: node가 있는데 Folderless", name)
		}
	}
}

// 작업D: 화면 가운데(view) 방향으로 — 부모 안·없음 = 오른쪽, 상하좌우는 그대로, 대각선은 선 위
func TestPlaceTowardView(t *testing.T) {
	size := Size{400, 300}
	parent := Rect{0, 0, 400, 300}
	cases := []struct {
		name string
		view *Point
		want Point
	}{
		{"view 없음 = 오른쪽", nil, Point{432, 0}},
		{"부모 안 = 오른쪽", &Point{200, 150}, Point{432, 0}},
		{"정왼쪽", &Point{-1000, 150}, Point{-432, 0}},
		{"정위", &Point{200, -900}, Point{0, -332}},
		{"정아래", &Point{200, 1200}, Point{0, 332}},
		// 중심 (200,150) -> (-900,-300): 왼쪽 변으로 나감 t = 432/(1100/L) -> 세로 = 150 - 432*450/1100 = -26.7 -> 왼쪽 위 = (-432, -177)
		{"왼쪽 위 비스듬히 = 선 위", &Point{-900, -300}, Point{-432, -177}},
	}
	for _, c := range cases {
		if got := Place(size, &parent, nil, c.view, []Rect{parent}); got != c.want {
			t.Errorf("%s: %+v, 기대 %+v", c.name, got, c.want)
		}
	}
	// 막히면 같은 방향으로 더 멀리: 결과는 아무것과도 안 겹치고, 중심이 선 위(1px 안)이며 처음 자리보다 멀다
	view, blocker := Point{-1000, 400}, Rect{-432, 0, 400, 300}
	got := Place(size, &parent, nil, &view, []Rect{parent, blocker})
	r := Rect{got.X, got.Y, size.W, size.H}
	if r.overlaps(parent) || r.overlaps(blocker) {
		t.Errorf("막힘: 겹침 %+v", got)
	}
	gx, gy := float64(got.X+200)-200, float64(got.Y+150)-150
	if cross := gx*(400-150) - gy*(-1000-200); math.Abs(cross)/math.Hypot(1200, 250) > 1 || gx >= -432 {
		t.Errorf("막힘: 선 밖이거나 안 멀어짐 %+v", got)
	}
	// at이 있으면 view는 안 봄
	if got := Place(size, &parent, &Point{5000, 5000}, &Point{-1000, 0}, []Rect{parent}); got != (Point{5000, 5000}) {
		t.Errorf("at 우선: %+v", got)
	}
}

func TestPlaceSide(t *testing.T) {
	p, size := Rect{0, 0, 100, 100}, Size{50, 40}
	wall := []Rect{p, {120, -10, 80, 200}, {240, 0, 60, 60}, {0, 130, 100, 50}}
	for _, c := range []struct {
		side Side
		want Point
	}{
		{SideRight, Point{332, 0}}, // 막는 카드 둘을 지나감
		{SideBelow, Point{0, 212}}, // 하나를 지나감
		{SideLeft, Point{-82, 0}},  // 빈자리
		{SideAbove, Point{0, -72}},
	} {
		got, ok := PlaceSide(size, p, c.side, wall)
		if !ok || got != c.want {
			t.Errorf("%s: %v %v, 기대 %v", c.side, got, ok, c.want)
		}
	}
	if _, ok := PlaceSide(size, p, "up", nil); ok {
		t.Error("모르는 쪽이 통과")
	}
}

func TestPlaceIn(t *testing.T) {
	area := Rect{0, 0, 1000, 600}
	if p, ok := PlaceIn(Size{200, 100}, area, nil); !ok || p != (Point{400, 250}) {
		t.Errorf("빈 화면은 가운데: %v %v", p, ok)
	}
	blocks := []Rect{{300, 100, 400, 400}, {5000, 0, 10, 10}}
	p, ok := PlaceIn(Size{250, 500}, area, blocks)
	if got := (Rect{p.X, p.Y, 250, 500}); !ok || overlapsAny(got, blocks) || got.X < 0 || got.X+got.W > 1000 || got.Y < 0 || got.Y+got.H > 600 {
		t.Errorf("막힌 가운데 옆: %v %v", p, ok)
	}
	if p, _ := PlaceIn(Size{200, 100}, area, []Rect{{400, 250, 200, 100}}); p != (Point{400, 382}) {
		t.Errorf("옆 카드와 간격을 둠: %v", p)
	}
	if p, ok := PlaceIn(Size{300, 600}, area, blocks); !ok || p != (Point{0, 0}) {
		t.Errorf("띄울 틈이 없으면 붙임: %v %v", p, ok)
	}
	if _, ok := PlaceIn(Size{350, 500}, area, blocks); ok {
		t.Error("안 들어가는 크기가 통과")
	}
	if _, ok := PlaceIn(Size{1001, 10}, area, nil); ok {
		t.Error("화면보다 큰 카드가 통과")
	}
}

package board

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

// testdata/fling.json = 프론트 zone/fling.test.ts와 같이 읽는 시험 값(규칙이 한쪽만 바뀌면 둘 중 하나가 깨짐)
func TestFling(t *testing.T) {
	raw, err := os.ReadFile("testdata/fling.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Name   string
		Dir    string
		Others []Placed
		Side   string
		Tilt   int
		From   string
		Want   FlingPlan
	}
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	if len(cases) == 0 {
		t.Fatal("시험 값이 없음")
	}
	for _, c := range cases {
		got := Fling(c.Dir, c.Others, c.Side, c.Tilt, c.From)
		if got.Moves == nil {
			got.Moves = []Placed{}
		}
		if got.Free == nil {
			got.Free = []int64{}
		}
		if !reflect.DeepEqual(got, c.Want) {
			t.Errorf("%s: got %+v, want %+v", c.Name, got, c.Want)
		}
		// 결과의 칸은 모두 결과 방향에 있는 칸이어야 한다(구역의 맞춘 카드는 늘 그 방향의 칸)
		if !SlotIn(got.Dir, got.Slot) {
			t.Errorf("%s: 던진 카드 칸 %s가 %s에 없음", c.Name, got.Slot, got.Dir)
		}
		for _, m := range got.Moves {
			if !SlotIn(got.Dir, m.Slot) {
				t.Errorf("%s: 옮긴 칸 %s가 %s에 없음", c.Name, m.Slot, got.Dir)
			}
		}
	}
}

func TestSlotDir(t *testing.T) {
	for slot, dir := range map[string]string{"l": DirCol, "r": DirCol, "t": DirRow, "b": DirRow, "full": "", "tl": "", "br": ""} {
		if SlotDir(slot) != dir {
			t.Errorf("SlotDir(%s) = %q", slot, SlotDir(slot))
		}
	}
	if SlotIn(DirCol, "t") || SlotIn(DirRow, "l") || !SlotIn(DirRow, "tl") || !SlotIn(DirCol, "full") || !ValidSlot("b") || ValidSlot("x") {
		t.Error("SlotIn")
	}
	if !ValidSide("t") || ValidSide("full") || ValidSide("tl") {
		t.Error("ValidSide")
	}
}

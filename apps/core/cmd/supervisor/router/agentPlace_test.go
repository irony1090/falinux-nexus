package router

import (
	"errors"
	"testing"

	"nexus/internal/protocol"
	"nexus/internal/supervisor/board"
	supervisordb "nexus/internal/supervisor/db/gen"

	"github.com/jackc/pgx/v5/pgtype"
)

func TestSpotRect(t *testing.T) {
	num := func(v int) *int { return &v }
	id := func(v int64) *int64 { return &v }
	mk := func(id int64, x, y, w, h int32) supervisordb.Card {
		return supervisordb.Card{ID: id, Kind: board.KindTerminal, X: x, Y: y, W: w, H: h}
	}
	me, card, other := mk(1, 0, 0, 720, 450), mk(2, 5000, 5000, 720, 450), mk(3, 752, 0, 720, 450)
	snapped := card
	snapped.H = 1384
	snapped.SnapSlot = pgtype.Text{String: "l", Valid: true}
	snapped.PreW, snapped.PreH = pgtype.Int4{Int32: 400, Valid: true}, pgtype.Int4{Int32: 300, Valid: true}
	view := &tabCamera{TabCameraEvent: protocol.TabCameraEvent{X: -100, Y: 1000, W: 2000, H: 1000, Zoom: 1}}
	for _, c := range []struct {
		name string
		s    agentSpot
		card supervisordb.Card
		want board.Rect
		err  error
	}{
		{"side만 = 부른 터미널 옆, 막힌 카드를 지나감", agentSpot{Side: "right"}, card, board.Rect{X: 1504, Y: 0, W: 720, H: 450}, nil},
		{"beside 기본 = 오른쪽", agentSpot{Beside: id(3)}, card, board.Rect{X: 1504, Y: 0, W: 720, H: 450}, nil},
		{"아래 + 크기", agentSpot{Beside: id(1), Side: "below", Width: num(500), Height: num(300)}, card, board.Rect{X: 0, Y: 482, W: 500, H: 300}, nil},
		{"화면 안 = 가운데", agentSpot{InView: true}, card, board.Rect{X: 540, Y: 1275, W: 720, H: 450}, nil},
		{"좌표 + 최소 크기로 맞춤", agentSpot{X: num(10), Y: num(20), Width: num(1), Height: num(1)}, card, board.Rect{X: 10, Y: 20, W: 320, H: 200}, nil},
		{"크기만 = 자리 그대로", agentSpot{Height: num(900)}, card, board.Rect{X: 5000, Y: 5000, W: 720, H: 900}, nil},
		{"맞춘 카드는 맞추기 전 크기로", agentSpot{X: num(0), Y: num(900)}, snapped, board.Rect{X: 0, Y: 900, W: 400, H: 300}, nil},
		{"맞춘 카드에 너비만 = 높이 그대로", agentSpot{Width: num(700)}, snapped, board.Rect{X: 5000, Y: 5000, W: 700, H: 1384}, nil},
		{"자기 옆", agentSpot{Beside: id(2)}, card, board.Rect{}, errAgentSpotSelf},
		{"없는 카드", agentSpot{Beside: id(9)}, card, board.Rect{}, errAgentSpotCard},
	} {
		got, err := spotRect(c.s, c.card, 1, []supervisordb.Card{me, c.card, other}, nil, view)
		if got != c.want || !errors.Is(err, c.err) {
			t.Errorf("%s: %v %v, 기대 %v %v", c.name, got, err, c.want, c.err)
		}
	}
}

func TestSpotCheck(t *testing.T) {
	one, zero := 1, 0
	id := int64(1)
	for _, c := range []struct {
		s    agentSpot
		want error
	}{
		{agentSpot{Side: "right"}, nil},
		{agentSpot{InView: true, Width: &one}, nil},
		{agentSpot{InView: true, Beside: &id}, errAgentSpotMany},
		{agentSpot{X: &one}, errAgentSpotXY},
		{agentSpot{X: &one, Y: &one, InView: true}, errAgentSpotMany},
		{agentSpot{Side: "up"}, errAgentSpotSide},
		{agentSpot{Width: &zero}, errAgentSpotSize},
	} {
		if err := c.s.check(); !errors.Is(err, c.want) {
			t.Errorf("%+v: %v, 기대 %v", c.s, err, c.want)
		}
	}
}

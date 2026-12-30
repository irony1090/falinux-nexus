package router

import (
	"context"
	"errors"
	"fmt"
	"math"
	"path"
	"slices"
	"strings"
	"time"

	"nexus/internal/protocol"
	"nexus/internal/supervisor/board"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/transport"

	"github.com/jackc/pgx/v5"
)

// 에이전트가 탁자 배치를 보고 터미널 카드의 자리·크기를 바꾼다 — REF-agent-mcp.md "자리 도구"

const agentViewPad = 16 // 화면 안에 놓을 때 가장자리에서 띄우는 양(화면 px)

const (
	errAgentSpotNone = agentDenied("바꿀 것을 주세요: beside, in_view, x·y, width·height")
	errAgentSpotMany = agentDenied("자리는 beside(side), in_view, x·y 중 하나로만 주세요")
	errAgentSpotXY   = agentDenied("x와 y를 같이 주세요")
	errAgentSpotSide = agentDenied("side는 right, below, left, above 중 하나입니다")
	errAgentSpotSize = agentDenied("width·height는 0보다 커야 합니다")
	errAgentSpotCard = agentDenied("beside로 준 카드가 이 탁자에 없습니다. view_desk로 번호를 확인하세요")
	errAgentSpotSelf = agentDenied("옮길 카드 자신을 beside로 줄 수 없습니다")
	errAgentSpotFar  = agentDenied("자리가 탁자 범위를 벗어났습니다")
	errAgentSpotZone = agentDenied("카드가 구역 안팎으로 옮겨지는 자리라 바꾸지 않았습니다(그 구역 사람에게 터미널이 보이거나 안 보이게 됩니다). 필요하면 사용자에게 직접 옮겨 달라고 말하세요")
	errAgentNoView   = agentDenied("지금 이 탁자를 보고 있는 사용자의 화면이 없습니다. beside나 x·y를 쓰세요")
)

// ===== 보는 화면 =====

type tabCamera struct {
	protocol.TabCameraEvent
	touched time.Time // 그 화면을 마지막으로 만진 때(없으면 zero)
}

func (r *supervisorRouter) onTabCamera(conn *transport.Conn) {
	conn.On(protocol.MsgTabCamera, func(ev protocol.Frame) {
		var body protocol.TabCameraEvent
		if ev.Bind(&body) != nil || !cameraOK(body) {
			return
		}
		cam := tabCamera{TabCameraEvent: body}
		if body.Idle >= 0 {
			cam.touched = time.Now().Add(-time.Duration(min(body.Idle, int64(24*time.Hour/time.Millisecond))) * time.Millisecond)
		}
		r.tabs.setCamera(conn, cam)
	})
}

func cameraOK(e protocol.TabCameraEvent) bool {
	const far = 4 * board.MaxCoord
	in := func(v, lo int) bool { return v >= lo && v <= far }
	return e.Hash != "" && in(e.X, -far) && in(e.Y, -far) && in(e.W, 1) && in(e.H, 1) && in(e.VW, 1) && in(e.VH, 1) && e.Zoom > 0 && !math.IsInf(e.Zoom, 0)
}

// screensOn: 그 계정이 그 탁자를 보고 있는 화면, 마지막으로 만진 것부터
func (r *supervisorRouter) screensOn(userID int64, hash string) []browserTab {
	tabs := slices.DeleteFunc(r.tabs.tabsOfUser(userID), func(t browserTab) bool { return t.viewing != hash || t.camera.Hash != hash })
	slices.SortStableFunc(tabs, func(a, b browserTab) int { return b.camera.touched.Compare(a.camera.touched) })
	return tabs
}

func screenKind(userAgent string) string {
	for _, m := range []string{"Mobile", "Android", "iPhone", "iPad"} {
		if strings.Contains(userAgent, m) {
			return "폰·태블릿"
		}
	}
	return "PC"
}

// ===== 배치 보기 =====

func rectText(r board.Rect) string { return fmt.Sprintf("%d, %d %dx%d", r.X, r.Y, r.W, r.H) }

var cardKindText = map[string]string{
	board.KindRoot: "모아 보기", board.KindFolder: "폴더", board.KindDevice: "장비", board.KindImage: "이미지", board.KindVideo: "영상",
	board.KindTerminal: "터미널", board.KindDevInfo: "장비 상세", board.KindDevNew: "장비 등록",
}

func (r *supervisorRouter) agentDesk(ctx context.Context, q *supervisordb.Queries, me supervisordb.GetAgentTermRow, _ agentNoIn) (string, error) {
	cards, err := q.ListCards(ctx, me.Card.BoardID)
	if err != nil {
		return "", err
	}
	zones, err := q.ListZones(ctx, me.Card.BoardID)
	if err != nil {
		return "", err
	}
	terms, err := q.ListAgentTerms(ctx, supervisordb.ListAgentTermsParams{BoardID: me.Card.BoardID, OwnerUserID: me.Process.OwnerUserID})
	if err != nil {
		return "", err
	}
	titles := map[int64]string{} // 남의 터미널·끝난 터미널은 여기 없음 = 이름 없이 자리만
	for _, t := range terms {
		titles[t.Card.ID] = agentTitle(t.Process, t.Card, t.NodeName)
	}
	ids, nodeIDs := make([]int64, 0, len(cards)), []int64{}
	for _, c := range cards {
		ids = append(ids, c.ID)
		if c.Kind == board.KindFolder && c.NodeID.Valid {
			nodeIDs = append(nodeIDs, c.NodeID.Int64)
		}
	}
	nodes, err := q.ListNodeNames(ctx, nodeIDs)
	if err != nil {
		return "", err
	}
	folders := map[int64]string{}
	for _, n := range nodes {
		folders[n.ID] = n.Name
	}
	hides, err := q.ListCardHides(ctx, ids)
	if err != nil {
		return "", err
	}
	hidden := map[int64]bool{}
	for _, h := range hides {
		hidden[h.CardID] = hidden[h.CardID] || h.UserID == me.BoardOwner
	}

	var b strings.Builder
	b.WriteString("[사용자가 보는 화면] 마지막으로 만진 것부터\n")
	screens := r.screensOn(me.Process.OwnerUserID, me.BoardHash)
	for i, t := range screens {
		c, ago := t.camera, "만진 적 없음"
		if !c.touched.IsZero() {
			ago = fmt.Sprintf("%d초 전에 만짐", int(time.Since(c.touched)/time.Second))
		}
		fmt.Fprintf(&b, "%d | %s | 보이는 영역 %s | 배율 %.0f%% | 창 %dx%dpx | %s\n", i+1, screenKind(t.userAgent), rectText(cameraRect(c)), c.Zoom*100, c.VW, c.VH, ago)
	}
	if len(screens) == 0 {
		b.WriteString("없음\n")
	}
	b.WriteString("\n[구역] 번호 | 자리(x, y 너비x높이)\n")
	for _, z := range zones {
		fmt.Fprintf(&b, "%d | %s\n", z.ID, rectText(zoneRect(z)))
	}
	b.WriteString("\n[카드] 번호 | 종류 | 이름 | 자리(x, y 너비x높이) | 비고\n")
	for _, c := range cards {
		name, note := titles[c.ID], []string{}
		if c.Kind != board.KindTerminal {
			name = deskCardName(c, folders)
		}
		if c.ID == me.Card.ID {
			note = append(note, "이 터미널(나)")
		}
		if c.ZoneID.Valid {
			note = append(note, fmt.Sprintf("구역 %d", c.ZoneID.Int64))
		}
		if c.SnapSlot.Valid || c.AreaKey.Valid {
			note = append(note, "칸에 맞춤")
		}
		if hidden[c.ID] {
			note = append(note, "사용자가 치움")
		}
		fmt.Fprintf(&b, "%d | %s | %s | %s | %s\n", c.ID, cardKindText[c.Kind], strings.Join(strings.Fields(name), " "), rectText(cardRect(c)), strings.Join(note, ", "))
	}
	return b.String(), nil
}

func deskCardName(c supervisordb.Card, folders map[int64]string) string {
	switch {
	case c.Name.Valid:
		return c.Name.String
	case c.Kind == board.KindFolder && c.NodeID.Valid:
		return folders[c.NodeID.Int64]
	case c.Kind == board.KindFolder:
		return "내 루트 목록"
	case c.Kind == board.KindImage || c.Kind == board.KindVideo:
		return path.Base(strings.ReplaceAll(c.Path.String, `\`, "/"))
	}
	return strings.TrimSpace(c.Instance.String + " " + c.Path.String)
}

func cameraRect(c tabCamera) board.Rect { return board.Rect{X: c.X, Y: c.Y, W: c.W, H: c.H} }

// ===== 옮기기·크기 =====

// agentSpot: open_terminal·place_terminal이 같이 쓰는 자리·크기
type agentSpot struct {
	Beside *int64 `json:"beside,omitempty" jsonschema:"이 번호의 카드 옆 빈자리에 놓음(view_desk의 아무 카드나). side만 주면 이 터미널 옆"`
	Side   string `json:"side,omitempty" jsonschema:"beside의 어느 쪽: right(기본), below, left, above. 막혀 있으면 같은 방향으로 더 멀리"`
	InView bool   `json:"in_view,omitempty" jsonschema:"true면 사용자가 마지막으로 만진 화면에 보이는 빈자리에 놓음"`
	X      *int   `json:"x,omitempty" jsonschema:"카드 왼쪽 위 모서리(탁자 좌표). y와 같이. 다른 카드와 겹쳐도 그대로 놓음"`
	Y      *int   `json:"y,omitempty" jsonschema:"카드 왼쪽 위 모서리(탁자 좌표)"`
	Width  *int   `json:"width,omitempty" jsonschema:"너비(탁자 좌표, 320~4000). 비우면 그대로"`
	Height *int   `json:"height,omitempty" jsonschema:"높이(탁자 좌표, 200~4000). 비우면 그대로"`
}

type agentPlaceIn struct {
	Terminal int64 `json:"terminal" jsonschema:"list_terminals가 준 터미널 번호"`
	agentSpot
}

func (s agentSpot) near() bool { return s.Beside != nil || s.Side != "" }

func (s agentSpot) any() bool {
	return s.near() || s.InView || s.X != nil || s.Y != nil || s.Width != nil || s.Height != nil
}

func (s agentSpot) sizeOnly() bool {
	return (s.Width != nil || s.Height != nil) && !s.near() && !s.InView && s.X == nil && s.Y == nil
}

// newSize: 새 터미널 카드의 처음 크기 — 이 크기로 빈자리를 찾는다(기본 크기로 찾고 나중에 키우면 옆 카드와 겹침)
func (s agentSpot) newSize() *board.Size {
	kind := board.Kinds[board.KindTerminal]
	size := s.resize(kind.Default)
	size = kind.Fit(size.W, size.H)
	return &size
}

func (s agentSpot) resize(size board.Size) board.Size {
	if s.Width != nil {
		size.W = *s.Width
	}
	if s.Height != nil {
		size.H = *s.Height
	}
	return size
}

func (s agentSpot) check() error {
	ways := 0
	for _, on := range []bool{s.near(), s.InView, s.X != nil || s.Y != nil} {
		if on {
			ways++
		}
	}
	switch {
	case ways > 1:
		return errAgentSpotMany
	case (s.X == nil) != (s.Y == nil):
		return errAgentSpotXY
	case s.Side != "" && !slices.Contains([]board.Side{board.SideRight, board.SideBelow, board.SideLeft, board.SideAbove}, board.Side(s.Side)):
		return errAgentSpotSide
	case (s.Width != nil && *s.Width <= 0) || (s.Height != nil && *s.Height <= 0):
		return errAgentSpotSize
	}
	return nil
}

// agentPlaced: 놓인 결과
type agentPlaced struct {
	rect    board.Rect
	changed bool
	covers  []int64 // 겹친 카드
}

func (p agentPlaced) text(id int64) string {
	out := fmt.Sprintf("터미널 %d의 자리: %s.", id, rectText(p.rect))
	if !p.changed {
		out = fmt.Sprintf("터미널 %d은 이미 그 자리입니다: %s.", id, rectText(p.rect))
	}
	if len(p.covers) > 0 {
		out += fmt.Sprintf(" 겹친 카드: %s.", strings.Trim(fmt.Sprint(p.covers), "[]"))
	}
	return out
}

func (r *supervisorRouter) agentPlace(ctx context.Context, q *supervisordb.Queries, me supervisordb.GetAgentTermRow, in agentPlaceIn) (string, error) {
	if !in.agentSpot.any() {
		return "", errAgentSpotNone
	}
	if err := in.agentSpot.check(); err != nil {
		return "", err
	}
	t, err := agentPick(ctx, q, me, in.Terminal, agentWrite)
	if err != nil {
		return "", err
	}
	out, err := r.agentPut(ctx, me, t.Process.Uid, in.agentSpot)
	if err != nil {
		return "", err
	}
	if out.changed {
		r.publishCards(me.BoardHash, "", t.Card.ID)
		r.noteAgent(me, t, "place", rectText(out.rect))
	}
	return out.text(t.Card.ID), nil
}

// agentPut: 자기 트랜잭션으로 카드를 놓는다(신호는 부르는 쪽이). 구역은 바뀌지 않는다 — 바뀌면 그 구역 사람에게 보이거나 안 보이게 되므로
func (r *supervisorRouter) agentPut(ctx context.Context, me supervisordb.GetAgentTermRow, uid string, s agentSpot) (out agentPlaced, err error) {
	ctx, cancel := context.WithTimeout(ctx, procCardTimeout)
	defer cancel()
	err = inTx(ctx, func(q *supervisordb.Queries) error {
		// 순서 의존: 탁자 행 -> 카드 행(placeCard와 같음). 판정은 잠근 뒤의 값으로 다시 한다
		if _, err := q.LockBoard(ctx, me.Card.BoardID); errors.Is(err, pgx.ErrNoRows) {
			return errAgentGone
		} else if err != nil {
			return err
		}
		boardID := me.Card.BoardID
		me, err := r.agentCaller(ctx, q, me.Process.Uid)
		if err != nil {
			return err
		}
		t, err := agentTarget(ctx, q, me, uid, agentWrite)
		if err != nil {
			return err
		}
		if me.Card.BoardID != boardID { // 잠그기 전에 다른 탁자로 갔음
			return errAgentGone
		}
		card, err := q.LockCard(ctx, t.Card.ID)
		if err != nil {
			return err
		}
		cards, err := q.ListCards(ctx, boardID)
		if err != nil {
			return err
		}
		zones, err := q.ListZones(ctx, boardID)
		if err != nil {
			return err
		}
		var view *tabCamera
		if s.InView {
			screens := r.screensOn(me.Process.OwnerUserID, me.BoardHash)
			if len(screens) == 0 {
				return errAgentNoView
			}
			view = &screens[0].camera
		}
		rect, err := spotRect(s, card, me.Card.ID, cards, zones, view)
		if err != nil {
			return err
		}
		if !board.ValidPos(rect.X, rect.Y) {
			return errAgentSpotFar
		}
		if zoneOf(zones, rect) != card.ZoneID {
			return errAgentSpotZone
		}
		out = agentPlaced{rect: rect, changed: rect != cardRect(card)}
		for _, c := range cards {
			if c.ID != card.ID && rect.Overlaps(cardRect(c)) {
				out.covers = append(out.covers, c.ID)
			}
		}
		if !out.changed {
			return nil
		}
		if _, err = q.UpdateCardPlace(ctx, supervisordb.UpdateCardPlaceParams{ID: card.ID, X: int32(rect.X), Y: int32(rect.Y), W: int32(rect.W), H: int32(rect.H), ZoneID: card.ZoneID}); err != nil {
			return err
		}
		if len(out.covers) > 0 { // 다른 카드 밑에 깔려 안 보이지 않게
			_, err = q.RaiseCard(ctx, card.ID)
		}
		return err
	})
	return out, err
}

// spotRect: 요청한 자리·크기 -> 놓일 네모(순수 계산)
func spotRect(s agentSpot, card supervisordb.Card, meID int64, cards []supervisordb.Card, zones []supervisordb.Zone, view *tabCamera) (board.Rect, error) {
	size := freeSize(card)
	if s.sizeOnly() { // 자리를 안 옮기면 안 준 쪽은 지금 크기 그대로(사람이 크기만 바꿀 때와 같음)
		size = board.Size{W: int(card.W), H: int(card.H)}
	}
	size = s.resize(size)
	size = cardKind(card).Fit(size.W, size.H)
	at := func(p board.Point) board.Rect { return board.Rect{X: p.X, Y: p.Y, W: size.W, H: size.H} }

	// 피할 것 = 다른 카드 + 이 카드가 든 구역이 아닌 구역
	var blocks []board.Rect
	var anchor *board.Rect
	near := meID
	if s.Beside != nil {
		near = *s.Beside
	}
	for _, c := range cards {
		rect := cardRect(c)
		if c.ID == near {
			anchor = &rect
		}
		if c.ID != card.ID {
			blocks = append(blocks, rect)
		}
	}
	for _, z := range zones {
		if !card.ZoneID.Valid || card.ZoneID.Int64 != z.ID {
			blocks = append(blocks, zoneRect(z))
		}
	}
	switch {
	case s.near():
		if near == card.ID {
			return board.Rect{}, errAgentSpotSelf
		}
		if anchor == nil {
			return board.Rect{}, errAgentSpotCard
		}
		side := board.Side(s.Side)
		if side == "" {
			side = board.SideRight
		}
		p, ok := board.PlaceSide(size, *anchor, side, blocks)
		if !ok {
			return board.Rect{}, errAgentSpotSide
		}
		return at(p), nil
	case s.InView:
		pad := int(math.Ceil(agentViewPad / view.Zoom))
		area := board.Rect{X: view.X + pad, Y: view.Y + pad, W: view.W - 2*pad, H: view.H - 2*pad}
		if z, ok := findZone(zones, card.ZoneID); ok {
			area = intersect(area, zoneRect(z))
		}
		p, ok := board.PlaceIn(size, area, blocks)
		if !ok {
			return board.Rect{}, agentDenied(fmt.Sprintf("사용자 화면(보이는 영역 %s)에 %dx%d 카드가 들어갈 빈자리가 없습니다. width·height를 줄이거나 beside·x·y를 쓰세요", rectText(cameraRect(*view)), size.W, size.H))
		}
		return at(p), nil
	case s.X != nil:
		return at(board.Point{X: *s.X, Y: *s.Y}), nil
	}
	return at(board.Point{X: int(card.X), Y: int(card.Y)}), nil
}

func intersect(a, b board.Rect) board.Rect {
	x, y := max(a.X, b.X), max(a.Y, b.Y)
	return board.Rect{X: x, Y: y, W: min(a.X+a.W, b.X+b.W) - x, H: min(a.Y+a.H, b.Y+b.H) - y}
}

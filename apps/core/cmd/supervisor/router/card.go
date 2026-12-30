package router

import (
	"cmp"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"nexus/internal/supervisor/board"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// 카드 API(열기·자리와 크기·카드 안 이동·닫기) — S1(탁자 저장), REF-react-rework-s1.md
// 터미널 카드(실행·각자 닫음) = procCard.go, S2(프로세스 카드)

const cardPathMax = 4096

type cardResponse struct {
	ID         int64           `json:"id"`
	BoardID    int64           `json:"boardId"`
	Kind       string          `json:"kind"`
	ParentID   *int64          `json:"parentId"`
	X          int32           `json:"x"`
	Y          int32           `json:"y"`
	W          int32           `json:"w"`
	H          int32           `json:"h"`
	Z          int64           `json:"z"`
	Rev        int64           `json:"rev"`
	ZoneID     *int64          `json:"zoneId"`
	NodeID     *int64          `json:"nodeId"`
	ProcessUID *string         `json:"processUid"`
	Instance   *string         `json:"instance"`
	Path       *string         `json:"path"`
	RootNodeID *int64          `json:"rootNodeId"` // 공유 뿌리(구역-14(공유 뿌리는 주인 기준)): 방문자는 이 아래에서만 이동
	RootPath   *string         `json:"rootPath"`
	State      json.RawMessage `json:"state"`
	Name       *string         `json:"name"` // 탁자 주인이 붙인 이름, null = 종류의 자동 제목
	Snap       *cardSnap       `json:"snap"` // 구역에 맞춰 둔 카드(구역 = zoneId), null = 안 맞춤
	Area       *cardArea       `json:"area"` // 위치 영역의 칸에 놓아 둔 카드(FL-6a(카드의 영역 기억)), null = 아님. snap과 같이 차지 않음
	CreatedBy  *int64          `json:"createdBy"`
	UpdatedAt  time.Time       `json:"updatedAt"`
	// 요청한 사람 기준 값(procCard.go cardViews). level = 이 카드에서의 단계(주인 40)
	// process를 담는 카드만: hidden = 내가 치웠나 · watchers = 주인에게만, 아직 안 치운 다른 사람 수
	Level    int16 `json:"level"`
	Hidden   *bool `json:"hidden,omitempty"`
	Watchers *int  `json:"watchers,omitempty"`
	// 에이전트(REF-agent-mcp.md "약속"): 값은 주인에게만(그 밖 null), 질문 상태는 서버 메모리
	AgentAccess *string `json:"agentAccess"`
	AgentOpened bool    `json:"agentOpened"`
	AgentAsk    bool    `json:"agentAsk"`
}

// cardSnap: 맞춘 칸과 맞추기 전 크기(맞춤을 풀 때 프론트가 이 크기로 되돌림, 분할-2(빼면 원래 크기))
type cardSnap struct {
	Slot string `json:"slot"`
	PreW int32  `json:"preW"`
	PreH int32  `json:"preH"`
}

// cardArea: 위치 영역(브라우저의 이동 모드 위치)의 칸에 놓인 카드의 기억. key = 그 브라우저가 위치마다 만든 값(서버는 뜻을 모름),
// preW·preH = 놓기 전 크기(영역 표시 없이 옮기면 서버가 이 크기로 되돌림)
type cardArea struct {
	Key  string `json:"key"`
	Slot string `json:"slot"`
	PreW int32  `json:"preW"`
	PreH int32  `json:"preH"`
}

func nullText(v pgtype.Text) *string {
	if !v.Valid {
		return nil
	}
	return &v.String
}

func newCardResponse(c supervisordb.Card) cardResponse {
	var snap *cardSnap
	if c.SnapSlot.Valid {
		snap = &cardSnap{Slot: c.SnapSlot.String, PreW: c.PreW.Int32, PreH: c.PreH.Int32}
	}
	var area *cardArea
	if c.AreaKey.Valid {
		area = &cardArea{Key: c.AreaKey.String, Slot: c.AreaSlot.String, PreW: c.AreaPreW.Int32, PreH: c.AreaPreH.Int32}
	}
	return cardResponse{
		Snap: snap, Area: area,
		ID: c.ID, BoardID: c.BoardID, Kind: c.Kind, ParentID: nullID(c.ParentID),
		X: c.X, Y: c.Y, W: c.W, H: c.H, Z: c.Z, Rev: c.Rev, ZoneID: nullID(c.ZoneID),
		NodeID: nullID(c.NodeID), ProcessUID: nullText(c.ProcessUid), Instance: nullText(c.Instance), Path: nullText(c.Path),
		RootNodeID: nullID(c.RootNodeID), RootPath: nullText(c.RootPath),
		State: json.RawMessage(c.State), Name: nullText(c.Name), CreatedBy: nullID(c.CreatedBy), UpdatedAt: c.UpdatedAt.Time,
	}
}

type cardPoint struct {
	X int `json:"x"`
	Y int `json:"y"`
}

type cardOpenRequest struct {
	Kind     string     `json:"kind" validate:"required"`
	ParentID *int64     `json:"parentId"`
	NodeID   *int64     `json:"nodeId"`
	Instance *string    `json:"instance"`
	Path     *string    `json:"path"`
	At       *cardPoint `json:"at"`   // 프론트가 놓을 자리를 직접 줌(끌어다 놓아 열기 등)
	View     *cardPoint `json:"view"` // 연 사람 화면 가운데(탁자 좌표) — 부모 주변 후보를 그쪽부터(작업D)
}

// viewPoint: 화면 가운데는 순서만 정하므로 범위를 벗어나면 400 대신 없는 것으로
func viewPoint(v *cardPoint) *board.Point {
	if v == nil || !board.ValidPos(v.X, v.Y) {
		return nil
	}
	return &board.Point{X: v.X, Y: v.Y}
}

type cardRegisteredRequest struct {
	MainKey string `json:"mainKey" validate:"required"`
}

type cardNameRequest struct {
	Name string `json:"name" validate:"max=64"` // "" = 자동 제목으로 되돌림
}

type cardPlaceRequest struct {
	X     *int             `json:"x"`
	Y     *int             `json:"y"`
	W     *int             `json:"w"`
	H     *int             `json:"h"`
	Front bool             `json:"front"`
	Snap  *cardSnapRequest `json:"snap"` // 구역의 칸에 맞춤(x·y·w·h와 같이 못 줌). 맞춤 풀기 = x·y·w·h를 줌
}

type cardSnapRequest struct {
	ZoneID int64  `json:"zoneId"`
	Slot   string `json:"slot"`
}

// cardGoRequest: 폴더 = nodeId 또는 root / 장비 = path / 둘 다 = step("back"·"fwd")
type cardGoRequest struct {
	NodeID *int64  `json:"nodeId"`
	Root   bool    `json:"root"`
	Path   *string `json:"path"`
	Step   string  `json:"step" validate:"omitempty,oneof=back fwd"`
}

type cardCloseResponse struct {
	ID     int64   `json:"id"`
	Raised []int64 `json:"raised"` // 부모가 올라간 자식 카드
}

// requireCard: 카드 인가 — 그 카드에서의 단계가 min 이상(주인 40 / 카드가 놓인 구역에서의 단계). 볼 수 없으면 없는 것과 같게 404, 모자라면 403
func requireCard(c echo.Context, userID, id int64, min int16) (supervisordb.Card, supervisordb.Board, boardAccess) {
	q, ctx := TxQueries(c), c.Request().Context()
	card, err := q.GetCard(ctx, id)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if err != nil {
		panic(web.Err(404, "카드를 찾을 수 없습니다"))
	}
	b, err := q.GetBoard(ctx, card.BoardID)
	if err != nil {
		panic(web.Err(404, "카드를 찾을 수 없습니다"))
	}
	acc, err := loadBoardAccess(ctx, q, userID, b)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	checkPerm(acc.cardLevel(card), min, "카드를 찾을 수 없습니다")
	noteZone(c, card.ZoneID)
	return card, b, acc
}

// lockCard: 고치기 전에 카드 행을 잠그고 지금 값을 다시 읽는다. 탁자 행도 잠글 일이면 lockBoard를 먼저.
// 잠그는 사이 카드가 구역을 나갔을 수 있으니 방문자 요청은 뒤에 relevel로 단계를 다시 본다
func lockCard(c echo.Context, id int64) supervisordb.Card {
	card, err := TxQueries(c).LockCard(c.Request().Context(), id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			panic(web.Err(404, "카드를 찾을 수 없습니다"))
		}
		panic(web.Err(500, "%v", err))
	}
	noteZone(c, card.ZoneID)
	return card
}

// relevel: 탁자 행·카드 행을 잠근 뒤 단계를 다시 확인한다. 잠그는 사이 사람 목록이 바뀌었을 수 있어(putZoneMembers도 탁자 행을 잠금)
// 방문자의 자격도 다시 읽어 acc에 적는다(시험-S5-4(맞춤·이동의 잠금 전 자격)). 주인은 바뀌지 않으므로 그대로
func relevel(c echo.Context, acc *boardAccess, userID int64, b supervisordb.Board, card supervisordb.Card, min int16) int16 {
	refreshAccess(c, acc, userID, b)
	level := acc.cardLevel(card)
	checkPerm(level, min, "카드를 찾을 수 없습니다")
	return level
}

// refreshAccess: 잠근 뒤 방문자의 자격을 다시 읽는다(relevel·moveCards). 주인은 그대로
func refreshAccess(c echo.Context, acc *boardAccess, userID int64, b supervisordb.Board) {
	if acc.owner {
		return
	}
	fresh, err := loadBoardAccess(c.Request().Context(), TxQueries(c), userID, b)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	*acc = fresh
}

// cardRoots: 새 카드·주인이 이동한 카드의 공유 뿌리 = 지금 자리(구역-14(공유 뿌리는 주인 기준))
func cardRoots(kind board.Kind, nodeID pgtype.Int8, path pgtype.Text) (pgtype.Int8, pgtype.Text) {
	switch {
	case kind.NodeRoot:
		return nodeID, pgtype.Text{}
	case kind.PathRoot:
		return pgtype.Int8{}, path
	}
	return pgtype.Int8{}, pgtype.Text{}
}

func nodeUnder(c echo.Context, nodeID, rootID int64) bool {
	under, err := TxQueries(c).NodeUnder(c.Request().Context(), supervisordb.NodeUnderParams{NodeID: nodeID, RootID: rootID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return under
}

// requireUnderParent: 방문자가 여는 카드는 부모 카드의 공유 뿌리 아래여야 한다 — 공유된 범위 밖을 탁자에 올리지 못하게(재공유 막음, 서버-5(공유 판정)).
// 폴더 카드는 폴더 카드에서, 장비·이미지·영상 카드는 같은 장비의 장비 카드에서만
func requireUnderParent(c echo.Context, parent supervisordb.Card, kind board.Kind, refs board.Refs) {
	pk, ok := cardKind(parent), false
	switch {
	case kind.NodeRoot:
		ok = pk.NodeRoot && parent.RootNodeID.Valid && refs.NodeID != nil && nodeUnder(c, *refs.NodeID, parent.RootNodeID.Int64)
	case kind.PathRoot:
		ok = pathUnderParent(parent, refs)
	}
	if !ok {
		panic(web.Err(403, "공유된 범위 밖입니다"))
	}
}

// pathUnderParent: 장비 경로의 글자 확인 — 같은 폴더·인스턴스의 장비 카드이고 그 뿌리 아래
func pathUnderParent(parent supervisordb.Card, refs board.Refs) bool {
	pk := cardKind(parent)
	return pk.PathRoot && !pk.ShowsFile && parent.RootPath.Valid && parent.NodeID.Valid &&
		refs.NodeID != nil && *refs.NodeID == parent.NodeID.Int64 &&
		refs.Instance != nil && *refs.Instance == parent.Instance.String &&
		refs.Path != nil && board.PathUnder(parent.RootPath.String, *refs.Path)
}

// checkVisitorRoot: 방문자가 여는 장비 카드의 새 뿌리(refs.Path)가 부모 뿌리의 실제 경로 아래인지 worker에게 확인 — 밖이면 404.
// 재발 방지: 새 카드의 뿌리 = 연 자리라, 밖을 가리키는 링크를 열면 이후 확인 기준이 링크 원본이 된다(PathRoot).
// 그래서 확인할 worker가 없으면 열지 않는다(409). 부모를 볼 수 없거나 글자 확인에서 떨어질 요청은 checked=false로 지나감(뒤의 검사가 거절).
// 반환 root = 확인에 쓴 부모 뿌리(잠근 뒤 지금 것과 대조)
func (r *supervisorRouter) checkVisitorRoot(c echo.Context, b supervisordb.Board, acc boardAccess, parentID int64, refs board.Refs) (root string, checked bool) {
	parent, err := TxQueries(c).GetCard(c.Request().Context(), parentID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if err != nil || parent.BoardID != b.ID || acc.cardLevel(parent) < supervisordb.PermOperate || !pathUnderParent(parent, refs) {
		return "", false
	}
	requireCardPath(*refs.Path)
	conn, ok := r.workers.Get(*refs.Instance)
	if !ok {
		panic(web.Err(409, "장비가 접속해 있지 않습니다"))
	}
	EndTx(c) // worker 응답을 기다리는 동안 DB 연결을 잡지 않게
	requireRealDir(c.Request().Context(), conn, parent.RootPath.String, *refs.Path)
	return parent.RootPath.String, true
}

func cardKind(card supervisordb.Card) board.Kind { return board.Kinds[card.Kind] }

func cardRect(card supervisordb.Card) board.Rect {
	return board.Rect{X: int(card.X), Y: int(card.Y), W: int(card.W), H: int(card.H)}
}

// requireOwnFolder: 폴더 카드가 보여 줄 노드 — 탁자 주인의 폴더만(재공유 막음, 서버-5(공유 판정))
func requireOwnFolder(c echo.Context, ownerID, nodeID int64) {
	n, err := TxQueries(c).GetNode(c.Request().Context(), supervisordb.GetNodeParams{ID: nodeID, OwnerUserID: ownerID})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if err != nil {
		panic(web.Err(404, "폴더를 찾을 수 없습니다"))
	}
	if n.Kind != supervisordb.NodeKindFolder {
		panic(web.Err(400, "폴더가 아닙니다"))
	}
}

func requireCardPath(path string) {
	if len(path) > cardPathMax || strings.ContainsRune(path, 0) {
		panic(web.Err(400, "잘못된 경로입니다"))
	}
}

// requireOwnDevice: 장비 상세 카드가 보여 줄 장비 — 탁자 주인의 장비만(관리자라도 남의 장비는 404)
func requireOwnDevice(c echo.Context, ownerID int64, mainKey string) {
	ownDevice(c.Request().Context(), TxQueries(c), ownerID, mainKey)
}

// requireCardRefs: 카드가 가리키는 것이 탁자 주인의 것인지 — 내 탁자의 카드는 내 노드·내 장비만
func requireCardRefs(c echo.Context, ownerID int64, kind string, refs board.Refs) {
	switch kind {
	case board.KindFolder:
		if refs.NodeID != nil {
			requireOwnFolder(c, ownerID, *refs.NodeID)
		}
	case board.KindDevice, board.KindImage, board.KindVideo:
		// nodeId 없음 = folderID 0 = 폴더 없는 주인 전용: requireDeviceFolder(ownerRoute)가 탁자 주인의 장비만 통과시킨다
		main, _ := splitInstanceKey(*refs.Instance)
		var folderID int64
		if refs.NodeID != nil {
			folderID = *refs.NodeID // board.Check가 0 이하를 거절해 둠
		}
		requireDeviceFolder(c, ownerID, folderID, main)
		requireCardPath(*refs.Path)
	case board.KindDevInfo:
		requireOwnDevice(c, ownerID, *refs.Instance)
	}
}

// GET /cards/:id — 신호를 받은 뒤 다시 읽기. 404 = 화면에서 지움
func (r *supervisorRouter) readCard(c echo.Context) error {
	sess := r.requireVisitor(c) // 손님도 카드 신호 뒤 다시 읽음(초대-5)
	card, b, acc := requireCard(c, sess.Data.ID, paramID(c), supervisordb.PermView)
	return c.JSON(http.StatusOK, cardView(c, sess.Data.ID, b, acc, card))
}

// POST /boards/:hash/cards — 카드 열기. 자리는 서버가 계산한다(서버-3(카드를 넣는 주체)).
// 방문자(조작 이상)는 연 카드(parentId)가 있어야 하고, 여는 대상이 그 카드의 공유 뿌리 아래여야 하며, 새 카드는 같은 구역 안에 놓인다
func (r *supervisorRouter) openCard(c echo.Context) error {
	sess := r.requireSession(c)
	userID := sess.Data.ID
	b, acc := requireBoard(c, userID, c.Param("hash"))
	body := bindBody[cardOpenRequest](c)

	kind, ok := board.Kinds[body.Kind]
	if !ok {
		panic(web.Err(400, "카드 종류가 올바르지 않습니다"))
	}
	if kind.ServerOnly {
		panic(web.Err(400, "직접 열 수 없는 카드입니다"))
	}
	// 폴더 없는 장비·이미지·영상 카드(nodeId 없음)도 주인 전용 — 방문자는 열 수 없다
	if (kind.OwnerOnly || kind.Folderless(body.NodeID != nil)) && !acc.owner {
		panic(web.Err(403, "방문자는 열 수 없는 카드입니다"))
	}
	refs := board.Refs{NodeID: body.NodeID, Instance: body.Instance, Path: body.Path}
	if err := board.Check(body.Kind, refs); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if body.At != nil && !board.ValidPos(body.At.X, body.At.Y) {
		panic(web.Err(400, "자리가 탁자 범위를 벗어났습니다"))
	}
	if !acc.owner && body.ParentID == nil {
		panic(web.Err(403, "방문자는 열려 있는 카드에서만 새 카드를 열 수 있습니다"))
	}

	// 방문자의 장비·이미지·영상 카드: 새 뿌리가 링크를 타고 부모 뿌리 밖이 아닌지 worker에게 — 트랜잭션·잠금을 잡기 전에
	var checkedRoot string
	var checked bool
	if !acc.owner && kind.PathRoot {
		checkedRoot, checked = r.checkVisitorRoot(c, b, acc, *body.ParentID, refs)
		b, acc = requireBoard(c, userID, c.Param("hash")) // 기다리는 동안 바뀌었을 수 있어 다시 읽음
	}
	q, ctx := TxQueries(c), c.Request().Context() // 순서 의존: checkVisitorRoot(EndTx)보다 뒤 — 앞에서 잡으면 닫힌 트랜잭션

	// 순서 의존: 탁자 행을 잠근 뒤에 카드를 읽어야 동시에 연 두 카드가 같은 자리를 받지 않는다.
	// 노드 확인도 잠근 뒤에 — 노드 삭제(deleteNode)가 주인의 탁자 행을 잠그므로, 확인한 노드가 카드를 넣기 전에 사라지지 않는다
	lockBoard(c, b.ID)
	requireCardRefs(c, b.OwnerUserID, body.Kind, refs)
	cards, err := q.ListCards(ctx, b.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	var parent, anchor *board.Rect // anchor = 자리 기준(연 카드, 없으면 모아 보기 카드)
	var parentCard *supervisordb.Card
	others := make([]board.Rect, 0, len(cards))
	for _, card := range cards {
		rect := cardRect(card)
		others = append(others, rect)
		if body.ParentID != nil && card.ID == *body.ParentID {
			parent, parentCard = &rect, &card
		}
		if card.Kind == board.KindRoot {
			anchor = &rect
		}
	}
	// 순서 의존: 방문자 단계 검사가 종류 검사보다 먼저 — 못 보는 카드는 종류와 상관없이 404(카드가 있는지·종류가 새지 않게)
	if !acc.owner {
		if parentCard == nil {
			panic(web.Err(404, "카드를 찾을 수 없습니다"))
		}
		checkPerm(acc.cardLevel(*parentCard), supervisordb.PermOperate, "카드를 찾을 수 없습니다")
	}
	if parentCard != nil && !cardKind(*parentCard).CanParent {
		panic(web.Err(400, "다른 카드를 열 수 없는 카드입니다"))
	}
	// 장비 카드에서 여는 장비·이미지·영상 카드는 부모와 같은 길(폴더 있음·없음)이어야 한다 — 두 길을 섞지 않는다
	if parentCard != nil && kind.PathRoot && cardKind(*parentCard).PathRoot && parentCard.NodeID.Valid != (body.NodeID != nil) {
		panic(web.Err(400, "연 카드와 nodeId가 맞지 않습니다"))
	}
	var parentID pgtype.Int8
	// 연 카드가 그 사이 닫혔으면 부모 없이 놓는다(카드-라(부모가 닫혔으면)). 방문자는 부모가 있어야 한다
	if parent != nil {
		anchor, parentID = parent, pgtype.Int8{Int64: parentCard.ID, Valid: true}
	}
	if !acc.owner {
		requireUnderParent(c, *parentCard, kind, refs)
		// 장비 경로 카드는 worker 확인을 거치고 그때의 부모 뿌리가 지금 것과 같아야만 연다
		if kind.PathRoot && (!checked || parentCard.RootPath.String != checkedRoot) {
			panic(web.Err(403, "공유된 범위 밖입니다"))
		}
	}
	var at *board.Point
	if body.At != nil {
		at = &board.Point{X: body.At.X, Y: body.At.Y}
	}
	spot := board.Place(kind.Default, anchor, at, viewPoint(body.View), others)
	rect := board.Rect{X: spot.X, Y: spot.Y, W: kind.Default.W, H: kind.Default.H}

	// 구역: 주인 = 놓인 자리가 덮는 구역 / 방문자 = 부모 카드의 구역 안으로 밀어 넣음(S3-Q3(방문자가 연 카드의 자리))
	zones := loadZones(c, b.ID)
	zone := zoneOf(zones, rect)
	if !acc.owner {
		z, ok := findZone(zones, parentCard.ZoneID)
		if !ok {
			panic(web.Err(404, "카드를 찾을 수 없습니다"))
		}
		rect, zone = board.FitZone(rect, kind.Min, zoneRect(z)), parentCard.ZoneID
	}
	if !board.ValidPos(rect.X, rect.Y) {
		panic(web.Err(400, "자리가 탁자 범위를 벗어났습니다"))
	}

	rootNode, rootPath := cardRoots(kind, int8Ptr(body.NodeID), textPtr(body.Path))
	card, err := q.CreateCard(ctx, supervisordb.CreateCardParams{
		BoardID: b.ID, Kind: body.Kind, ParentID: parentID,
		X: int32(rect.X), Y: int32(rect.Y), W: int32(rect.W), H: int32(rect.H), ZoneID: zone,
		NodeID: int8Ptr(body.NodeID), Instance: textPtr(body.Instance), Path: textPtr(body.Path),
		RootNodeID: rootNode, RootPath: rootPath,
		State: kind.InitState(), CreatedBy: int8Ptr(&userID),
	})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	r.publishCardsAfterCommit(c, b.Hash, card.ID)
	return c.JSON(http.StatusCreated, cardView(c, userID, b, acc, card))
}

// PATCH /cards/:id {x?, y?, w?, h?, front?} — 준 값만 덮어쓴다(나중에 놓은 쪽이 이김). front = 맨 앞으로.
// 조작 이상(구역-9(조작부터 자리·크기)). 방문자는 카드를 그 구역 밖으로 못 꺼낸다(구역-10(방문자는 구역 안에서만))
func (r *supervisorRouter) placeCard(c echo.Context) error {
	sess := r.requireSession(c)
	card, b, acc := requireCard(c, sess.Data.ID, paramID(c), supervisordb.PermOperate)
	body := bindBody[cardPlaceRequest](c)
	q, ctx := TxQueries(c), c.Request().Context()

	// 순서 의존: 탁자 행 -> 카드 행. 카드가 덮는 구역(zone_id)을 구역 자리와 맞게 적으려면 구역을 바꾸는 요청과 한 줄로 서야 하고,
	// 맨 앞으로는 그 탁자의 최대 z를 읽는다 -> 늘 탁자 행을 먼저 잠근다
	lockBoard(c, b.ID)
	card = lockCard(c, card.ID)
	relevel(c, &acc, sess.Data.ID, b, card, supervisordb.PermOperate)

	changed, from := false, card.ZoneID
	var moved []int64 // 맞춤으로 같이 바뀐 이웃 카드
	if body.Snap != nil {
		if body.X != nil || body.Y != nil || body.W != nil || body.H != nil {
			panic(web.Err(400, "맞춤과 자리·크기를 같이 줄 수 없습니다"))
		}
		var others []supervisordb.Card
		card, others, changed = r.snapCard(c, b, acc, card, *body.Snap)
		moved = cardIDs(others)
	} else {
		x, y, w, h := int(card.X), int(card.Y), int(card.W), int(card.H)
		for _, f := range []struct {
			src *int
			dst *int
		}{{body.X, &x}, {body.Y, &y}, {body.W, &w}, {body.H, &h}} {
			if f.src != nil {
				*f.dst = *f.src
			}
		}
		card, changed = placeAt(c, acc, func() []supervisordb.Zone { return loadZones(c, b.ID) }, card, x, y, w, h, body.W != nil || body.H != nil)
	}
	if body.Front {
		top, err := q.MaxCardZ(ctx, b.ID)
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		if card.Z < top { // 이미 맨 앞이면 그대로(rev·신호 없음)
			if card, err = q.RaiseCard(ctx, card.ID); err != nil {
				panic(web.Err(500, "%v", err))
			}
			changed = true
		}
	}
	if changed {
		moved = append(moved, card.ID)
	}
	if len(moved) > 0 {
		r.publishCardsAfterCommit(c, b.Hash, moved...) // 이웃 카드와 한 신호로(사람마다 CARDS:CHANGE 한 번)
	}
	if card.ZoneID != from && card.ProcessUid.Valid {
		// 터미널 카드가 구역을 드나듦 -> 볼 수 있는 사람이 바뀜
		ref := procRef{cardID: card.ID, uid: card.ProcessUid.String}
		AfterCommit(c, func() { r.reconcileProcCards([]procRef{ref}) })
	}
	return c.JSON(http.StatusOK, cardView(c, sess.Data.ID, b, acc, card))
}

// freeSize: 맞춤·위치 영역에서 풀렸을 때의 크기(안 맞췄으면 지금 크기). 영역(FL-6a)이 구역 맞춤보다 우선
func freeSize(card supervisordb.Card) board.Size {
	switch {
	case card.AreaKey.Valid:
		return board.Size{W: int(card.AreaPreW.Int32), H: int(card.AreaPreH.Int32)}
	case card.SnapSlot.Valid:
		return board.Size{W: int(card.PreW.Int32), H: int(card.PreH.Int32)}
	}
	return board.Size{W: int(card.W), H: int(card.H)}
}

// placeAt: 카드를 (x, y, w, h)에 놓는다 — placeCard·moveCards 공통. sized = 크기를 준 요청, zones = 바뀔 때만 부름.
// 탁자 행·카드 행을 잠그고 단계를 확인한 뒤에 부를 것. 반환 = 바뀐 카드, 바뀌었는지
func placeAt(c echo.Context, acc boardAccess, zones func() []supervisordb.Zone, card supervisordb.Card, x, y, w, h int, sized bool) (supervisordb.Card, bool) {
	if (card.SnapSlot.Valid || card.AreaKey.Valid) && !sized && (x != int(card.X) || y != int(card.Y)) {
		free := freeSize(card) // 자리만 주고 맞춤을 풀면 맞추기 전 크기로(시험-S5-2(큰 맞춘 카드를 풀 때 크기))
		w, h = free.W, free.H
	}
	if !board.ValidPos(x, y) {
		panic(web.Err(400, "자리가 탁자 범위를 벗어났습니다"))
	}
	// 맞춘 카드는 칸 크기라 종류 최대를 넘을 수 있다 -> 자리나 크기가 바뀌는 요청만 종류 한계로 맞춘다(같은 값만 준 요청이 맞춤을 풀지 않게, 시험-F5-3)
	size := board.Size{W: w, H: h}
	if w != int(card.W) || h != int(card.H) || x != int(card.X) || y != int(card.Y) {
		size = cardKind(card).Fit(w, h)
	}
	if x == int(card.X) && y == int(card.Y) && size.W == int(card.W) && size.H == int(card.H) {
		return card, false
	}
	zone := zoneOf(zones(), board.Rect{X: x, Y: y, W: size.W, H: size.H})
	if !acc.owner && zone != card.ZoneID {
		panic(web.Err(400, "카드를 구역 밖으로 옮길 수 없습니다"))
	}
	// 맞춤 칸·영역 기억은 안 줌 = 자리·크기를 직접 바꾸면 풀린다(분할-4(맞춤 유지 여유)는 프론트가 48px까지 요청을 안 보냄)
	card, err := TxQueries(c).UpdateCardPlace(c.Request().Context(), supervisordb.UpdateCardPlaceParams{ID: card.ID, X: int32(x), Y: int32(y), W: int32(size.W), H: int32(size.H), ZoneID: zone})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return card, true
}

const cardMoveMax = 64

type cardMoveRequest struct {
	Moves []cardMoveItem `json:"moves"`
}

type cardMoveItem struct {
	ID int64 `json:"id"`
	X  *int  `json:"x"`
	Y  *int  `json:"y"`
}

type cardMoveResponse struct {
	Cards []cardResponse `json:"cards"`
}

// POST /boards/:hash/cards/move {moves: [{id, x, y}]} — 선택 모드에서 고른 카드를 같이 옮김(작업E). 크기 그대로·front 없음.
// S3(같이 옮길 때 맞춤 안 함) 받은 x·y 그대로 · S4(구역) 카드마다 놓인 자리의 구역 · Q4(고를 수 있는 카드) 카드마다 조작 이상 ·
// Q5(같이 옮기기 실패) 한 장이라도 거절되면 panic -> 요청 트랜잭션 롤백으로 전부 되돌림
func (r *supervisorRouter) moveCards(c echo.Context) error {
	sess := r.requireSession(c)
	b, acc := requireBoard(c, sess.Data.ID, c.Param("hash"))
	body := bindBody[cardMoveRequest](c)
	if len(body.Moves) == 0 || len(body.Moves) > cardMoveMax {
		panic(web.Err(400, "옮길 카드는 1~%d장입니다", cardMoveMax))
	}
	ids := make([]int64, 0, len(body.Moves))
	seen := map[int64]bool{}
	for _, m := range body.Moves {
		if m.X == nil || m.Y == nil {
			panic(web.Err(400, "옮길 자리(x·y)가 없습니다"))
		}
		if seen[m.ID] {
			panic(web.Err(400, "같은 카드가 두 번 있습니다"))
		}
		seen[m.ID] = true
		ids = append(ids, m.ID)
	}
	q, ctx := TxQueries(c), c.Request().Context()
	onBoard, err := q.ListCards(ctx, b.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	here := map[int64]bool{}
	for _, card := range onBoard {
		here[card.ID] = true
	}
	for _, id := range ids {
		if !here[id] { // 다른 탁자의 카드 행은 잠그지 않는다
			panic(web.Err(404, "카드를 찾을 수 없습니다"))
		}
	}

	// 순서 의존: 탁자 행 -> 카드 행(placeCard와 같음). 카드 행은 id 오름차순으로 잠근다 —
	// 여러 장을 잠그는 두 요청이 서로 다른 순서로 잠그면 서로의 행을 기다리며 교착된다
	lockBoard(c, b.ID)
	slices.Sort(ids)
	cards := make(map[int64]supervisordb.Card, len(ids))
	for _, id := range ids {
		card := lockCard(c, id)
		if card.BoardID != b.ID { // 목록을 읽은 뒤 잠그기 전에 다른 탁자로 갔음
			panic(web.Err(404, "카드를 찾을 수 없습니다"))
		}
		cards[id] = card
	}
	refreshAccess(c, &acc, sess.Data.ID, b) // relevel과 같은 이유(시험-S5-4(맞춤·이동의 잠금 전 자격)), 한 번만 읽고 카드마다 단계를 봄

	var zones []supervisordb.Zone
	loadOnce := func() []supervisordb.Zone {
		if zones == nil {
			zones = loadZones(c, b.ID)
		}
		return zones
	}
	out := make([]supervisordb.Card, 0, len(body.Moves))
	var changedIDs []int64
	var procs []procRef
	for _, m := range body.Moves {
		card := cards[m.ID]
		checkPerm(acc.cardLevel(card), supervisordb.PermOperate, "카드를 찾을 수 없습니다")
		from := card.ZoneID
		card, changed := placeAt(c, acc, loadOnce, card, *m.X, *m.Y, int(card.W), int(card.H), false)
		if changed {
			changedIDs = append(changedIDs, card.ID)
		}
		if card.ZoneID != from && card.ProcessUid.Valid { // 터미널 카드가 구역을 드나듦 -> 볼 수 있는 사람이 바뀜
			procs = append(procs, procRef{cardID: card.ID, uid: card.ProcessUid.String})
		}
		out = append(out, card)
	}
	if len(changedIDs) > 0 {
		r.publishCardsAfterCommit(c, b.Hash, changedIDs...)
	}
	if len(procs) > 0 {
		AfterCommit(c, func() { r.reconcileProcCards(procs) })
	}
	return c.JSON(http.StatusOK, cardMoveResponse{Cards: cardViews(c, sess.Data.ID, b, acc, out)})
}

type cardAreaRequest struct {
	Key   string         `json:"key"`
	Items []cardAreaItem `json:"items"`
	Free  []cardAreaFree `json:"free"`
	Front *int64         `json:"front"` // 맨 앞으로 올릴 카드(items·free 중 하나)
}

type cardAreaItem struct {
	ID   int64  `json:"id"`
	X    *int   `json:"x"`
	Y    *int   `json:"y"`
	W    *int   `json:"w"`
	H    *int   `json:"h"`
	Slot string `json:"slot"`
}

type cardAreaFree struct {
	ID int64 `json:"id"`
	X  *int  `json:"x"`
	Y  *int  `json:"y"`
}

// POST /boards/:hash/cards/area {key, items: [{id, x, y, w, h, slot}], free: [{id, x?, y?}], front?} — 위치 영역의 칸에 카드를 놓거나(items) 칸에서 뺌(free).
// FL-6a(카드의 영역 기억, vault REF-fling.md "FL-6"): 위치 영역은 브라우저에만 있다 -> 자리·크기는 프론트가 계산해 주고 서버는 영역 열쇠·칸·놓기 전 크기만 기억한다
// (구역 맞춤과 달리 칸 자리를 계산하지 않음). 탁자 주인만. 여러 장을 한 트랜잭션·한 신호로(던지기 한 번 = 던진 카드 + 비킨 이웃).
// items = 그 자리·크기로 놓고 기억(놓기 전 크기는 처음 것 유지, 구역 맞춤이 있었으면 그 맞추기 전 크기) / free = 기억을 지우고 놓기 전 크기로(x·y 없으면 제자리)
func (r *supervisorRouter) areaCards(c echo.Context) error {
	sess := r.requireSession(c)
	b, acc := requireBoard(c, sess.Data.ID, c.Param("hash"))
	if !acc.owner {
		panic(web.Err(403, "탁자 주인만 위치 영역에 맞출 수 있습니다"))
	}
	body := bindBody[cardAreaRequest](c)
	if !board.ValidAreaKey(body.Key) {
		panic(web.Err(400, "영역 열쇠가 올바르지 않습니다"))
	}
	if n := len(body.Items) + len(body.Free); n == 0 || n > cardMoveMax {
		panic(web.Err(400, "옮길 카드는 1~%d장입니다", cardMoveMax))
	}
	ids := make([]int64, 0, len(body.Items)+len(body.Free))
	seen := map[int64]bool{}
	add := func(id int64) {
		if seen[id] {
			panic(web.Err(400, "같은 카드가 두 번 있습니다"))
		}
		seen[id] = true
		ids = append(ids, id)
	}
	for _, m := range body.Items {
		if m.X == nil || m.Y == nil || m.W == nil || m.H == nil {
			panic(web.Err(400, "놓을 자리·크기(x·y·w·h)가 없습니다"))
		}
		if !board.ValidSlot(m.Slot) {
			panic(web.Err(400, "맞춤 칸이 올바르지 않습니다"))
		}
		if !board.ValidPos(*m.X, *m.Y) { // int32로 줄이기 전에 본다(FL-C1: 2^32 + 100이 100으로 접힘)
			panic(web.Err(400, "자리가 탁자 범위를 벗어났습니다"))
		}
		add(m.ID)
	}
	for _, m := range body.Free {
		if m.X != nil && m.Y != nil && !board.ValidPos(*m.X, *m.Y) {
			panic(web.Err(400, "자리가 탁자 범위를 벗어났습니다"))
		}
		add(m.ID)
	}
	if body.Front != nil && !seen[*body.Front] {
		panic(web.Err(400, "맨 앞으로 올릴 카드가 목록에 없습니다"))
	}
	q, ctx := TxQueries(c), c.Request().Context()
	onBoard, err := q.ListCards(ctx, b.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	here := map[int64]bool{}
	for _, card := range onBoard {
		here[card.ID] = true
	}
	for _, id := range ids {
		if !here[id] { // 다른 탁자의 카드 행은 잠그지 않는다
			panic(web.Err(404, "카드를 찾을 수 없습니다"))
		}
	}

	// 순서 의존: 탁자 행 -> 카드 행, 카드 행은 id 오름차순(moveCards와 같음 — 다른 순서로 잠그면 교착)
	lockBoard(c, b.ID)
	slices.Sort(ids)
	cards := make(map[int64]supervisordb.Card, len(ids))
	for _, id := range ids {
		card := lockCard(c, id)
		if card.BoardID != b.ID {
			panic(web.Err(404, "카드를 찾을 수 없습니다"))
		}
		cards[id] = card
	}

	zones := loadZones(c, b.ID)
	out := make([]supervisordb.Card, 0, len(ids))
	var changedIDs []int64
	var procs []procRef
	// 자리는 위에서 범위를 본 값, 크기는 int로 받아 종류 한계로 맞춘 뒤 int32로(FL-C1)
	place := func(card supervisordb.Card, w, h int, p supervisordb.UpdateCardPlaceParams) {
		size := cardKind(card).Fit(w, h)
		p.ID, p.W, p.H = card.ID, int32(size.W), int32(size.H)
		p.ZoneID = zoneOf(zones, board.Rect{X: int(p.X), Y: int(p.Y), W: size.W, H: size.H})
		n, err := q.UpdateCardPlace(ctx, p)
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		if n.ZoneID != card.ZoneID && n.ProcessUid.Valid { // 터미널 카드가 구역을 드나듦 -> 볼 수 있는 사람이 바뀜
			procs = append(procs, procRef{cardID: n.ID, uid: n.ProcessUid.String})
		}
		cards[n.ID] = n
		changedIDs = append(changedIDs, n.ID)
	}
	for _, m := range body.Items {
		card := cards[m.ID]
		pre := board.Size{W: int(card.W), H: int(card.H)}
		if card.AreaKey.Valid { // 영역의 칸에서 다른 칸으로: 놓기 전 크기는 처음 것
			pre = board.Size{W: int(card.AreaPreW.Int32), H: int(card.AreaPreH.Int32)}
		} else if card.SnapSlot.Valid {
			pre = board.Size{W: int(card.PreW.Int32), H: int(card.PreH.Int32)}
		}
		size := cardKind(card).Fit(*m.W, *m.H)
		if card.AreaKey.String == body.Key && card.AreaSlot.String == m.Slot && cardRect(card) == (board.Rect{X: *m.X, Y: *m.Y, W: size.W, H: size.H}) {
			continue
		}
		place(card, *m.W, *m.H, supervisordb.UpdateCardPlaceParams{X: int32(*m.X), Y: int32(*m.Y),
			AreaKey: pgtype.Text{String: body.Key, Valid: true}, AreaSlot: pgtype.Text{String: m.Slot, Valid: true},
			AreaPreW: pgtype.Int4{Int32: int32(pre.W), Valid: true}, AreaPreH: pgtype.Int4{Int32: int32(pre.H), Valid: true}})
	}
	for _, m := range body.Free {
		card := cards[m.ID]
		if !card.AreaKey.Valid { // 영역에 놓인 카드가 아님(다른 탭이 먼저 뺌) = 그대로
			continue
		}
		x, y := card.X, card.Y
		if m.X != nil && m.Y != nil {
			x, y = int32(*m.X), int32(*m.Y)
		}
		place(card, int(card.AreaPreW.Int32), int(card.AreaPreH.Int32), supervisordb.UpdateCardPlaceParams{X: x, Y: y})
	}
	if body.Front != nil {
		top, err := q.MaxCardZ(ctx, b.ID)
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		if card := cards[*body.Front]; card.Z < top {
			if card, err = q.RaiseCard(ctx, card.ID); err != nil {
				panic(web.Err(500, "%v", err))
			}
			cards[card.ID] = card
			if !slices.Contains(changedIDs, card.ID) {
				changedIDs = append(changedIDs, card.ID)
			}
		}
	}
	for _, id := range ids {
		out = append(out, cards[id])
	}
	if len(changedIDs) > 0 {
		r.publishCardsAfterCommit(c, b.Hash, changedIDs...)
	}
	if len(procs) > 0 {
		AfterCommit(c, func() { r.reconcileProcCards(procs) })
	}
	return c.JSON(http.StatusOK, cardMoveResponse{Cards: cardViews(c, sess.Data.ID, b, acc, out)})
}

// snapCard: 카드를 구역의 칸에 맞춘다(분할-1(구역 가장자리 스냅)) — 조작 이상, 방문자는 카드가 놓인 구역 안에서만(분할-3(누가 쓸 수 있나)).
// 칸이 그 종류 최소보다 좁으면 경계선을 필요한 만큼 옮기고(이웃 맞춘 카드도 같이 바뀜), 그래도 안 들어가면 400.
// 구역과 다른 방향의 반 칸(좌우로 나눈 구역의 t·b 등)이면 구역 방향을 바꾼다: 새 방향에 없는 칸의 카드가 있을 때만 다시 나눔(FL-Q11(좌우·위아래 섞임)).
// 탁자 행·카드 행을 잠근 뒤에 부를 것. 반환 = 바뀐 카드, 같이 바뀐 이웃 카드, 바뀌었는지. CARDS:CHANGE는 부른 쪽이 한 번에 보낸다
func (r *supervisorRouter) snapCard(c echo.Context, b supervisordb.Board, acc boardAccess, card supervisordb.Card, req cardSnapRequest) (supervisordb.Card, []supervisordb.Card, bool) {
	if !board.ValidSlot(req.Slot) {
		panic(web.Err(400, "맞춤 칸이 올바르지 않습니다"))
	}
	z, cards := snapTarget(c, b, acc, card, req.ZoneID)
	others := snappedIn(cards, z.ID, card.ID)
	plan := board.FlingPlan{Dir: z.SplitDir, Slot: req.Slot}
	if want := board.SlotDir(req.Slot); want != "" && want != z.SplitDir {
		plan.Dir = want
		if slices.ContainsFunc(others, func(o supervisordb.Card) bool { return !board.SlotIn(want, o.SnapSlot.String) }) {
			plan = board.Resplit(placedList(others), req.Slot)
		}
	}
	return r.arrangeZone(c, b, acc, z, card, cards, plan)
}

func cardIDs(cards []supervisordb.Card) []int64 {
	out := make([]int64, 0, len(cards))
	for _, card := range cards {
		out = append(out, card.ID)
	}
	return out
}

// snapTarget: 맞춤·던지기 대상 구역과 탁자의 카드 — 내가 들지 않은 구역은 404, 방문자는 카드가 놓인 구역만
func snapTarget(c echo.Context, b supervisordb.Board, acc boardAccess, card supervisordb.Card, zoneID int64) (supervisordb.Zone, []supervisordb.Card) {
	zone := pgtype.Int8{Int64: zoneID, Valid: true}
	z, ok := findZone(loadZones(c, b.ID), zone)
	if !ok || (!acc.owner && acc.zones[z.ID] == 0) { // 내가 들지 않은 구역은 없는 것과 같게
		panic(web.Err(404, "구역을 찾을 수 없습니다"))
	}
	if !acc.owner && card.ZoneID != zone {
		panic(web.Err(400, "카드를 구역 밖으로 옮길 수 없습니다"))
	}
	cards, err := TxQueries(c).ListCards(c.Request().Context(), b.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return z, cards
}

// placedList: 던지기 규칙에 줄 맞춘 카드 목록 — 같은 칸이면 위에 그려진 것 먼저(z 큰 쪽, 같으면 id 큰 쪽 = topSnapped와 같음)
func placedList(cards []supervisordb.Card) []board.Placed {
	sorted := slices.Clone(cards)
	slices.SortFunc(sorted, func(a, b supervisordb.Card) int {
		return cmp.Or(cmp.Compare(b.Z, a.Z), cmp.Compare(b.ID, a.ID))
	})
	out := make([]board.Placed, 0, len(sorted))
	for _, card := range sorted {
		out = append(out, board.Placed{ID: card.ID, Slot: card.SnapSlot.String})
	}
	return out
}

// arrangeZone: plan대로 구역 z의 방향·맞춘 카드의 칸을 바꾸고 card를 plan.Slot에 맞춘다 — 머물러 맞추기(snapCard)·던지기(flingCard) 공통.
// cards = 탁자의 카드(탁자 행을 잠근 뒤 읽은 것). 이웃 카드는 그 구역의 조작 자격으로 같이 옮긴다(경계선 끌기 splitZone과 같음).
// 반환 = 맞춘 카드, 같이 바뀐 다른 카드, card가 바뀌었는지. ZONES:CHANGE·이웃 터미널 구독은 여기서 걸고, CARDS:CHANGE는 부른 쪽이 card와 묶어 한 번에 보낸다
//
// 순서 의존: 탁자 행(lockBoard)을 잡은 채 부른다 — 구역의 방향·경계선과 맞춘 카드의 칸을 한 번에 바꾸므로,
// 자리를 바꾸는 다른 요청(placeCard·moveCards·swapCards·splitZone·patchZone)과 탁자 행에서 한 줄로 서야 한다
func (r *supervisorRouter) arrangeZone(c echo.Context, b supervisordb.Board, acc boardAccess, z supervisordb.Zone, card supervisordb.Card, cards []supervisordb.Card, plan board.FlingPlan) (supervisordb.Card, []supervisordb.Card, bool) {
	q, ctx := TxQueries(c), c.Request().Context()
	zone := pgtype.Int8{Int64: z.ID, Valid: true}
	others := snappedIn(cards, z.ID, card.ID)
	slotOf := make(map[int64]string, len(others)) // 배치 뒤 그 구역에 남는 다른 카드의 칸
	for _, o := range others {
		slotOf[o.ID] = o.SnapSlot.String
	}
	for _, m := range plan.Moves {
		slotOf[m.ID] = m.Slot
	}
	for _, id := range plan.Free {
		delete(slotOf, id)
	}
	delete(slotOf, plan.Out)
	fit := []board.Snapped{{Slot: plan.Slot, Min: cardKind(card).Min}}
	for _, o := range others {
		if slot, ok := slotOf[o.ID]; ok {
			if !board.SlotIn(plan.Dir, slot) { // 규칙이 지키는 불변식: 구역의 맞춘 카드는 늘 그 방향의 칸
				panic(web.Err(500, "구역 방향 %s에 없는 칸 %s", plan.Dir, slot))
			}
			fit = append(fit, board.Snapped{Slot: slot, Min: cardKind(o).Min})
		}
	}
	old := zoneSplit(z)
	split, ok := old.Turned(plan.Dir).Clamp(zoneRect(z), fit)
	if !ok {
		panic(web.Err(400, "구역이 좁아 여기에 맞출 수 없습니다"))
	}
	if split != old {
		var err error
		if z, err = q.SetZoneSplit(ctx, splitParams(z.ID, split)); err != nil {
			panic(web.Err(500, "%v", err))
		}
		AfterCommit(c, func() { r.publishZones(b.Hash, "", []int64{z.ID}) }) // by를 비움: 요청한 탭도 이웃 카드·나눔을 다시 읽게
	}

	var moved []supervisordb.Card
	var procs []procRef
	put := func(o supervisordb.Card, p supervisordb.UpdateCardPlaceParams) {
		p.ID = o.ID
		if !board.ValidPos(int(p.X), int(p.Y)) {
			panic(web.Err(400, "자리가 탁자 범위를 벗어났습니다"))
		}
		if !acc.owner && p.ZoneID != o.ZoneID {
			panic(web.Err(400, "카드를 구역 밖으로 옮길 수 없습니다"))
		}
		n, err := q.UpdateCardPlace(ctx, p)
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		if n.ZoneID != o.ZoneID && n.ProcessUid.Valid { // 터미널 카드가 구역을 드나듦 -> 볼 수 있는 사람이 바뀜
			procs = append(procs, procRef{cardID: n.ID, uid: n.ProcessUid.String})
		}
		moved = append(moved, n)
	}
	free := func(o supervisordb.Card, x, y int32) supervisordb.UpdateCardPlaceParams { // 맞춤을 풀고 맞추기 전 크기로 (x, y)에
		rect := board.Rect{X: int(x), Y: int(y), W: int(o.PreW.Int32), H: int(o.PreH.Int32)}
		return supervisordb.UpdateCardPlaceParams{X: x, Y: y, W: o.PreW.Int32, H: o.PreH.Int32, ZoneID: zoneOf(loadZones(c, b.ID), rect)}
	}
	for _, o := range others {
		switch slot, stays := slotOf[o.ID]; {
		case stays:
			rect := board.SlotRect(zoneRect(z), split, slot)
			if slot == o.SnapSlot.String && rect == cardRect(o) {
				continue
			}
			put(o, supervisordb.UpdateCardPlaceParams{X: int32(rect.X), Y: int32(rect.Y), W: int32(rect.W), H: int32(rect.H),
				ZoneID: o.ZoneID, SnapSlot: pgtype.Text{String: slot, Valid: true}, PreW: o.PreW, PreH: o.PreH})
		case o.ID == plan.Out:
			put(o, r.asideParams(c, b, card, o, cards, free))
		default: // 다시 나눌 때 칸이 모자람: 제자리에서 맞추기 전 크기로(구역 안으로 밀어 넣음)
			in, _ := board.PushIn(board.Rect{X: int(o.X), Y: int(o.Y), W: int(o.PreW.Int32), H: int(o.PreH.Int32)}, zoneRect(z), zoneRect(z))
			put(o, free(o, int32(in.X), int32(in.Y)))
		}
	}
	if len(procs) > 0 {
		AfterCommit(c, func() { r.reconcileProcCards(procs) })
	}

	rect := board.SlotRect(zoneRect(z), split, plan.Slot)
	if card.ZoneID == zone && card.SnapSlot.String == plan.Slot && cardRect(card) == rect {
		return card, moved, false
	}
	pre := board.Size{W: int(card.W), H: int(card.H)}
	if card.SnapSlot.Valid { // 맞춘 채 다른 칸으로: 맞추기 전 크기는 처음 것
		pre = board.Size{W: int(card.PreW.Int32), H: int(card.PreH.Int32)}
	} else if card.AreaKey.Valid { // 위치 영역의 칸에서 구역으로: 영역에 놓기 전 크기를 넘겨받음(FL-6a)
		pre = board.Size{W: int(card.AreaPreW.Int32), H: int(card.AreaPreH.Int32)}
	}
	card, err := q.UpdateCardPlace(ctx, supervisordb.UpdateCardPlaceParams{
		ID: card.ID, X: int32(rect.X), Y: int32(rect.Y), W: int32(rect.W), H: int32(rect.H), ZoneID: zone,
		SnapSlot: pgtype.Text{String: plan.Slot, Valid: true},
		PreW:     pgtype.Int4{Int32: int32(pre.W), Valid: true}, PreH: pgtype.Int4{Int32: int32(pre.H), Valid: true},
	})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return card, moved, true
}

// asideParams: 맞바꿈으로 밀려난 카드 out이 갈 자리 = 던진 카드 thrown이 떠난 자리(FL-Q14(맞바꿀 때 밀려난 카드)).
// thrown이 다른 구역의 칸에 맞춰져 있었으면 그 칸으로(좁아서 안 들어가면 아래로), 아니면 thrown이 있던 자리에 맞추기 전 크기로.
// 같은 구역의 칸에서 던진 경우는 규칙(board.Fling)이 Moves로 이미 처리한다
func (r *supervisorRouter) asideParams(c echo.Context, b supervisordb.Board, thrown, out supervisordb.Card, cards []supervisordb.Card,
	free func(supervisordb.Card, int32, int32) supervisordb.UpdateCardPlaceParams) supervisordb.UpdateCardPlaceParams {
	if from, ok := findZone(loadZones(c, b.ID), thrown.ZoneID); ok && thrown.SnapSlot.Valid && thrown.ZoneID != out.ZoneID {
		rest := snappedIn(cards, from.ID, thrown.ID)
		fit := append(snappedList(rest), board.Snapped{Slot: thrown.SnapSlot.String, Min: cardKind(out).Min})
		if split, ok := zoneSplit(from).Clamp(zoneRect(from), fit); ok {
			if split != zoneSplit(from) {
				from = r.setZoneSplit(c, b, from, split, rest, "")
			}
			rect := board.SlotRect(zoneRect(from), split, thrown.SnapSlot.String)
			return supervisordb.UpdateCardPlaceParams{X: int32(rect.X), Y: int32(rect.Y), W: int32(rect.W), H: int32(rect.H),
				ZoneID: thrown.ZoneID, SnapSlot: thrown.SnapSlot, PreW: out.PreW, PreH: out.PreH}
		}
	}
	return free(out, thrown.X, thrown.Y)
}

type cardFlingRequest struct {
	ZoneID int64  `json:"zoneId"`
	Side   string `json:"side" validate:"required,oneof=l r t b"` // 맞출 1/2 쪽(안에서 던짐 = 진행 방향, 밖에서 = 들어간 벽)
	Tilt   int    `json:"tilt" validate:"min=-1,max=1"`           // 던진 방향 기울기: -1 = 위·왼쪽, +1 = 아래·오른쪽, 0 = 거의 없음
}

type cardFlingResponse struct {
	Cards []cardResponse `json:"cards"` // 던진 카드(맨 앞) + 같이 바뀐 카드
	Zone  zoneResponse   `json:"zone"`  // 나눔이 바뀐 뒤의 구역
}

// POST /cards/:id/fling {zoneId, side, tilt} — 던져 맞추기(FL, vault REF-fling.md): 카드를 구역의 side 쪽 1/2로 던진다.
// 빈 1/2 = 그 칸 / 1/2이 차 있음 = 둘 다 1/4 / 1/4 둘 다 참 = 맞바꿈 / 다른 방향으로 나뉜 구역 = 다시 나눔(규칙 = board.Fling).
// 자격은 맞춤(snapCard)과 같음: 조작 이상, 방문자는 카드가 놓인 구역 안에서만. 던진 카드는 맨 앞으로
func (r *supervisorRouter) flingCard(c echo.Context) error {
	sess := r.requireSession(c)
	card, b, acc := requireCard(c, sess.Data.ID, paramID(c), supervisordb.PermOperate)
	body := bindBody[cardFlingRequest](c)
	q, ctx := TxQueries(c), c.Request().Context()

	// 순서 의존: 탁자 행 -> 카드 행(placeCard와 같음)
	lockBoard(c, b.ID)
	card = lockCard(c, card.ID)
	relevel(c, &acc, sess.Data.ID, b, card, supervisordb.PermOperate)

	from := card.ZoneID
	z, cards := snapTarget(c, b, acc, card, body.ZoneID)
	prev := ""
	if card.SnapSlot.Valid && card.ZoneID.Valid && card.ZoneID.Int64 == z.ID {
		prev = card.SnapSlot.String
	}
	plan := board.Fling(z.SplitDir, placedList(snappedIn(cards, z.ID, card.ID)), body.Side, body.Tilt, prev)
	card, moved, changed := r.arrangeZone(c, b, acc, z, card, cards, plan)
	top, err := q.MaxCardZ(ctx, b.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if card.Z < top {
		if card, err = q.RaiseCard(ctx, card.ID); err != nil {
			panic(web.Err(500, "%v", err))
		}
		changed = true
	}
	ids := cardIDs(moved)
	if changed {
		ids = append(ids, card.ID)
	}
	if len(ids) > 0 {
		r.publishCardsAfterCommit(c, b.Hash, ids...)
	}
	if card.ZoneID != from && card.ProcessUid.Valid {
		ref := procRef{cardID: card.ID, uid: card.ProcessUid.String}
		AfterCommit(c, func() { r.reconcileProcCards([]procRef{ref}) })
	}
	z, _ = findZone(loadZones(c, b.ID), pgtype.Int8{Int64: z.ID, Valid: true}) // 나눔이 바뀐 뒤 값
	// FL-B1: 같이 바뀐 이웃 중 요청한 사람이 볼 수 있는 카드만 응답에(방문자가 못 보는 카드의 자리·경로가 새지 않게)
	seen := []supervisordb.Card{card}
	for _, m := range moved {
		if acc.cardLevel(m) > 0 {
			seen = append(seen, m)
		}
	}
	return c.JSON(http.StatusOK, cardFlingResponse{
		Cards: cardViews(c, sess.Data.ID, b, acc, seen),
		Zone:  zoneResponses(c, acc, []supervisordb.Zone{z})[0],
	})
}

type cardSwapRequest struct {
	With int64 `json:"with"`
}

// POST /cards/:id/swap {with} — 구역 칸에 맞춘 카드 둘의 칸을 맞바꾼다(작업N(맞춘 카드끼리 자리 바꾸기)). :id = 끄는 카드 A, with = B.
// 둘 다 조작 이상·같은 구역·다른 칸(NQ3(둘 다 맞춘 카드)), B는 그 칸 맨 위 맞춘 카드(NQ4(겹친 칸), 아니면 409).
// 칸이 종류 최소보다 좁으면 경계선을 옮기고 그래도 안 되면 400(NQ2(크기 다른 칸)). 맞추기 전 크기는 각자 그대로, A만 맨 앞으로
func (r *supervisorRouter) swapCards(c echo.Context) error {
	sess := r.requireSession(c)
	userID := sess.Data.ID
	ca, b, acc := requireCard(c, userID, paramID(c), supervisordb.PermOperate)
	body := bindBody[cardSwapRequest](c)
	if body.With == 0 {
		panic(web.Err(400, "바꿀 카드가 없습니다"))
	}
	if body.With == ca.ID {
		panic(web.Err(400, "같은 카드와는 바꿀 수 없습니다"))
	}
	cb, bb, _ := requireCard(c, userID, body.With, supervisordb.PermOperate)
	if bb.ID != b.ID {
		panic(web.Err(400, "같은 구역의 카드끼리만 바꿀 수 있습니다"))
	}
	q, ctx := TxQueries(c), c.Request().Context()

	// 순서 의존: 탁자 행 -> 카드 행 둘을 id 오름차순으로(moveCards와 같음).
	// 두 카드를 잠그는 요청(바꾸기·같이 옮기기)이 서로 다른 순서로 잠그면 서로의 행을 기다리며 교착된다
	lockBoard(c, b.ID)
	locked := map[int64]supervisordb.Card{}
	for _, id := range []int64{min(ca.ID, cb.ID), max(ca.ID, cb.ID)} {
		card := lockCard(c, id)
		if card.BoardID != b.ID { // 읽은 뒤 잠그기 전에 다른 탁자로 갔음
			panic(web.Err(404, "카드를 찾을 수 없습니다"))
		}
		locked[id] = card
	}
	ca, cb = locked[ca.ID], locked[cb.ID]
	refreshAccess(c, &acc, userID, b) // relevel과 같은 이유, 한 번만 읽고 두 카드의 단계를 봄
	checkPerm(acc.cardLevel(ca), supervisordb.PermOperate, "카드를 찾을 수 없습니다")
	checkPerm(acc.cardLevel(cb), supervisordb.PermOperate, "카드를 찾을 수 없습니다")

	if !ca.SnapSlot.Valid || !cb.SnapSlot.Valid {
		panic(web.Err(400, "맞춘 카드끼리만 바꿀 수 있습니다"))
	}
	if ca.ZoneID != cb.ZoneID {
		panic(web.Err(400, "같은 구역의 카드끼리만 바꿀 수 있습니다"))
	}
	if ca.SnapSlot.String == cb.SnapSlot.String {
		panic(web.Err(400, "같은 칸의 카드와는 바꿀 수 없습니다"))
	}
	z, ok := findZone(loadZones(c, b.ID), ca.ZoneID)
	if !ok {
		panic(web.Err(404, "구역을 찾을 수 없습니다"))
	}
	cards, err := q.ListCards(ctx, b.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if top := topSnapped(cards, z.ID, cb.SnapSlot.String); top != cb.ID {
		panic(web.Err(409, "바꿀 카드가 바뀌었습니다"))
	}
	rest := slices.DeleteFunc(snappedIn(cards, z.ID, ca.ID), func(x supervisordb.Card) bool { return x.ID == cb.ID })
	slotA, slotB := ca.SnapSlot, cb.SnapSlot
	split, ok := zoneSplit(z).Clamp(zoneRect(z), append(snappedList(rest),
		board.Snapped{Slot: slotB.String, Min: cardKind(ca).Min}, board.Snapped{Slot: slotA.String, Min: cardKind(cb).Min}))
	if !ok {
		panic(web.Err(400, "구역이 좁아 바꿀 수 없습니다"))
	}
	if split != zoneSplit(z) {
		z = r.setZoneSplit(c, b, z, split, rest, "") // snapCard와 같음: 요청 탭도 이웃 카드·비율을 다시 읽게
	}
	ca = putInSlot(c, ca, z, split, slotB)
	cb = putInSlot(c, cb, z, split, slotA)
	top, err := q.MaxCardZ(ctx, b.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if ca.Z < top {
		if ca, err = q.RaiseCard(ctx, ca.ID); err != nil {
			panic(web.Err(500, "%v", err))
		}
	}
	r.publishCardsAfterCommit(c, b.Hash, ca.ID, cb.ID)
	return c.JSON(http.StatusOK, cardMoveResponse{Cards: cardViews(c, userID, b, acc, []supervisordb.Card{ca, cb})})
}

// topSnapped: 그 구역 그 칸에 맞춘 카드 중 맨 위(z 최대, 같으면 id 큰 쪽 = 화면에서 나중에 그림). 없으면 0
func topSnapped(cards []supervisordb.Card, zoneID int64, slot string) int64 {
	var top supervisordb.Card
	for _, card := range snappedIn(cards, zoneID, 0) {
		if card.SnapSlot.String == slot && (top.ID == 0 || card.Z > top.Z || (card.Z == top.Z && card.ID > top.ID)) {
			top = card
		}
	}
	return top.ID
}

// putInSlot: 맞춘 카드를 그 칸 자리·크기로(구역·맞추기 전 크기는 그대로)
func putInSlot(c echo.Context, card supervisordb.Card, z supervisordb.Zone, split board.Split, slot pgtype.Text) supervisordb.Card {
	rect := board.SlotRect(zoneRect(z), split, slot.String)
	card, err := TxQueries(c).UpdateCardPlace(c.Request().Context(), supervisordb.UpdateCardPlaceParams{
		ID: card.ID, X: int32(rect.X), Y: int32(rect.Y), W: int32(rect.W), H: int32(rect.H),
		ZoneID: card.ZoneID, SnapSlot: slot, PreW: card.PreW, PreH: card.PreH,
	})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return card
}

// PUT /cards/:id/name {name} — 카드 이름은 탁자 주인만(이름-Q1(누가)). 방문자에게도 같은 이름이 보임(카드에 저장)
func (r *supervisorRouter) nameCard(c echo.Context) error {
	sess := r.requireSession(c)
	card, b, acc := requireCard(c, sess.Data.ID, paramID(c), supervisordb.PermView)
	if !acc.owner {
		panic(web.Err(403, "카드 이름은 탁자 주인만 바꿀 수 있습니다"))
	}
	body := bindBody[cardNameRequest](c)
	name := pgtype.Text{String: strings.TrimSpace(body.Name)}
	name.Valid = name.String != ""
	card = lockCard(c, card.ID)
	if card.Name == name {
		return c.JSON(http.StatusOK, cardView(c, sess.Data.ID, b, acc, card)) // 같은 값이면 rev·신호 없음
	}
	card, err := TxQueries(c).SetCardName(c.Request().Context(), supervisordb.SetCardNameParams{ID: card.ID, Name: name})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	r.publishCardsAfterCommit(c, b.Hash, card.ID)
	return c.JSON(http.StatusOK, cardView(c, sess.Data.ID, b, acc, card))
}

// POST /cards/:id/registered {mainKey} — 장비 등록 카드를 같은 자리의 장비 상세 카드로 바꾼다(탁자 주인만, 자리·크기·부모·구역 그대로)
func (r *supervisorRouter) registeredCard(c echo.Context) error {
	sess := r.requireSession(c)
	card, b, acc := requireCard(c, sess.Data.ID, paramID(c), supervisordb.PermView)
	if !acc.owner {
		panic(web.Err(404, "카드를 찾을 수 없습니다"))
	}
	body := bindBody[cardRegisteredRequest](c)
	if card.Kind != board.KindDevNew {
		panic(web.Err(400, "장비 등록 카드가 아닙니다"))
	}
	if err := board.Check(board.KindDevInfo, board.Refs{Instance: &body.MainKey}); err != nil {
		panic(web.Err(400, "%v", err))
	}
	// 순서 의존: 탁자 행 -> 카드 행(closeCard와 같은 순서). 잠근 뒤 종류를 다시 본다 — 다른 탭이 먼저 바꿨을 수 있음
	lockBoard(c, b.ID)
	card = lockCard(c, card.ID)
	if card.Kind != board.KindDevNew {
		panic(web.Err(400, "장비 등록 카드가 아닙니다"))
	}
	requireOwnDevice(c, b.OwnerUserID, body.MainKey)
	card, err := TxQueries(c).SetCardDevInfo(c.Request().Context(), supervisordb.SetCardDevInfoParams{ID: card.ID, MainKey: body.MainKey})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	r.publishCardsAfterCommit(c, b.Hash, card.ID)
	return c.JSON(http.StatusOK, cardView(c, sess.Data.ID, b, acc, card))
}

// folderEntry: 폴더 카드의 이동 기록 항목 — 노드 id 글자, "" = 루트 목록
func folderEntry(nodeID pgtype.Int8) string {
	if !nodeID.Valid {
		return ""
	}
	return strconv.FormatInt(nodeID.Int64, 10)
}

func folderEntryID(entry string) (pgtype.Int8, bool) {
	if entry == "" {
		return pgtype.Int8{}, true
	}
	id, err := strconv.ParseInt(entry, 10, 64)
	return pgtype.Int8{Int64: id, Valid: err == nil}, err == nil
}

// folderEntryAlive: 기록에 남은 폴더가 아직 있는지(그 사이 지워졌을 수 있음)
func folderEntryAlive(c echo.Context, ownerID int64, entry string) bool {
	id, ok := folderEntryID(entry)
	if !ok {
		return false
	}
	if !id.Valid {
		return true
	}
	n, err := TxQueries(c).GetNode(c.Request().Context(), supervisordb.GetNodeParams{ID: id.Int64, OwnerUserID: ownerID})
	return err == nil && n.Kind == supervisordb.NodeKindFolder
}

// dropDead: 기록 끝(지금 자리에서 가장 가까운 쪽)의 지워진 폴더를 버린다
func dropDead(list []string, alive func(string) bool) []string {
	for len(list) > 0 && !alive(list[len(list)-1]) {
		list = list[:len(list)-1]
	}
	return list
}

// POST /cards/:id/go — 카드 안 이동. 경로·이동 기록은 카드에 하나라 모두의 화면이 같이 바뀐다(구역-12(카드 안 경로는 함께)·약속-Q3(이동 기록도 함께)).
// 조작 이상(구역-13(보기는 구경만)). 주인이 이동하면 공유 뿌리도 그 자리로 옮겨지고, 방문자는 뿌리 아래에서만 이동한다(구역-14·구역-15)
func (r *supervisorRouter) goCard(c echo.Context) error {
	sess := r.requireSession(c)
	card, b, acc := requireCard(c, sess.Data.ID, paramID(c), supervisordb.PermOperate)
	body := bindBody[cardGoRequest](c)
	kind := cardKind(card)
	if !kind.HasHistory {
		panic(web.Err(400, "안에서 이동할 수 없는 카드입니다"))
	}
	// 순서 의존: 탁자 행 -> 카드 행 -> 노드 행(node_id FK 확인). 노드 삭제는 노드 행 -> 카드 행(FK로 지움) 순서라,
	// 둘 다 탁자 행을 먼저 잠가 한 줄로 세우지 않으면 서로 기다리다 멈춘다(deadlock)
	lockBoard(c, b.ID)
	card = lockCard(c, card.ID) // 기록은 읽고 고쳐 쓰므로 잠근 뒤 지금 값으로
	relevel(c, &acc, sess.Data.ID, b, card, supervisordb.PermOperate)
	isFolder := kind.NodeRoot

	var hist board.History
	_ = json.Unmarshal(card.State, &hist) // 모양이 틀리면 빈 기록으로
	cur := card.Path.String
	alive := func(string) bool { return true }
	if isFolder {
		cur = folderEntry(card.NodeID)
		alive = func(e string) bool { return folderEntryAlive(c, b.OwnerUserID, e) }
	}
	// requireInRoot: 방문자가 갈 곳은 공유 뿌리 아래여야 한다. 폴더 카드의 루트 목록("")은 뿌리 밖
	requireInRoot := func(to string) {
		if acc.owner {
			return
		}
		ok := false
		if isFolder {
			id, valid := folderEntryID(to)
			ok = valid && id.Valid && card.RootNodeID.Valid && nodeUnder(c, id.Int64, card.RootNodeID.Int64)
		} else {
			ok = card.RootPath.Valid && board.PathUnder(card.RootPath.String, to)
		}
		if !ok {
			panic(web.Err(403, "공유된 범위 밖으로는 갈 수 없습니다"))
		}
	}

	var to string
	switch {
	case body.Step != "":
		if body.NodeID != nil || body.Root || body.Path != nil {
			panic(web.Err(400, "갈 곳이 올바르지 않습니다")) // 뒤로·앞으로와 갈 곳을 같이 줌
		}
		var ok bool
		if body.Step == "back" {
			hist.Back = dropDead(hist.Back, alive)
			hist, to, ok = hist.StepBack(cur)
		} else {
			hist.Fwd = dropDead(hist.Fwd, alive)
			hist, to, ok = hist.StepFwd(cur)
		}
		if !ok {
			panic(web.Err(400, "더 갈 곳이 없습니다"))
		}
		requireInRoot(to) // 뿌리 밖 기록은 방문자가 못 간다(기록은 그대로 둠 — 주인의 뒤로 기록을 방문자가 지우지 않게)
	case isFolder && body.Path == nil && (body.Root != (body.NodeID != nil)):
		if body.NodeID != nil {
			requireOwnFolder(c, b.OwnerUserID, *body.NodeID)
			to = strconv.FormatInt(*body.NodeID, 10)
		}
		requireInRoot(to)
		if to == cur {
			return c.JSON(http.StatusOK, cardView(c, sess.Data.ID, b, acc, card))
		}
		hist = hist.Push(cur)
	case !isFolder && body.Path != nil && body.NodeID == nil && !body.Root:
		requireCardPath(*body.Path)
		to = *body.Path
		requireInRoot(to)
		if to == cur {
			return c.JSON(http.StatusOK, cardView(c, sess.Data.ID, b, acc, card))
		}
		hist = hist.Push(cur)
	default:
		panic(web.Err(400, "갈 곳이 올바르지 않습니다"))
	}

	nodeID, path := card.NodeID, card.Path
	if isFolder {
		nodeID, _ = folderEntryID(to)
	} else {
		path = pgtype.Text{String: to, Valid: true}
	}
	rootNode, rootPath := card.RootNodeID, card.RootPath
	if acc.owner {
		rootNode, rootPath = cardRoots(kind, nodeID, path)
	}
	state, err := json.Marshal(hist)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	card, err = TxQueries(c).UpdateCardNav(c.Request().Context(), supervisordb.UpdateCardNavParams{
		ID: card.ID, NodeID: nodeID, Path: path, RootNodeID: rootNode, RootPath: rootPath, State: state,
	})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	r.publishCardsAfterCommit(c, b.Hash, card.ID)
	return c.JSON(http.StatusOK, cardView(c, sess.Data.ID, b, acc, card))
}

// DELETE /cards/:id — 닫기. 자식 카드의 부모를 닫는 카드의 부모로 올린다. 조작 이상이면 모두에게 닫힘(구역-19(닫으면 모두에게 닫힘))
func (r *supervisorRouter) closeCard(c echo.Context) error {
	sess := r.requireSession(c)
	card, b, acc := requireCard(c, sess.Data.ID, paramID(c), supervisordb.PermView)
	kind := cardKind(card)
	if kind.Fixed {
		panic(web.Err(400, "닫을 수 없는 카드입니다"))
	}
	if kind.HoldsProc {
		return r.closeProcCard(c, sess.Data.ID, card, b, acc) // 각자 닫음 = 보기 단계도 자기 화면에서는 치움
	}
	checkPerm(acc.cardLevel(card), supervisordb.PermOperate, "카드를 찾을 수 없습니다") // 닫으면 모두에게 닫힘 = 조작 이상(구역-19)
	q, ctx := TxQueries(c), c.Request().Context()

	// 순서 의존: 탁자 행을 잠가 "이 카드를 부모로 여는" 요청과 한 줄로 세운다. 안 잠그면 새 자식이 올릴 대상에서 빠져
	// 부모가 조부모로 안 올라가고 끊긴다(FK SET NULL)
	lockBoard(c, b.ID)
	card = lockCard(c, card.ID)
	relevel(c, &acc, sess.Data.ID, b, card, supervisordb.PermOperate)
	raised, err := q.RaiseChildren(ctx, supervisordb.RaiseChildrenParams{Closing: int8Ptr(&card.ID), NewParent: card.ParentID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if err := q.DeleteCard(ctx, card.ID); err != nil {
		panic(web.Err(500, "%v", err))
	}
	if raised == nil {
		raised = []int64{}
	}
	r.publishCardsAfterCommit(c, b.Hash, append([]int64{card.ID}, raised...)...)
	return c.JSON(http.StatusOK, cardCloseResponse{ID: card.ID, Raised: raised})
}

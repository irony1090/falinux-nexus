package router

import (
	"errors"
	"net/http"
	"slices"
	"strings"

	"nexus/internal/protocol"
	"nexus/internal/supervisor/board"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/labstack/echo/v4"
)

// 탁자(boards) API·바뀜 신호·구독 — S1(탁자 저장), REF-react-rework-s1.md. 카드 API = card.go

const (
	// 신호만 보내고 받은 쪽이 다시 읽는다(서버-6(실시간 알림 범위)) — 값을 실으면 받는 사람마다 볼 수 있는지 걸러야 해서
	msgBoardsChange protocol.MsgType = "BOARDS:CHANGE" // sup→browser, USER 토픽: 탁자 목록이 바뀜 -> GET /boards
	msgCardsChange  protocol.MsgType = "CARDS:CHANGE"  // sup→browser, BOARD 토픽: 카드가 바뀜 -> GET /cards/:id(404 = 지움)

	boardNameMax = 64
	boardMax     = 50 // 계정마다 탁자 수
)

// boardsChangeEvent·cardsChangeEvent: By = 바꾼 탭(그 탭은 응답으로 이미 받아 건너뜀)
type boardsChangeEvent struct {
	By string `json:"by,omitempty"`
}

type cardsChangeEvent struct {
	Hash string  `json:"hash"`
	IDs  []int64 `json:"ids"`
	By   string  `json:"by,omitempty"`
}

// boardTopic: 탁자 하나의 카드 신호 토픽. 구독 = TAB:VIEW(viewBoard)
func boardTopic(hash string) string { return "BOARD:" + hash }

func (r *supervisorRouter) mountBoards(e *echo.Group) {
	g := e.Group("/boards")
	g.GET("", r.listBoards)
	g.GET("/shared", r.listSharedBoards)
	g.POST("", r.createBoard)
	g.POST("/order", r.orderBoards)
	g.GET("/:hash", r.readBoard)
	g.PATCH("/:hash", r.renameBoard)
	g.DELETE("/:hash", r.deleteBoard)
	g.POST("/:hash/cards", r.openCard)
	g.POST("/:hash/cards/move", r.moveCards)
	g.POST("/:hash/cards/area", r.areaCards)

	c := e.Group("/cards")
	c.GET("/:id", r.readCard)
	c.PATCH("/:id", r.placeCard)
	c.PUT("/:id/name", r.nameCard)
	c.PUT("/:id/agent", r.setCardAgent)     // agentApi.go
	c.GET("/:id/agent/log", r.cardAgentLog) // agentApi.go
	c.POST("/:id/go", r.goCard)
	c.POST("/:id/swap", r.swapCards)
	c.POST("/:id/fling", r.flingCard)
	c.POST("/:id/show", r.showCard)
	c.POST("/:id/registered", r.registeredCard)
	c.DELETE("/:id", r.closeCard)
}

type boardResponse struct {
	ID        int64  `json:"id"`
	Hash      string `json:"hash"`
	Name      string `json:"name"`
	Ord       int32  `json:"ord"`
	IsDefault bool   `json:"isDefault"`
}

type boardReadResponse struct {
	Board boardResponse  `json:"board"`
	Cards []cardResponse `json:"cards"`
	Zones []zoneResponse `json:"zones"`
}

// zoneResponse: level = 요청한 사람의 단계(주인 40), members = 주인에게만(zone.go zoneResponses)
type zoneResponse struct {
	ID       int64                `json:"id"`
	Name     string               `json:"name"`
	X        int32                `json:"x"`
	Y        int32                `json:"y"`
	W        int32                `json:"w"`
	H        int32                `json:"h"`
	Level    int16                `json:"level"`
	SplitDir string               `json:"splitDir"` // 먼저 나누는 방향: col = 좌우(splitX·Yl·Yr), row = 위아래(splitY·Xt·Xb) — FL-1(칸 구조 확장)
	SplitX   float64              `json:"splitX"`   // 경계선 비율(맞춘 카드의 칸 계산, board.SlotRect)
	SplitYL  float64              `json:"splitYl"`
	SplitYR  float64              `json:"splitYr"`
	SplitY   float64              `json:"splitY"`
	SplitXT  float64              `json:"splitXt"`
	SplitXB  float64              `json:"splitXb"`
	Members  []zoneMemberResponse `json:"members,omitzero"` // nil(방문자)만 뺌, 빈 목록은 []
}

// sharedBoardResponse: 나를 넣은 탁자(구역-2(상대방이 내 탁자로 옴))
type sharedBoardResponse struct {
	Hash          string `json:"hash"`
	Name          string `json:"name"`
	IsDefault     bool   `json:"isDefault"`
	OwnerID       int64  `json:"ownerId"`
	OwnerNickname string `json:"ownerNickname"`
}

type boardNameRequest struct {
	Name string `json:"name" validate:"max=64"`
}

type boardOrderRequest struct {
	Hashes []string `json:"hashes" validate:"required"`
}

func newBoardResponse(b supervisordb.Board) boardResponse {
	return boardResponse{ID: b.ID, Hash: b.Hash, Name: b.Name, Ord: b.Ord, IsDefault: b.IsDefault}
}

func newBoardResponses(rows []supervisordb.Board) []boardResponse {
	out := make([]boardResponse, 0, len(rows))
	for _, b := range rows {
		out = append(out, newBoardResponse(b))
	}
	return out
}

func newBoardHash() string { return strings.ReplaceAll(uuid.NewString(), "-", "")[:12] }

// requireBoard: 탁자 인가 — 주인이거나 그 탁자의 구역에 든 사람(방문자). 그 밖은 없는 것과 같게 404.
// 주인만 하는 일은 뒤에 requireOwner를 부른다(zone.go)
func requireBoard(c echo.Context, userID int64, hash string) (supervisordb.Board, boardAccess) {
	b, err := TxQueries(c).GetBoardByHash(c.Request().Context(), hash)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if err != nil {
		panic(web.Err(404, "탁자를 찾을 수 없습니다"))
	}
	acc, err := loadBoardAccess(c.Request().Context(), TxQueries(c), userID, b)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if !acc.owner && len(acc.zones) == 0 {
		panic(web.Err(404, "탁자를 찾을 수 없습니다"))
	}
	return b, acc
}

// requireOwnBoard: 주인만 하는 탁자 일(이름·지우기)
func requireOwnBoard(c echo.Context, userID int64, hash string) supervisordb.Board {
	b, _ := requireBoard(c, userID, hash)
	requireOwner(c, userID, b, "탁자를 찾을 수 없습니다")
	return b
}

// lockBoard: 그 탁자의 카드 넣기·닫기·맨 앞으로를 한 줄로 세운다. 잠금 순서 = 탁자 행 -> 카드 행(boards.sql)
func lockBoard(c echo.Context, id int64) {
	if _, err := TxQueries(c).LockBoard(c.Request().Context(), id); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			panic(web.Err(404, "탁자를 찾을 수 없습니다"))
		}
		panic(web.Err(500, "%v", err))
	}
}

// addRootCard: 모음-1(탁자마다 하나·못 닫음) — 탁자를 만들 때 서버가 모아 보기 카드를 한 장 넣는다
func addRootCard(c echo.Context, b supervisordb.Board, userID int64) {
	size := board.Kinds[board.KindRoot].Default
	if _, err := TxQueries(c).CreateCard(c.Request().Context(), supervisordb.CreateCardParams{
		BoardID: b.ID, Kind: board.KindRoot, W: int32(size.W), H: int32(size.H),
		State: []byte(`{}`), CreatedBy: int8Ptr(&userID),
	}); err != nil {
		panic(web.Err(500, "%v", err))
	}
}

// loadBoards: 내 탁자 목록. 하나도 없으면 기본 탁자를 만든다(기본 탁자는 못 지우므로 "없음" = 처음)
func loadBoards(c echo.Context, userID int64) []supervisordb.Board {
	q, ctx := TxQueries(c), c.Request().Context()
	rows, err := q.ListBoards(ctx, userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if len(rows) > 0 {
		return rows
	}
	b, err := q.CreateDefaultBoard(ctx, supervisordb.CreateDefaultBoardParams{OwnerUserID: userID, Hash: newBoardHash()})
	switch {
	case err == nil:
		addRootCard(c, b, userID)
	case !errors.Is(err, pgx.ErrNoRows): // ErrNoRows = 다른 요청이 먼저 만듦
		panic(web.Err(500, "%v", err))
	}
	if rows, err = q.ListBoards(ctx, userID); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return rows
}

func (r *supervisorRouter) publishBoardsAfterCommit(c echo.Context, userID int64) {
	by := c.Request().Header.Get(tabIDHeader)
	AfterCommit(c, func() { r.publishUser(userID, msgBoardsChange, boardsChangeEvent{By: by}) })
}

// GET /boards — 내 탁자 목록
func (r *supervisorRouter) listBoards(c echo.Context) error {
	sess := r.requireSession(c)
	boards := loadBoards(c, sess.Data.ID)
	r.adoptOrphanCards(c, sess.Data.ID)
	return c.JSON(http.StatusOK, newBoardResponses(boards))
}

// POST /boards {name} — 탁자 만들기(모아 보기 카드 한 장과 함께)
func (r *supervisorRouter) createBoard(c echo.Context) error {
	sess := r.requireSession(c)
	userID := sess.Data.ID
	body := bindBody[boardNameRequest](c)
	q, ctx := TxQueries(c), c.Request().Context()

	if len(loadBoards(c, userID)) >= boardMax {
		panic(web.Err(400, "탁자는 %d개까지 만들 수 있습니다", boardMax))
	}
	ord, err := q.MaxBoardOrd(ctx, userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	b, err := q.CreateBoard(ctx, supervisordb.CreateBoardParams{
		OwnerUserID: userID, Hash: newBoardHash(), Name: strings.TrimSpace(body.Name), Ord: ord + 1,
	})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	addRootCard(c, b, userID)
	r.publishBoardsAfterCommit(c, userID)
	return c.JSON(http.StatusCreated, newBoardResponse(b))
}

// PATCH /boards/:hash {name}
func (r *supervisorRouter) renameBoard(c echo.Context) error {
	sess := r.requireSession(c)
	b := requireOwnBoard(c, sess.Data.ID, c.Param("hash"))
	body := bindBody[boardNameRequest](c)
	b, err := TxQueries(c).RenameBoard(c.Request().Context(), supervisordb.RenameBoardParams{ID: b.ID, Name: strings.TrimSpace(body.Name)})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	r.publishBoardsAfterCommit(c, sess.Data.ID)
	return c.JSON(http.StatusOK, newBoardResponse(b))
}

// POST /boards/order {hashes} — 내 탁자 전부를 한 번씩 담은 순서
func (r *supervisorRouter) orderBoards(c echo.Context) error {
	sess := r.requireSession(c)
	userID := sess.Data.ID
	body := bindBody[boardOrderRequest](c)
	rows := loadBoards(c, userID)
	if len(body.Hashes) != len(rows) {
		panic(web.Err(400, "순서가 탁자 목록과 맞지 않습니다"))
	}
	for i, h := range body.Hashes {
		mine := slices.ContainsFunc(rows, func(b supervisordb.Board) bool { return b.Hash == h })
		if !mine || slices.Contains(body.Hashes[:i], h) {
			panic(web.Err(400, "순서가 탁자 목록과 맞지 않습니다"))
		}
		if err := TxQueries(c).SetBoardOrd(c.Request().Context(), supervisordb.SetBoardOrdParams{OwnerUserID: userID, Hash: h, Ord: int32(i + 1)}); err != nil {
			panic(web.Err(500, "%v", err))
		}
	}
	r.publishBoardsAfterCommit(c, userID)
	return c.JSON(http.StatusOK, newBoardResponses(loadBoards(c, userID)))
}

// DELETE /boards/:hash — 카드·구역도 같이 지워진다(FK). 기본 탁자는 거절. 살아 있는 process의 카드는 기본 탁자로 옮긴다
func (r *supervisorRouter) deleteBoard(c echo.Context) error {
	sess := r.requireSession(c)
	b := requireOwnBoard(c, sess.Data.ID, c.Param("hash"))
	if b.IsDefault {
		panic(web.Err(400, "기본 탁자는 지울 수 없습니다"))
	}
	q, ctx := TxQueries(c), c.Request().Context()
	def := defaultBoard(c, b.OwnerUserID)
	// 순서 의존: 탁자 둘을 잠글 때는 id 순서로(LockBoards) — 노드 삭제(주인의 탁자 전부를 id 순서로)와 엇갈리지 않게
	if _, err := q.LockBoards(ctx, []int64{b.ID, def.ID}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	zones := loadZones(c, b.ID)
	members, err := q.ListBoardMemberIDs(ctx, b.ID) // "나를 넣은 탁자" 목록이 바뀔 사람
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	moved := moveLiveProcCards(c, b, def)
	if err := q.DeleteBoard(ctx, b.ID); err != nil {
		panic(web.Err(500, "%v", err))
	}
	r.publishBoardsAfterCommit(c, sess.Data.ID)
	by := c.Request().Header.Get(tabIDHeader)
	AfterCommit(c, func() {
		// 방문자: 구역 신호로 탁자를 다시 읽으면 404 -> 화면에서 치움. 그 뒤 토픽을 비운다
		zoneIDs := make([]int64, 0, len(zones))
		for _, z := range zones {
			zoneIDs = append(zoneIDs, z.ID)
		}
		r.publishZones(b.Hash, by, zoneIDs)
		for _, u := range members {
			r.publishUser(u, msgBoardsChange, boardsChangeEvent{By: by})
		}
		r.dropTopic(boardTopic(b.Hash))
		for _, id := range zoneIDs {
			r.dropTopic(zoneTopic(id))
		}
		ids := make([]int64, 0, len(moved))
		procs := make([]procRef, 0, len(moved))
		for _, card := range moved {
			ids = append(ids, card.ID)
			procs = append(procs, procRef{cardID: card.ID, uid: card.ProcessUid.String})
		}
		r.publishCards(def.Hash, "", ids...) // by를 비운다 — 요청한 탭도 기본 탁자를 보게 되면 다시 읽게
		r.reconcileProcCards(procs)          // 카드가 다른 탁자(다른 구역일 수 있음)로 감 -> 볼 수 있는 사람·크기 주인 후보가 바뀜
	})
	return c.JSON(http.StatusOK, map[string]any{})
}

// GET /boards/shared — 나를 넣은 탁자(구역-2(상대방이 내 탁자로 옴))
func (r *supervisorRouter) listSharedBoards(c echo.Context) error {
	sess := r.requireVisitor(c)
	rows, err := TxQueries(c).ListSharedBoards(c.Request().Context(), sess.Data.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	out := make([]sharedBoardResponse, 0, len(rows))
	for _, row := range rows {
		out = append(out, sharedBoardResponse{Hash: row.Hash, Name: row.Name, IsDefault: row.IsDefault, OwnerID: row.OwnerUserID, OwnerNickname: row.OwnerNickname})
	}
	return c.JSON(http.StatusOK, out)
}

// GET /boards/:hash — 탁자 + 카드 + 구역을 한 번에(처음 열 때·소켓이 다시 붙었을 때).
// 방문자에게는 자기가 든 구역과 그 위 카드만(구역-8(방문자는 자기 구역만))
func (r *supervisorRouter) readBoard(c echo.Context) error {
	sess := r.requireVisitor(c)
	b, acc := requireBoard(c, sess.Data.ID, c.Param("hash"))
	if acc.owner {
		r.adoptOrphanCards(c, sess.Data.ID)
	}
	cards, err := TxQueries(c).ListCards(c.Request().Context(), b.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	seen := cards[:0:0]
	for _, card := range cards {
		if acc.cardLevel(card) > supervisordb.PermBlock {
			seen = append(seen, card)
		}
	}
	return c.JSON(http.StatusOK, boardReadResponse{
		Board: newBoardResponse(b),
		Cards: cardViews(c, sess.Data.ID, b, acc, seen),
		Zones: zoneResponses(c, acc, loadZones(c, b.ID)),
	})
}

// ===== 카드 신호 =====

// publishCards: 카드 id만 알린다 — 주인의 탁자 토픽 + 그 카드가 지금 놓인 구역의 토픽(zone.go publishCardsTo). 커밋 뒤에 부를 것.
// 지워졌거나 구역을 나간 카드는 옛 구역을 직접 줘야 한다(publishCardsTo·publishCardsAfterCommit)
func (r *supervisorRouter) publishCards(hash, by string, ids ...int64) {
	r.publishCardsTo(hash, by, cardZonesNow(ids), ids...)
}

// publishCardsAfterCommit: 요청 트랜잭션용. 받는 구역 = 이 요청이 건드린 카드가 있던 구역(noteZone) + 커밋 뒤 그 카드들이 놓인 구역
func (r *supervisorRouter) publishCardsAfterCommit(c echo.Context, hash string, ids ...int64) {
	by := c.Request().Header.Get(tabIDHeader)
	AfterCommit(c, func() { r.publishCardsTo(hash, by, append(notedZones(c), cardZonesNow(ids)...), ids...) })
}

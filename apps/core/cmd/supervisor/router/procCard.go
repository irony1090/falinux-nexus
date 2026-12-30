package router

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"slices"
	"time"

	"nexus/internal/supervisor/board"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/supervisor/store"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// 프로세스 카드 — S2(프로세스 카드), REF-react-rework-s2.md
// 실행하면 터미널 카드가 같이 생긴다(카드만 만드는 API는 없음). 닫기 = 각자 닫음(card_hides), 볼 수 있는 사람이 모두 치우면 카드 행 삭제

const (
	procCardTimeout = 5 * time.Second
	orphanGrace     = 15 * time.Second // 막 실행한 process는 고아로 안 봄(실행이 카드를 넣는 중)
)

// envDuration: 시험에서 줄여 쓰는 시간 값(env, Go duration 글자 "3s"). 없거나 틀리면 기본값
func envDuration(key string, def time.Duration) time.Duration {
	if d, err := time.ParseDuration(os.Getenv(key)); err == nil && d > 0 {
		return d
	}
	return def
}

// inTx: 요청 밖(실행 뒤 카드 넣기·주기 작업)에서 쓰는 트랜잭션. fn이 nil을 돌려주면 커밋
func inTx(ctx context.Context, fn func(q *supervisordb.Queries) error) error {
	tx := store.GetStorePool().Transaction()
	if err := tx.Begin(ctx); err != nil {
		return err
	}
	q, err := tx.Queries()
	if err == nil {
		err = fn(q)
	}
	if err != nil {
		if rbErr := tx.Rollback(ctx, err); rbErr != nil {
			log.Printf("[tx] rollback 실패: %v (원인: %v)", rbErr, err)
		}
		return err
	}
	return tx.Commit(ctx)
}

func processLive(p supervisordb.Process) bool { return p.Status == "PENDING" || p.Status == "PROCESS" }

// cardAudience: 그 프로세스 카드를 볼 수 있는 사람 = 탁자 주인 + 카드가 놓인 구역의 사람 — 각자 닫음 판정("모두 치웠나")의 기준.
// 초대 링크 손님은 안 셈(손님은 치울 수 없어 셈하면 카드가 안 지워짐, REF-react-rework-s4.md 초대-5)
func cardAudience(ctx context.Context, q *supervisordb.Queries, b supervisordb.Board, card supervisordb.Card) ([]int64, error) {
	out := []int64{b.OwnerUserID}
	if !card.ZoneID.Valid {
		return out, nil
	}
	rows, err := q.ListZoneMembers(ctx, []int64{card.ZoneID.Int64})
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		if !row.InviteID.Valid {
			out = append(out, row.UserID)
		}
	}
	return out, nil
}

// ===== 실행 -> 카드 =====

// execPlace: 실행 요청의 카드 자리 — 실행한 카드가 있는 탁자와 그 카드(카드-가(실행한 카드 옆)). 없으면 기본 탁자
type execPlace struct {
	Hash     string     `json:"hash"`
	ParentID *int64     `json:"parentId"`
	At       *cardPoint `json:"at"`
	View     *cardPoint `json:"view"` // 실행한 사람 화면 가운데(작업D, cardOpenRequest.View와 같음)
}

// execSpot: 실행 전에 확인해 둔 자리. was = 부모 카드가 있던 자리(그 사이 닫혀도 그 근처에 놓음, 카드-라(부모가 닫혔으면)).
// zone = 방문자가 실행했을 때 카드를 놓을 구역(실행한 카드의 구역, 카드-나(방문자가 실행))
type execSpot struct {
	board    supervisordb.Board
	parentID *int64
	was      *board.Rect
	at       *board.Point
	view     *board.Point
	zone     pgtype.Int8
	agent    bool        // 에이전트가 엶 — 구역 밖에만 놓고(셸이 남에게 보이지 않게) 부른 터미널 카드를 부모로 둠(PL6(연결선))
	size     *board.Size // nil = 기본 크기
}

type execCardResponse struct {
	Process processResponse `json:"process"`
	Card    cardResponse    `json:"card"`
}

func defaultBoard(c echo.Context, userID int64) supervisordb.Board {
	for _, b := range loadBoards(c, userID) {
		if b.IsDefault {
			return b
		}
	}
	panic(web.Err(500, "기본 탁자가 없습니다"))
}

// resolveExecPlace: 실행 전에 탁자 인가와 자리를 확인한다 — 틀리면 실행하지 않는다.
// ownerID = 생길 process의 주인(노드·장비 폴더의 주인). 카드는 그 사람의 탁자에만 놓는다(내 탁자의 카드는 내 것만 = 재공유 막음).
// 방문자(조작 이상)는 실행한 카드(parentId)가 있어야 하고, under(그 카드) = 실행 대상이 그 카드의 공유 뿌리 아래여야 한다 —
// 아니면 다른 구역에서 닿은 것을 이 구역 사람들에게 보이게 올리는 셈이 된다.
// fits(그 카드) = 주인에게도 보는 조건(nil = 없음): 요청과 섞일 수 없는 부모면 400(sameFolderRoute)
func resolveExecPlace(c echo.Context, userID, ownerID int64, place *execPlace, under, fits func(parent supervisordb.Card) bool) execSpot {
	if place == nil {
		place = &execPlace{}
	}
	spot, acc := execSpot{}, boardAccess{owner: true}
	if place.Hash == "" {
		if userID != ownerID {
			panic(web.Err(400, "실행한 카드가 놓인 탁자를 알려 주세요"))
		}
		spot.board = defaultBoard(c, userID)
	} else {
		spot.board, acc = requireBoard(c, userID, place.Hash)
	}
	if spot.board.OwnerUserID != ownerID {
		panic(web.Err(400, "이 탁자에 놓을 수 없는 실행입니다"))
	}
	if place.At != nil {
		if !board.ValidPos(place.At.X, place.At.Y) {
			panic(web.Err(400, "자리가 탁자 범위를 벗어났습니다"))
		}
		spot.at = &board.Point{X: place.At.X, Y: place.At.Y}
	}
	spot.view = viewPoint(place.View)
	if place.ParentID == nil {
		if !acc.owner {
			panic(web.Err(403, "방문자는 열려 있는 카드에서만 실행할 수 있습니다"))
		}
		return spot
	}
	// 이 탁자에 없는 카드(이미 닫힘·다른 탁자)는 부모 없이 — 열기 API와 같음. 방문자는 부모가 있어야 한다
	parent, err := TxQueries(c).GetCard(c.Request().Context(), *place.ParentID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if err != nil || parent.BoardID != spot.board.ID {
		if !acc.owner {
			panic(web.Err(404, "카드를 찾을 수 없습니다"))
		}
		return spot
	}
	// 순서 의존: 방문자 단계 검사가 종류 검사보다 먼저(card.go openCard와 같음)
	if !acc.owner {
		checkPerm(acc.cardLevel(parent), supervisordb.PermOperate, "카드를 찾을 수 없습니다")
	}
	if !cardKind(parent).CanParent {
		panic(web.Err(400, "다른 카드를 열 수 없는 카드입니다"))
	}
	if fits != nil && !fits(parent) {
		panic(web.Err(400, "실행한 카드와 folderId가 맞지 않습니다"))
	}
	if !acc.owner {
		if !under(parent) {
			panic(web.Err(403, "공유된 범위 밖입니다"))
		}
		spot.zone = parent.ZoneID
	}
	rect := cardRect(parent)
	spot.parentID, spot.was = place.ParentID, &rect
	return spot
}

// sameFolderRoute: 부모가 장비를 가리키는 카드면 요청과 같은 길이어야 한다 — 폴더 있는 카드 + folderId 0, 폴더 없는 카드 + folderId 있음을
// 섞지 못하게(process의 dir_node_id가 실행한 카드와 어긋나지 않게). 장비 카드가 아닌 부모는 안 본다
func sameFolderRoute(folderID int64) func(parent supervisordb.Card) bool {
	return func(parent supervisordb.Card) bool {
		return !cardKind(parent).PathRoot || parent.NodeID.Valid == (folderID != 0)
	}
}

// dirNode: 장비 실행 process의 dir_node_id — folderID 0(폴더 없는 주인 전용)이면 NULL
func dirNode(folderID int64) pgtype.Int8 {
	return pgtype.Int8{Int64: folderID, Valid: folderID != 0}
}

// spotOnBoard: 그 탁자에서 새 카드가 놓일 자리와 구역(S1 자리 계산). 탁자 행을 잠근 뒤에 부를 것.
// 기준 = at / 부모 카드(지금도 있으면) / was(부모가 있던 자리) / 모아 보기 카드.
// pin = 방문자가 만든 카드가 놓여야 하는 구역 — 그 안으로 밀어 넣는다(크기가 줄 수 있음). 그 사이 구역이 지워졌으면 그냥 놓인 자리의 구역
func spotOnBoard(ctx context.Context, q *supervisordb.Queries, boardID int64, kind board.Kind, size board.Size, parentID *int64, was *board.Rect, at, view *board.Point, pin pgtype.Int8, agent bool) (board.Rect, pgtype.Int8, pgtype.Int8, error) {
	cards, err := q.ListCards(ctx, boardID)
	if err != nil {
		return board.Rect{}, pgtype.Int8{}, pgtype.Int8{}, err
	}
	zones, err := q.ListZones(ctx, boardID)
	if err != nil {
		return board.Rect{}, pgtype.Int8{}, pgtype.Int8{}, err
	}
	anchor := was
	var root *board.Rect
	var parent pgtype.Int8
	others := make([]board.Rect, 0, len(cards))
	for _, card := range cards {
		rect := cardRect(card)
		others = append(others, rect)
		if parentID != nil && card.ID == *parentID && (cardKind(card).CanParent || agent) {
			anchor, parent = &rect, pgtype.Int8{Int64: card.ID, Valid: true}
		}
		if card.Kind == board.KindRoot {
			root = &rect
		}
	}
	if anchor == nil {
		anchor = root
	}
	var p board.Point
	if agent {
		p = board.PlaceClear(size, anchor, append(others, zoneRects(zones)...))
	} else {
		p = board.Place(size, anchor, at, view, others)
	}
	rect := board.Rect{X: p.X, Y: p.Y, W: size.W, H: size.H}
	if z, ok := findZone(zones, pin); ok {
		rect = board.FitZone(rect, kind.Min, zoneRect(z))
	}
	rect.X = min(max(rect.X, -board.MaxCoord), board.MaxCoord)
	rect.Y = min(max(rect.Y, -board.MaxCoord), board.MaxCoord)
	return rect, parent, zoneOf(zones, rect), nil
}

// insertProcCard: process의 터미널 카드를 넣는다. 탁자 행을 잠근 뒤에 부를 것.
// 이미 카드가 있으면(실행과 고아 안전망이 겹침) 그 카드를 돌려준다 — process 1 : 카드 1은 process_uid UNIQUE가 지킨다
func insertProcCard(ctx context.Context, q *supervisordb.Queries, b supervisordb.Board, uid string, spot execSpot, createdBy int64) (supervisordb.Card, error) {
	kind := board.Kinds[board.KindTerminal]
	size := kind.Default
	if spot.size != nil {
		size = *spot.size
	}
	rect, parent, zone, err := spotOnBoard(ctx, q, b.ID, kind, size, spot.parentID, spot.was, spot.at, spot.view, spot.zone, spot.agent)
	if err != nil {
		return supervisordb.Card{}, err
	}
	card, err := q.CreateProcCard(ctx, supervisordb.CreateProcCardParams{
		BoardID: b.ID, Kind: board.KindTerminal, ParentID: parent,
		X: int32(rect.X), Y: int32(rect.Y), W: int32(rect.W), H: int32(rect.H), ZoneID: zone,
		ProcessUid: uid, State: kind.InitState(), CreatedBy: int8Ptr(&createdBy),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return q.GetCardByProcess(ctx, uid)
	}
	return card, err
}

// placeProcCard: 시작한 process의 카드를 자기 트랜잭션으로 넣고 신호를 보낸다.
// 요청 컨텍스트를 안 쓴다 — 브라우저가 응답 전에 끊으면 저장이 취소돼 멀쩡한 process가 종료되므로
func (r *supervisorRouter) placeProcCard(spot execSpot, uid string, userID int64, tabID string) (card supervisordb.Card, b supervisordb.Board, err error) {
	ctx, cancel := context.WithTimeout(context.Background(), procCardTimeout)
	defer cancel()
	b = spot.board
	err = inTx(ctx, func(q *supervisordb.Queries) error {
		at := spot
		if _, err := q.LockBoard(ctx, b.ID); errors.Is(err, pgx.ErrNoRows) {
			// 실행하는 사이 탁자가 지워졌으면 주인의 기본 탁자·모아 보기 카드 주변으로
			if b, err = q.GetDefaultBoard(ctx, b.OwnerUserID); err != nil {
				return err
			}
			if _, err = q.LockBoard(ctx, b.ID); err != nil {
				return err
			}
			at = execSpot{agent: spot.agent, size: spot.size}
		} else if err != nil {
			return err
		}
		var err error
		if card, err = insertProcCard(ctx, q, b, uid, at, userID); err != nil {
			return err
		}
		if card.BoardID != b.ID { // 고아 안전망이 먼저 다른 탁자에 넣음
			b, err = q.GetBoard(ctx, card.BoardID)
		}
		return err
	})
	if err == nil {
		r.publishCards(b.Hash, tabID, card.ID)
		if card.ZoneID.Valid {
			r.subscribeViewers(uid) // 구역 위에 놓임 -> 그 구역 사람도 출력을 받게(실행 때 구독은 카드가 없을 때라 주인뿐)
		}
	}
	return card, b, err
}

// execCard: 시작한 process의 응답 + 터미널 카드. 스크립트 실행·장비 파일 실행·미등록 process 가져오기 공용
func (r *supervisorRouter) execCard(c echo.Context, userID int64, tabID, uid string, perm int16, spot execSpot) execCardResponse {
	card, b, err := r.placeProcCard(spot, uid, userID, tabID)
	if err != nil {
		// 카드를 못 넣으면 실행을 되돌린다 — 보이지도 종료되지도 않는 process를 남기지 않으려고. 종료도 실패하면 고아 안전망이 받는다
		if entry, ok := r.processManager.Get(uid); ok && entry.Inter != nil {
			if kErr := entry.Inter.Kill(true); kErr != nil {
				log.Printf("[process] 카드 저장 실패 후 종료 실패 uid=%s: %v", uid, kErr)
			}
		}
		panic(web.Err(500, "터미널 카드를 넣지 못해 실행을 중단했습니다: %v", err))
	}
	acc, err := loadBoardAccess(c.Request().Context(), TxQueries(c), userID, b)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return execCardResponse{Process: r.execResult(c, userID, tabID, uid, perm), Card: cardView(c, userID, b, acc, card)}
}

// adoptOrphanCards: 고아 안전망(카드-바) — 내 것인데 살아 있고 카드가 없는 process를 기본 탁자에 놓는다.
// 주인이 탁자를 읽을 때 부른다(다른 잠금을 잡기 전에 — 기본 탁자 행을 잠근다)
func (r *supervisorRouter) adoptOrphanCards(c echo.Context, userID int64) {
	q, ctx := TxQueries(c), c.Request().Context()
	grace := envDuration("SUPERVISOR_ORPHAN_GRACE", orphanGrace)
	uids, err := q.ListOrphanProcesses(ctx, supervisordb.ListOrphanProcessesParams{OwnerUserID: userID, GraceSecs: int32(grace / time.Second)})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if len(uids) == 0 {
		return
	}
	def := defaultBoard(c, userID)
	lockBoard(c, def.ID)
	ids := make([]int64, 0, len(uids))
	for _, uid := range uids {
		card, err := insertProcCard(ctx, q, def, uid, execSpot{}, userID)
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		ids = append(ids, card.ID)
	}
	// by를 비운다 — 요청한 탭도 다시 읽게(탁자 목록 응답에는 카드가 없음)
	AfterCommit(c, func() {
		r.publishCards(def.Hash, "", ids...)
		r.resyncSizeOwners(uids) // 카드가 생김 -> 그 탁자를 보는 탭이 크기 주인 후보가 됨
	})
}

// ===== 카드 응답(요청한 사람 기준 값) =====

// cardViews: 카드 응답 목록(요청한 사람 기준). level = 그 카드에서의 단계. process를 담는 카드에는 hidden(내가 치웠나)·
// watchers(주인에게만: 아직 안 치운 다른 사람 수)를 채운다
func cardViews(c echo.Context, userID int64, b supervisordb.Board, acc boardAccess, cards []supervisordb.Card) []cardResponse {
	out := make([]cardResponse, 0, len(cards))
	var procIDs, zoneIDs []int64
	for _, card := range cards {
		res := newCardResponse(card)
		res.Level = acc.cardLevel(card)
		out = append(out, res)
		if cardKind(card).HoldsProc {
			procIDs = append(procIDs, card.ID)
			if card.ZoneID.Valid {
				zoneIDs = append(zoneIDs, card.ZoneID.Int64)
			}
		}
	}
	if len(procIDs) == 0 {
		return out
	}
	hiddenBy := cardHides(c, procIDs)
	var members map[int64][]supervisordb.ListZoneMembersRow
	if acc.owner && len(zoneIDs) > 0 {
		members = zoneMembers(c, zoneIDs)
	}
	for i, card := range cards {
		if !cardKind(card).HoldsProc {
			continue
		}
		hidden := slices.Contains(hiddenBy[card.ID], userID)
		out[i].Hidden = &hidden
		out[i].AgentOpened = card.AgentOpener.Valid
		out[i].AgentAsk = agents.asking(card.ProcessUid.String)
		if acc.owner {
			access := card.AgentAccess
			out[i].AgentAccess = &access
			audience := []int64{b.OwnerUserID}
			for _, m := range members[card.ZoneID.Int64] {
				if !m.InviteID.Valid { // 손님 안 셈(cardAudience와 같게)
					audience = append(audience, m.UserID)
				}
			}
			n := board.Watchers(audience, hiddenBy[card.ID], userID)
			out[i].Watchers = &n
		}
	}
	return out
}

func cardView(c echo.Context, userID int64, b supervisordb.Board, acc boardAccess, card supervisordb.Card) cardResponse {
	return cardViews(c, userID, b, acc, []supervisordb.Card{card})[0]
}

// cardHides: 카드마다 치운 사람
func cardHides(c echo.Context, cardIDs []int64) map[int64][]int64 {
	rows, err := TxQueries(c).ListCardHides(c.Request().Context(), cardIDs)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	out := map[int64][]int64{}
	for _, row := range rows {
		out[row.CardID] = append(out[row.CardID], row.UserID)
	}
	return out
}

// ===== 닫기(각자 닫음)·다시 보기 =====

// publishHideAfterCommit: 각자 치움·다시 보기는 그 사람의 다른 탭·기기에만(서버-6(실시간 알림 범위)). 주인에게도 — watchers가 바뀜
func (r *supervisorRouter) publishHideAfterCommit(c echo.Context, b supervisordb.Board, userID, cardID int64) {
	ev := cardsChangeEvent{Hash: b.Hash, IDs: []int64{cardID}, By: c.Request().Header.Get(tabIDHeader)}
	AfterCommit(c, func() {
		r.publishUser(userID, msgCardsChange, ev)
		if b.OwnerUserID != userID {
			r.publishUser(b.OwnerUserID, msgCardsChange, ev)
		}
	})
}

// closeProcCard: 터미널 카드 닫기 = 내 화면에서만 치움. 볼 수 있는 사람이 모두 치우면 카드 행을 지운다(실행 중이면 끝날 때). ?all=1 = 모두에게서 치우기(주인만)
// 조작 이상은 실행 중(종료 요청 전)에 못 닫는다 — 닫기와 종료는 따로(REF-process-kill.md "확정"). 보기 단계는 실행 중에도 자기 화면에서 치운다
func (r *supervisorRouter) closeProcCard(c echo.Context, userID int64, card supervisordb.Card, b supervisordb.Board, acc boardAccess) error {
	q, ctx := TxQueries(c), c.Request().Context()
	all := c.QueryParam("all") == "1"
	if all && !acc.owner {
		panic(web.Err(403, "탁자 주인만 모두에게서 치울 수 있습니다"))
	}
	// 순서 의존: 탁자 행 -> 카드 행. "모두 치웠나" 판정과 다시 보기(showCard)를 한 줄로 세운다 —
	// 엇갈리면 다시 보기를 누른 사람의 카드가 지워지거나, 모두 치웠는데 행이 남는다
	lockBoard(c, b.ID)
	card = lockCard(c, card.ID)
	level := relevel(c, &acc, userID, b, card, supervisordb.PermView)
	proc, err := q.GetProcess(ctx, card.ProcessUid.String)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	live := processLive(proc)
	if live && !proc.KillRequestedAt.Valid && level >= supervisordb.PermOperate {
		panic(web.Err(400, "실행 중인 터미널은 먼저 종료해야 닫을 수 있습니다"))
	}

	gone := all
	if !all {
		if err := q.HideCard(ctx, supervisordb.HideCardParams{CardID: card.ID, UserID: userID}); err != nil {
			panic(web.Err(500, "%v", err))
		}
		audience, err := cardAudience(ctx, q, b, card)
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		gone = board.AllHidden(audience, cardHides(c, []int64{card.ID})[card.ID])
	}
	if live {
		// 강제 종료 ①: 조작 이상이 모두 닫았으면 SIGKILL. 유예(10초) 안이면 주기 검사(runKillSweep)가 맡는다
		AfterCommit(c, func() {
			r.forceKills(false, []string{proc.Uid})
			r.resyncSizeOwner(proc.Uid) // 치운 사람의 탭은 크기 주인 후보에서 빠짐
		})
	}
	// 끝날 때까지 남김(12-12): 모두 치웠어도 실행 중이면 행을 두고 흐린 줄로 보임 -> 끝날 때 applyStatus가 sweepHiddenCard로 지움
	if !gone || (live && !all) {
		r.publishHideAfterCommit(c, b, userID, card.ID)
		return c.JSON(http.StatusOK, cardView(c, userID, b, acc, card))
	}
	raised, err := deleteProcCard(ctx, q, card)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	r.publishCardsAfterCommit(c, b.Hash, append([]int64{card.ID}, raised...)...)
	return c.JSON(http.StatusOK, cardCloseResponse{ID: card.ID, Raised: raised})
}

// deleteProcCard: 터미널 카드를 지우고 이 터미널의 AI가 연 카드(자식)를 그 부모로 올린다. 탁자 행을 잠근 뒤에 부를 것(closeCard와 같은 까닭)
func deleteProcCard(ctx context.Context, q *supervisordb.Queries, card supervisordb.Card) ([]int64, error) {
	raised, err := q.RaiseChildren(ctx, supervisordb.RaiseChildrenParams{Closing: int8Ptr(&card.ID), NewParent: card.ParentID})
	if err != nil {
		return nil, err
	}
	if raised == nil {
		raised = []int64{}
	}
	return raised, q.DeleteCard(ctx, card.ID)
}

// POST /cards/:id/show — 다시 보기: 내 치움 기록을 지운다
func (r *supervisorRouter) showCard(c echo.Context) error {
	sess := r.requireSession(c)
	userID := sess.Data.ID
	card, b, acc := requireCard(c, userID, paramID(c), supervisordb.PermView)
	if !cardKind(card).HoldsProc {
		panic(web.Err(400, "각자 닫는 카드가 아닙니다"))
	}
	lockBoard(c, b.ID) // 닫기의 "모두 치웠나" 판정과 한 줄로(closeProcCard)
	card = lockCard(c, card.ID)
	relevel(c, &acc, userID, b, card, supervisordb.PermView)
	n, err := TxQueries(c).ShowCard(c.Request().Context(), supervisordb.ShowCardParams{CardID: card.ID, UserID: userID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if n > 0 {
		r.publishHideAfterCommit(c, b, userID, card.ID)
		AfterCommit(c, func() { r.resyncSizeOwner(card.ProcessUid.String) })
	}
	return c.JSON(http.StatusOK, cardView(c, userID, b, acc, card))
}

// ===== 탁자 지우기: 살아 있는 process의 카드는 기본 탁자로 =====

// moveLiveProcCards: 지울 탁자(from)의 살아 있는 process 카드를 기본 탁자(def)로 옮긴다(옮긴 카드를 돌려줌). 두 탁자 행을 잠근 뒤에 부를 것
func moveLiveProcCards(c echo.Context, from, def supervisordb.Board) []supervisordb.Card {
	q, ctx := TxQueries(c), c.Request().Context()
	live, err := q.ListLiveProcCards(ctx, from.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	moved := make([]supervisordb.Card, 0, len(live))
	for _, card := range live {
		size := board.Size{W: int(card.W), H: int(card.H)}
		if card.SnapSlot.Valid { // 맞춘 카드는 맞추기 전 크기로 옮겨진다(MoveCardToBoard)
			size = board.Size{W: int(card.PreW.Int32), H: int(card.PreH.Int32)}
		} else if card.AreaKey.Valid { // 위치 영역의 칸에 놓인 카드도 놓기 전 크기로
			size = board.Size{W: int(card.AreaPreW.Int32), H: int(card.AreaPreH.Int32)}
		}
		rect, _, zone, err := spotOnBoard(ctx, q, def.ID, cardKind(card), size, nil, nil, nil, nil, pgtype.Int8{}, false)
		if err == nil {
			card, err = q.MoveCardToBoard(ctx, supervisordb.MoveCardToBoardParams{ID: card.ID, BoardID: def.ID, X: int32(rect.X), Y: int32(rect.Y), ZoneID: zone})
		}
		if err == nil {
			err = q.DeleteCardHides(ctx, card.ID) // 새 자리에서는 모두에게 다시 보임
		}
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		moved = append(moved, card)
	}
	return moved
}

// ===== 그 process의 카드를 보는 탭 =====

// procCardViewing: 탭이 그 process의 카드를 보는 중인지 — 카드가 놓인 탁자를 보고 있고(TAB:VIEW) 그 계정이 안 치웠을 때.
// 카드가 없으면(막 실행·모두 닫음) 어느 탭도 아니다. 크기 주인 후보·보는 중 표시가 쓴다
func procCardViewing(ctx context.Context, q *supervisordb.Queries, uid string) (func(browserTab) bool, error) {
	none := func(browserTab) bool { return false }
	place, err := q.GetProcCardPlace(ctx, uid)
	if errors.Is(err, pgx.ErrNoRows) {
		return none, nil
	}
	if err != nil {
		return none, fmt.Errorf("카드 위치 조회: %w", err)
	}
	rows, err := q.ListCardHides(ctx, []int64{place.ID})
	if err != nil {
		return none, fmt.Errorf("치움 기록 조회: %w", err)
	}
	hidden := map[int64]bool{}
	for _, row := range rows {
		hidden[row.UserID] = true
	}
	return func(t browserTab) bool { return t.viewing == place.Hash && !hidden[t.userID] }, nil
}

// ===== 터미널 카드를 볼 수 있는 사람이 바뀐 뒤 다시 맞추기 =====

// procRef: 터미널 카드와 그 process
type procRef struct {
	cardID int64
	uid    string
}

// reconcileProcCards: 터미널 카드를 볼 수 있는 사람이 바뀌었을 수 있을 때 커밋 뒤에 부른다 —
// 카드가 구역을 드나듦(카드·구역이 움직임) / 구역의 사람·단계가 바뀜 / 구역이 지워짐 / 카드가 다른 탁자로 감.
// 옛 서버의 reconcileAccess(공유가 바뀐 뒤 구독·크기 우선권 재계산)와 같은 자리
func (r *supervisorRouter) reconcileProcCards(procs []procRef) {
	if len(procs) == 0 {
		return
	}
	uids := make([]string, 0, len(procs))
	for _, p := range procs {
		uids = append(uids, p.uid)
		r.syncProcessViewers(p.uid)
		r.sweepHiddenCard(p.cardID)
	}
	r.resyncSizeOwners(uids)
	r.forceKills(false, uids) // 조작 이상인 사람이 구역에서 빠져 "조작 이상이 모두 닫음"이 됐을 수 있다 — 강제 종료 ①
}

// syncProcessViewers: 그 process 출력 토픽의 구독을 지금 볼 수 있는 사람(주인 + 카드 구역의 사람)에 맞춘다.
// 순서 의존: 판정 읽기와 구독 적용을 accessMu 안에서 한 번에(subscribe.go) — 밖에서 읽으면 늦게 적용된 옛 판정이 새 구독을 빼 버린다
func (r *supervisorRouter) syncProcessViewers(uid string) {
	r.accessMu.Lock()
	defer r.accessMu.Unlock()
	viewers, err := store.GetStorePool().Queries().ListProcessViewers(context.Background(), uid)
	if err != nil {
		log.Printf("[access] 볼 수 있는 계정 조회 실패 uid=%s: %v", uid, err)
		return
	}
	allowed := map[int64]bool{}
	for _, v := range viewers {
		allowed[v.UserID] = true
	}
	topic := processTopic(uid)
	for _, conn := range r.subscribeHub.Subscribers(topic) {
		if user, ok := r.tabs.userOfConn(conn); ok && !allowed[user] {
			r.subscribeHub.Unsubscribe(topic, conn)
		}
	}
	// 새로 볼 수 있게 된 사람은 살아 있는 process만 구독(끝난 process의 토픽은 이미 정리됨. 끊긴 process는 재접속 때 subscribeViewers가 붙임)
	if _, live := r.processManager.Get(uid); !live {
		return
	}
	for user := range allowed {
		for _, conn := range r.tabs.connsOfUser(user) {
			r.subscribeHub.Subscribe(topic, conn)
		}
	}
}

// sweepHiddenCard: 볼 수 있는 사람이 줄어든 뒤·process가 끝난 뒤 "모두 치웠나"를 다시 본다 — 모두 치웠고 끝난 카드는 지운다(각자 닫음).
// 주인은 늘 볼 수 있는 사람이라, 지워지는 것은 주인이 이미 치운(= 종료 요청됐거나 끝난) 카드뿐이다.
// 순서 의존: 실행 중 판정은 탁자 행을 잠근 뒤에 읽는다 — closeProcCard도 탁자 행을 먼저 잠그므로, 끝남(MarkProcessDone 커밋)과
// 닫기가 엇갈려도 둘 중 뒤에 도는 쪽이 끝남을 보고 지운다(먼저 읽으면 닫기는 "실행 중"으로 남기고 여기선 "안 모두 치움"으로 남겨 행이 남음)
func (r *supervisorRouter) sweepHiddenCard(cardID int64) {
	ctx, cancel := context.WithTimeout(context.Background(), procCardTimeout)
	defer cancel()
	var hash string
	var zone pgtype.Int8
	var raised []int64
	err := inTx(ctx, func(q *supervisordb.Queries) error {
		card, err := q.GetCard(ctx, cardID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		// 잠금 순서: 탁자 행 -> 카드 행
		b, err := q.LockBoard(ctx, card.BoardID)
		if err != nil {
			return err
		}
		if card, err = q.LockCard(ctx, cardID); errors.Is(err, pgx.ErrNoRows) {
			return nil
		} else if err != nil {
			return err
		}
		rows, err := q.ListCardHides(ctx, []int64{cardID})
		if err != nil || len(rows) == 0 {
			return err
		}
		hidden := make([]int64, 0, len(rows))
		for _, row := range rows {
			hidden = append(hidden, row.UserID)
		}
		audience, err := cardAudience(ctx, q, b, card)
		if err != nil || !board.AllHidden(audience, hidden) {
			return err
		}
		if card.ProcessUid.Valid {
			proc, err := q.GetProcess(ctx, card.ProcessUid.String)
			if err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			if err == nil && processLive(proc) {
				return nil // 끝날 때까지 남김 — 끝나면 applyStatus가 다시 부름
			}
		}
		hash, zone = b.Hash, card.ZoneID
		raised, err = deleteProcCard(ctx, q, card)
		return err
	})
	if err != nil {
		log.Printf("[card] 치움 다시 판정 실패 card=%d: %v", cardID, err)
		return
	}
	if hash != "" {
		var zones []int64
		if zone.Valid {
			zones = append(zones, zone.Int64)
		}
		r.publishCardsTo(hash, "", zones, cardID)
		if len(raised) > 0 {
			r.publishCards(hash, "", raised...)
		}
	}
}

// sweepEndedCard: process가 끝난 뒤 그 카드를 모두 치웠으면 지운다(끝날 때까지 남김의 끝)
func (r *supervisorRouter) sweepEndedCard(uid string) {
	ctx, cancel := context.WithTimeout(context.Background(), procCardTimeout)
	card, err := store.GetStorePool().Queries().GetCardByProcess(ctx, uid)
	cancel()
	if err != nil {
		if !errors.Is(err, pgx.ErrNoRows) {
			log.Printf("[card] 끝난 터미널 카드 조회 실패 uid=%s: %v", uid, err)
		}
		return
	}
	r.sweepHiddenCard(card.ID)
}

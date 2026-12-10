package router

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"slices"
	"strings"

	"nexus/internal/protocol"
	"nexus/internal/supervisor/board"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/supervisor/store"
	"nexus/internal/transport"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// 공유 구역·방문자 자격·구역 신호 — S3(카드로 판정), REF-react-rework-s3.md
// 한 사람이 한 카드에서 갖는 단계 = 탁자 주인 40 / 카드가 놓인 구역에서 그 사람의 단계 / 그 밖 0. 계산은 boardAccess.cardLevel 한 곳
// 구역이나 카드의 구역(zone_id)을 바꾸는 요청은 전부 탁자 행을 먼저 잠근다 — 구역 자리와 카드의 zone_id가 어긋나면 공유가 새거나 끊긴다

const (
	msgZonesChange protocol.MsgType = "ZONES:CHANGE" // sup→browser: 구역이 바뀜(자리·크기·이름·사람) -> 탁자를 다시 읽음

	zoneNameMax   = 64
	zoneMax       = 50    // 탁자마다 구역 수
	zoneSizeMax   = 20000 // 구역 한 변(카드 여러 장을 담으므로 카드 최대보다 큼)
	zoneMemberMax = 100
)

type zonesChangeEvent struct {
	Hash string `json:"hash"`
	By   string `json:"by,omitempty"`
}

// zoneTopic: 구역 하나의 신호 토픽 — 그 구역에 든 방문자가 탁자를 볼 때 구독한다(viewBoard)
func zoneTopic(id int64) string { return fmt.Sprintf("ZONE:%d", id) }

// ===== 자격 =====

// boardAccess: 한 사람이 한 탁자에서 갖는 자격. 주인이 아니면 zones = 내가 든 구역 -> 단계
type boardAccess struct {
	owner bool
	zones map[int64]int16
}

func loadBoardAccess(ctx context.Context, q *supervisordb.Queries, userID int64, b supervisordb.Board) (boardAccess, error) {
	if b.OwnerUserID == userID {
		return boardAccess{owner: true}, nil
	}
	rows, err := q.ListMyZoneLevels(ctx, supervisordb.ListMyZoneLevelsParams{BoardID: b.ID, UserID: userID})
	if err != nil {
		return boardAccess{}, err
	}
	acc := boardAccess{zones: make(map[int64]int16, len(rows))}
	for _, row := range rows {
		acc.zones[row.ZoneID] = row.Level
	}
	return acc, nil
}

// visibleToVisitor: 방문자에게 줄 수 있는 카드인지 — 모아 보기 카드, 공유 뿌리가 없는 폴더 카드(루트 목록),
// 폴더 없는 장비·이미지·영상 카드(주인 전용)는 안 준다
func visibleToVisitor(card supervisordb.Card) bool {
	k := cardKind(card)
	return !k.OwnerOnly && !(k.NodeRoot && !card.RootNodeID.Valid) && !k.Folderless(card.NodeID.Valid)
}

// cardLevel: 그 카드에서의 단계(0 = 볼 수 없음). 카드 단계 판정은 여기 한 곳
func (a boardAccess) cardLevel(card supervisordb.Card) int16 {
	if a.owner {
		return supervisordb.PermOwner
	}
	if !card.ZoneID.Valid || !visibleToVisitor(card) {
		return supervisordb.PermBlock
	}
	return a.zones[card.ZoneID.Int64]
}

// ===== 구역 계산 =====

func loadZones(c echo.Context, boardID int64) []supervisordb.Zone {
	zones, err := TxQueries(c).ListZones(c.Request().Context(), boardID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return zones
}

func zoneRect(z supervisordb.Zone) board.Rect {
	return board.Rect{X: int(z.X), Y: int(z.Y), W: int(z.W), H: int(z.H)}
}

func zoneRects(zones []supervisordb.Zone) []board.Rect {
	out := make([]board.Rect, len(zones))
	for i, z := range zones {
		out[i] = zoneRect(z)
	}
	return out
}

// zoneOf: 그 자리의 카드가 놓이는 구역(구역-6(50% 이상)). 없으면 NULL
func zoneOf(zones []supervisordb.Zone, rect board.Rect) pgtype.Int8 {
	if i := board.ZoneOf(rect, zoneRects(zones)); i >= 0 {
		return pgtype.Int8{Int64: zones[i].ID, Valid: true}
	}
	return pgtype.Int8{}
}

func findZone(zones []supervisordb.Zone, id pgtype.Int8) (supervisordb.Zone, bool) {
	for _, z := range zones {
		if id.Valid && z.ID == id.Int64 {
			return z, true
		}
	}
	return supervisordb.Zone{}, false
}

// rezoned: 구역이 바뀐 카드와 옛 구역
type rezoned struct {
	card supervisordb.Card
	from pgtype.Int8
}

// rezoneCards: 구역이 움직인 뒤 그 탁자 카드의 구역을 다시 계산해 적는다(바뀐 카드만 rev + 1). 탁자 행을 잠근 뒤에 부를 것.
// gone = 지워질 구역(그 위 카드는 구역 없음으로) — FK SET NULL에 맡기면 rev가 안 올라 다른 탭이 모른다
func rezoneCards(c echo.Context, boardID int64, gone pgtype.Int8) []rezoned {
	q, ctx := TxQueries(c), c.Request().Context()
	var zones []supervisordb.Zone
	for _, z := range loadZones(c, boardID) {
		if !gone.Valid || z.ID != gone.Int64 {
			zones = append(zones, z)
		}
	}
	cards, err := q.ListCards(ctx, boardID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	var out []rezoned
	for _, card := range cards {
		zone := zoneOf(zones, cardRect(card))
		if zone == card.ZoneID {
			continue
		}
		noteZone(c, card.ZoneID)
		upd, err := q.SetCardZone(ctx, supervisordb.SetCardZoneParams{ID: card.ID, ZoneID: zone})
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		out = append(out, rezoned{card: upd, from: card.ZoneID})
	}
	return out
}

// ===== 신호: 카드 신호를 받을 구역 =====

const cardZonesKey = "cardZones"

// noteZone: 이 요청이 건드린 카드가 있던 구역을 적어 둔다 — 카드가 지워지거나 구역을 나가도 그 구역 사람이 신호를 받게(lockCard·requireCard가 부름)
func noteZone(c echo.Context, zone pgtype.Int8) {
	if !zone.Valid {
		return
	}
	set, _ := c.Get(cardZonesKey).(map[int64]bool)
	if set == nil {
		set = map[int64]bool{}
		c.Set(cardZonesKey, set)
	}
	set[zone.Int64] = true
}

func notedZones(c echo.Context) []int64 {
	set, _ := c.Get(cardZonesKey).(map[int64]bool)
	out := make([]int64, 0, len(set))
	for id := range set {
		out = append(out, id)
	}
	return out
}

// publishCardsTo: 탁자 토픽(주인) + 구역 토픽(그 구역의 방문자)에 카드 id를 알린다. 커밋 뒤에 부를 것
func (r *supervisorRouter) publishCardsTo(hash, by string, zones []int64, ids ...int64) {
	if len(ids) == 0 {
		return
	}
	ev := cardsChangeEvent{Hash: hash, IDs: ids, By: by}
	if err := r.subscribeHub.Publish(boardTopic(hash), msgCardsChange, ev); err != nil {
		log.Printf("[push] 발행 실패 board=%s: %v", hash, err)
	}
	slices.Sort(zones)
	for _, z := range slices.Compact(zones) {
		if err := r.subscribeHub.Publish(zoneTopic(z), msgCardsChange, ev); err != nil {
			log.Printf("[push] 발행 실패 zone=%d: %v", z, err)
		}
	}
}

// cardZonesNow: 그 카드들이 지금 놓인 구역(커밋 뒤 읽기)
func cardZonesNow(ids []int64) []int64 {
	zones, err := store.GetStorePool().Queries().ListCardZones(context.Background(), ids)
	if err != nil {
		log.Printf("[push] 카드 구역 조회 실패 ids=%v: %v", ids, err)
	}
	return zones
}

// publishZones: 구역이 바뀜 -> 주인 탁자 토픽 + 그 탁자의 구역 토픽. 받은 쪽은 탁자를 다시 읽는다. 커밋 뒤에 부를 것
func (r *supervisorRouter) publishZones(hash, by string, zones []int64) {
	ev := zonesChangeEvent{Hash: hash, By: by}
	topics := []string{boardTopic(hash)}
	for _, z := range zones {
		topics = append(topics, zoneTopic(z))
	}
	for _, topic := range topics {
		if err := r.subscribeHub.Publish(topic, msgZonesChange, ev); err != nil {
			log.Printf("[push] 발행 실패 topic=%s: %v", topic, err)
		}
	}
}

// ===== 탁자를 보는 탭의 구독 =====

// viewBoard: 탭이 보는 탁자가 바뀜(TAB:VIEW) — 앞 탁자의 토픽을 빼고 새 탁자의 토픽을 구독한다. 인가는 구독할 때 1번.
// 주인 = 탁자 토픽 / 방문자 = 자기가 든 구역의 토픽(구역-8(방문자는 자기 구역만))
func (r *supervisorRouter) viewBoard(conn *transport.Conn, userID int64, prev, hash string) {
	q, ctx := store.GetStorePool().Queries(), context.Background()
	if prev != "" {
		r.subscribeHub.Unsubscribe(boardTopic(prev), conn)
		if pb, err := q.GetBoardByHash(ctx, prev); err == nil {
			if zones, err := q.ListZones(ctx, pb.ID); err == nil {
				for _, z := range zones {
					r.subscribeHub.Unsubscribe(zoneTopic(z.ID), conn)
				}
			}
		}
	}
	if hash == "" {
		return
	}
	b, err := q.GetBoardByHash(ctx, hash)
	if err != nil {
		return
	}
	acc, err := loadBoardAccess(ctx, q, userID, b)
	if err != nil {
		log.Printf("[board] 구독 인가 실패 hash=%s user=%d: %v", hash, userID, err)
		return
	}
	if acc.owner {
		r.subscribeHub.Subscribe(boardTopic(hash), conn)
		return
	}
	for id := range acc.zones {
		r.subscribeHub.Subscribe(zoneTopic(id), conn)
	}
}

// resubscribeBoard: 구역의 사람이 바뀐 뒤 그 탁자를 보고 있는 탭의 구독을 다시 맞춘다(빠진 사람은 구역 토픽에서 빠짐)
func (r *supervisorRouter) resubscribeBoard(hash string) {
	for _, v := range r.tabs.viewersOf(hash) {
		r.viewBoard(v.conn, v.userID, hash, hash)
	}
}

func (r *supervisorRouter) dropTopic(topic string) {
	for _, conn := range r.subscribeHub.Subscribers(topic) {
		r.subscribeHub.Unsubscribe(topic, conn)
	}
}

// ===== 구역 API (주인만) =====

type zoneMemberResponse struct {
	UserID   int64  `json:"userId"`
	Nickname string `json:"nickname"`
	Level    int16  `json:"level"`
	Guest    bool   `json:"guest"`              // 초대 링크 손님(S4)
	InviteID *int64 `json:"inviteId,omitempty"` // 손님이 들어온 링크
	PushKey  string `json:"pushKey"`            // 수신 공개키(REF-web-push-api.md)
}

type zoneRequest struct {
	Name *string `json:"name"`
	X    *int    `json:"x"`
	Y    *int    `json:"y"`
	W    *int    `json:"w"`
	H    *int    `json:"h"`
}

// zoneSplitRequest: 경계선 비율(0 ~ 1) — 준 것만 바꾼다. x·yl·yr = 좌우 먼저 나눈 구역, y·xt·xb = 위아래 먼저 나눈 구역(FL-1(칸 구조 확장))
// 나누는 방향은 여기서 못 바꾼다(카드를 반 칸에 맞추거나 던질 때 서버가 정함)
type zoneSplitRequest struct {
	X  *float64 `json:"x"`
	YL *float64 `json:"yl"`
	YR *float64 `json:"yr"`
	Y  *float64 `json:"y"`
	XT *float64 `json:"xt"`
	XB *float64 `json:"xb"`
}

type zoneMembersRequest struct {
	Members []zoneMemberRequest `json:"members" validate:"required"` // 키가 없으면 400(빈 목록 []은 모두 빼기)
}

// zoneMemberRequest: userId 또는 nickname(정확히 일치) 중 하나로 사람을 가리킨다
type zoneMemberRequest struct {
	UserID   *int64 `json:"userId"`
	Nickname string `json:"nickname"`
	Level    int16  `json:"level"`
}

func (r *supervisorRouter) mountZones(e *echo.Group) {
	e.POST("/boards/:hash/zones", r.createZone)
	z := e.Group("/zones")
	z.PATCH("/:id", r.patchZone)
	z.PATCH("/:id/split", r.splitZone)
	z.PUT("/:id/members", r.putZoneMembers)
	z.DELETE("/:id", r.deleteZone)
}

// zoneResponses: 탁자 읽기의 zones[] — 주인에게는 전부 + 사람 목록, 방문자에게는 자기가 든 구역과 자기 단계만
func zoneResponses(c echo.Context, acc boardAccess, zones []supervisordb.Zone) []zoneResponse {
	out := make([]zoneResponse, 0, len(zones))
	ids := make([]int64, 0, len(zones))
	for _, z := range zones {
		level, ok := acc.zones[z.ID]
		if acc.owner {
			level, ok = supervisordb.PermOwner, true
		}
		if !ok {
			continue
		}
		out = append(out, zoneResponse{ID: z.ID, Name: z.Name, X: z.X, Y: z.Y, W: z.W, H: z.H, Level: level, SplitDir: z.SplitDir, SplitX: z.SplitX, SplitYL: z.SplitYl, SplitYR: z.SplitYr, SplitY: z.SplitY, SplitXT: z.SplitXt, SplitXB: z.SplitXb})
		ids = append(ids, z.ID)
	}
	if !acc.owner || len(ids) == 0 {
		return out
	}
	members := zoneMembers(c, ids)
	for i := range out {
		out[i].Members = []zoneMemberResponse{}
		for _, m := range members[out[i].ID] {
			mr := zoneMemberResponse{UserID: m.UserID, Nickname: m.Nickname, Level: m.Level, Guest: m.IsGuest, PushKey: m.PushKey}
			if m.InviteID.Valid {
				mr.InviteID = &m.InviteID.Int64
			}
			out[i].Members = append(out[i].Members, mr)
		}
	}
	return out
}

func zoneMembers(c echo.Context, zoneIDs []int64) map[int64][]supervisordb.ListZoneMembersRow {
	rows, err := TxQueries(c).ListZoneMembers(c.Request().Context(), zoneIDs)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	out := map[int64][]supervisordb.ListZoneMembersRow{}
	for _, row := range rows {
		out[row.ZoneID] = append(out[row.ZoneID], row)
	}
	return out
}

// requireOwnZone: 구역은 탁자 주인만 고친다. 방문자 = 403, 그 밖 = 404
func requireOwnZone(c echo.Context, userID, id int64) (supervisordb.Zone, supervisordb.Board) {
	q, ctx := TxQueries(c), c.Request().Context()
	z, err := q.GetZone(ctx, id)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if err != nil {
		panic(web.Err(404, "구역을 찾을 수 없습니다"))
	}
	b, err := q.GetBoard(ctx, z.BoardID)
	if err != nil {
		panic(web.Err(404, "구역을 찾을 수 없습니다"))
	}
	requireOwner(c, userID, b, "구역을 찾을 수 없습니다")
	return z, b
}

// requireOwner: 주인만 하는 일 — 그 탁자의 방문자면 403, 아무 자격도 없으면 없는 것과 같게 404
func requireOwner(c echo.Context, userID int64, b supervisordb.Board, notFound string) {
	acc, err := loadBoardAccess(c.Request().Context(), TxQueries(c), userID, b)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if acc.owner {
		return
	}
	if len(acc.zones) == 0 {
		panic(web.Err(404, "%s", notFound))
	}
	panic(web.Err(403, "탁자 주인만 할 수 있습니다"))
}

// checkZoneRect: 크기·자리 한계 + 다른 구역과 안 겹침(구역-7(구역끼리 안 겹침), 라벨 띠 포함). self = 고치는 구역(자기와는 비교 안 함)
func checkZoneRect(rect board.Rect, zones []supervisordb.Zone, self int64) {
	if rect.W < board.ZoneMin || rect.H < board.ZoneMin || rect.W > zoneSizeMax || rect.H > zoneSizeMax {
		panic(web.Err(400, "구역 크기는 %d ~ %d 사이여야 합니다", board.ZoneMin, zoneSizeMax))
	}
	if !board.ValidPos(rect.X, rect.Y) {
		panic(web.Err(400, "자리가 탁자 범위를 벗어났습니다"))
	}
	for _, z := range zones {
		if z.ID != self && board.ZonesClash(rect, zoneRect(z)) { // 라벨 띠(위 변 바깥)까지 구역 자리로 친다
			panic(web.Err(400, "다른 구역과 겹칩니다"))
		}
	}
}

func checkZoneName(name string) string {
	name = strings.TrimSpace(name)
	if len([]rune(name)) > zoneNameMax {
		panic(web.Err(400, "구역 이름은 %d자까지입니다", zoneNameMax))
	}
	return name
}

// afterZoneChange: 구역이 바뀐 요청의 커밋 뒤 일 — 순서 의존: 신호(빠질 사람도 아직 구독 중) -> 구독 다시 맞추기 -> 터미널 카드 다시 맞추기
func (r *supervisorRouter) afterZoneChange(c echo.Context, b supervisordb.Board, zoneIDs []int64, moved []rezoned, users []int64) {
	by := c.Request().Header.Get(tabIDHeader)
	ids := make([]int64, 0, len(moved))
	var procs []procRef
	for _, m := range moved {
		ids = append(ids, m.card.ID)
		if m.card.ProcessUid.Valid {
			procs = append(procs, procRef{cardID: m.card.ID, uid: m.card.ProcessUid.String})
		}
	}
	AfterCommit(c, func() {
		r.publishZones(b.Hash, by, zoneIDs)
		r.publishCardsTo(b.Hash, by, append(notedZones(c), cardZonesNow(ids)...), ids...)
		for _, u := range users { // "나를 넣은 탁자" 목록이 바뀐 사람
			r.publishUser(u, msgBoardsChange, boardsChangeEvent{By: by})
		}
		r.resubscribeBoard(b.Hash)
		r.reconcileProcCards(procs)
		if len(users) > 0 { // 사람이 들거나 빠짐 -> 누가 와 있나 목록이 바뀔 수 있음(시험-S4-2)
			r.signalPresence(b.Hash, 0)
		}
	})
}

// POST /boards/:hash/zones {name, x, y, w, h}
func (r *supervisorRouter) createZone(c echo.Context) error {
	sess := r.requireSession(c)
	b, _ := requireBoard(c, sess.Data.ID, c.Param("hash"))
	requireOwner(c, sess.Data.ID, b, "탁자를 찾을 수 없습니다")
	body := bindBody[zoneRequest](c)
	if body.X == nil || body.Y == nil || body.W == nil || body.H == nil {
		panic(web.Err(400, "구역의 자리와 크기가 필요합니다"))
	}
	name := ""
	if body.Name != nil {
		name = checkZoneName(*body.Name)
	}
	rect := board.Rect{X: *body.X, Y: *body.Y, W: *body.W, H: *body.H}

	lockBoard(c, b.ID)
	zones := loadZones(c, b.ID)
	if len(zones) >= zoneMax {
		panic(web.Err(400, "구역은 탁자마다 %d개까지 만들 수 있습니다", zoneMax))
	}
	checkZoneRect(rect, zones, 0)
	z, err := TxQueries(c).CreateZone(c.Request().Context(), supervisordb.CreateZoneParams{
		BoardID: b.ID, Name: name, X: int32(rect.X), Y: int32(rect.Y), W: int32(rect.W), H: int32(rect.H),
	})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	moved := rezoneCards(c, b.ID, pgtype.Int8{})
	r.afterZoneChange(c, b, []int64{z.ID}, moved, nil)
	return c.JSON(http.StatusCreated, zoneResponses(c, boardAccess{owner: true}, []supervisordb.Zone{z})[0])
}

// PATCH /zones/:id {name?, x?, y?, w?, h?} — 자리·크기가 바뀌면 카드가 구역을 드나든다(구역-1(올리면 공유·꺼내면 풀림))
func (r *supervisorRouter) patchZone(c echo.Context) error {
	sess := r.requireSession(c)
	z, b := requireOwnZone(c, sess.Data.ID, paramID(c))
	body := bindBody[zoneRequest](c)
	q, ctx := TxQueries(c), c.Request().Context()

	lockBoard(c, b.ID)
	zones := loadZones(c, b.ID)
	z, ok := findZone(zones, pgtype.Int8{Int64: z.ID, Valid: true}) // 잠근 뒤 지금 값
	if !ok {
		panic(web.Err(404, "구역을 찾을 수 없습니다"))
	}
	name, rect := z.Name, zoneRect(z)
	if body.Name != nil {
		name = checkZoneName(*body.Name)
	}
	for _, f := range []struct {
		src *int
		dst *int
	}{{body.X, &rect.X}, {body.Y, &rect.Y}, {body.W, &rect.W}, {body.H, &rect.H}} {
		if f.src != nil {
			*f.dst = *f.src
		}
	}
	if name == z.Name && rect == zoneRect(z) {
		return c.JSON(http.StatusOK, zoneResponses(c, boardAccess{owner: true}, []supervisordb.Zone{z})[0])
	}
	checkZoneRect(rect, zones, z.ID)
	// 순서 의존: 그 위 카드를 먼저 새 자리로(안 들어가면 여기서 400) -> 구역 -> 나머지 카드의 구역 다시 계산
	fitZoneCards(c, b, z, rect)
	z, err := q.UpdateZone(ctx, supervisordb.UpdateZoneParams{ID: z.ID, Name: name, X: int32(rect.X), Y: int32(rect.Y), W: int32(rect.W), H: int32(rect.H)})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	moved := rezoneCards(c, b.ID, pgtype.Int8{})
	r.afterZoneChange(c, b, []int64{z.ID}, moved, nil)
	return c.JSON(http.StatusOK, zoneResponses(c, boardAccess{owner: true}, []supervisordb.Zone{z})[0])
}

// ===== 구역과 그 위 카드: 옮기기·크기·맞춤 — S5(서버 보강), REF-react-rework-f5.md =====
// 여기서 자리가 바뀐 카드는 rev만 올리고 CARDS:CHANGE를 따로 안 보낸다: 그 카드를 보는 사람(주인 + 그 구역 사람)은
// 같은 요청의 ZONES:CHANGE로 탁자를 통째로 다시 읽는다

func zoneSplit(z supervisordb.Zone) board.Split {
	return board.Split{Dir: z.SplitDir, X: z.SplitX, YL: z.SplitYl, YR: z.SplitYr, Y: z.SplitY, XT: z.SplitXt, XB: z.SplitXb}
}

func splitParams(id int64, sp board.Split) supervisordb.SetZoneSplitParams {
	return supervisordb.SetZoneSplitParams{ID: id, SplitDir: sp.Dir, SplitX: sp.X, SplitYl: sp.YL, SplitYr: sp.YR, SplitY: sp.Y, SplitXt: sp.XT, SplitXb: sp.XB}
}

// snappedIn: 그 구역에 맞춰 둔 카드(skip = 빼고 볼 카드)
func snappedIn(cards []supervisordb.Card, zoneID, skip int64) []supervisordb.Card {
	var out []supervisordb.Card
	for _, card := range cards {
		if card.SnapSlot.Valid && card.ZoneID.Valid && card.ZoneID.Int64 == zoneID && card.ID != skip {
			out = append(out, card)
		}
	}
	return out
}

func snappedList(cards []supervisordb.Card) []board.Snapped {
	out := make([]board.Snapped, 0, len(cards))
	for _, card := range cards {
		out = append(out, board.Snapped{Slot: card.SnapSlot.String, Min: cardKind(card).Min})
	}
	return out
}

// moveCard: 카드의 자리·크기만 바꾼다(구역·맞춤은 그대로). 같으면 안 건드림
func moveCard(c echo.Context, card supervisordb.Card, rect board.Rect) {
	if cardRect(card) == rect {
		return
	}
	if !board.ValidPos(rect.X, rect.Y) {
		panic(web.Err(400, "자리가 탁자 범위를 벗어났습니다"))
	}
	if _, err := TxQueries(c).UpdateCardPlace(c.Request().Context(), supervisordb.UpdateCardPlaceParams{
		ID: card.ID, X: int32(rect.X), Y: int32(rect.Y), W: int32(rect.W), H: int32(rect.H),
		ZoneID: card.ZoneID, SnapSlot: card.SnapSlot, PreW: card.PreW, PreH: card.PreH,
		AreaKey: card.AreaKey, AreaSlot: card.AreaSlot, AreaPreW: card.AreaPreW, AreaPreH: card.AreaPreH, // 영역 기억도 그대로(FL-C2)
	}); err != nil {
		panic(web.Err(500, "%v", err))
	}
}

// fitZoneCards: 구역이 rect로 바뀌기 전에 그 위 카드를 새 구역에 맞춘다. 탁자 행을 잠근 뒤에 부를 것.
//   - 자리만 바뀜(크기 같음) = 카드를 같은 양만큼 같이 옮김(F5-Q3(구역을 옮길 때 카드))
//   - 크기가 바뀜 = 맞춘 카드는 칸을 다시 계산(종류 최소보다 작아지면 400), 맞추지 않은 카드는 크기 그대로 밀어 넣음(안 들어가면 400)
//   - 경계선은 경계선 끌기와 같은 검사(Clamp)로 새 크기에 맞춰 다시 적는다: 줄인 뒤 경계선 끌기·다시 맞춤이 400에 막히지 않게(시험-S5-3(줄인 구역의 경계선이 막힘))
func fitZoneCards(c echo.Context, b supervisordb.Board, z supervisordb.Zone, rect board.Rect) {
	q, ctx := TxQueries(c), c.Request().Context()
	old := zoneRect(z)
	if rect == old {
		return
	}
	if rect.W == old.W && rect.H == old.H {
		dx, dy := rect.X-old.X, rect.Y-old.Y
		shifted, err := q.ShiftZoneCards(ctx, supervisordb.ShiftZoneCardsParams{ZoneID: z.ID, Dx: int32(dx), Dy: int32(dy)})
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		for _, card := range shifted {
			if !board.ValidPos(int(card.X), int(card.Y)) {
				panic(web.Err(400, "구역 위 카드가 탁자 범위를 벗어납니다"))
			}
		}
		return
	}
	cards, err := q.ListCards(ctx, b.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	split, ok := zoneSplit(z).Clamp(rect, snappedList(snappedIn(cards, z.ID, 0)))
	if !ok {
		panic(web.Err(400, "맞춘 카드가 더 줄어들 수 없어 구역을 이 크기로 줄일 수 없습니다"))
	}
	if split != zoneSplit(z) { // 신호는 부른 쪽의 ZONES:CHANGE
		if _, err := q.SetZoneSplit(ctx, splitParams(z.ID, split)); err != nil {
			panic(web.Err(500, "%v", err))
		}
	}
	for _, card := range cards {
		if !card.ZoneID.Valid || card.ZoneID.Int64 != z.ID {
			continue
		}
		if card.SnapSlot.Valid {
			moveCard(c, card, board.SlotRect(rect, split, card.SnapSlot.String))
			continue
		}
		to, ok := board.PushIn(cardRect(card), old, rect)
		if !ok {
			panic(web.Err(400, "구역 안 카드가 들어가지 않아 이 크기로 줄일 수 없습니다"))
		}
		moveCard(c, card, to)
	}
}

// setZoneSplit: 경계선 비율을 적고 맞춘 카드(snapped)를 칸에 다시 놓는다. 커밋 뒤 ZONES:CHANGE. 탁자 행을 잠근 뒤에 부를 것
func (r *supervisorRouter) setZoneSplit(c echo.Context, b supervisordb.Board, z supervisordb.Zone, split board.Split, snapped []supervisordb.Card, by string) supervisordb.Zone {
	z, err := TxQueries(c).SetZoneSplit(c.Request().Context(), splitParams(z.ID, split))
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	for _, card := range snapped {
		moveCard(c, card, board.SlotRect(zoneRect(z), split, card.SnapSlot.String))
	}
	AfterCommit(c, func() { r.publishZones(b.Hash, by, []int64{z.ID}) })
	return z
}

// PATCH /zones/:id/split {x?, yl?, yr?, y?, xt?, xb?} — 경계선 끌기(분할-7(맞춘 채 축 조절)): 맞춘 카드가 이웃과 같이 바뀐다.
// 주인 + 그 구역의 조작 이상(분할-3(누가 쓸 수 있나)). 맞춘 카드가 들어가는 범위 밖 값은 범위 끝으로 맞춰 저장(거절 아님)
func (r *supervisorRouter) splitZone(c echo.Context) error {
	sess := r.requireSession(c)
	q, ctx := TxQueries(c), c.Request().Context()
	z, err := q.GetZone(ctx, paramID(c))
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if err != nil {
		panic(web.Err(404, "구역을 찾을 수 없습니다"))
	}
	b, err := q.GetBoard(ctx, z.BoardID)
	if err != nil {
		panic(web.Err(404, "구역을 찾을 수 없습니다"))
	}
	acc, err := loadBoardAccess(ctx, q, sess.Data.ID, b)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	zoneLevel := func() int16 {
		if acc.owner {
			return supervisordb.PermOwner
		}
		return acc.zones[z.ID]
	}
	checkPerm(zoneLevel(), supervisordb.PermOperate, "구역을 찾을 수 없습니다")
	body := bindBody[zoneSplitRequest](c)

	lockBoard(c, b.ID)
	z, ok := findZone(loadZones(c, b.ID), pgtype.Int8{Int64: z.ID, Valid: true}) // 잠근 뒤 지금 값
	if !ok {
		panic(web.Err(404, "구역을 찾을 수 없습니다"))
	}
	// 잠그는 사이 사람 목록이 바뀌었을 수 있다(putZoneMembers도 탁자 행을 잠금) -> 단계를 다시 본다
	if acc, err = loadBoardAccess(ctx, q, sess.Data.ID, b); err != nil {
		panic(web.Err(500, "%v", err))
	}
	checkPerm(zoneLevel(), supervisordb.PermOperate, "구역을 찾을 수 없습니다")
	split := zoneSplit(z)
	for _, f := range []struct {
		src *float64
		dst *float64
	}{{body.X, &split.X}, {body.YL, &split.YL}, {body.YR, &split.YR}, {body.Y, &split.Y}, {body.XT, &split.XT}, {body.XB, &split.XB}} {
		if f.src != nil {
			*f.dst = *f.src
		}
	}
	if !split.Valid() {
		panic(web.Err(400, "경계선 비율은 0과 1 사이여야 합니다"))
	}
	cards, err := q.ListCards(ctx, b.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	snapped := snappedIn(cards, z.ID, 0)
	if split, ok = split.Clamp(zoneRect(z), snappedList(snapped)); !ok {
		panic(web.Err(400, "구역이 좁아 경계선을 옮길 수 없습니다"))
	}
	if split != zoneSplit(z) {
		z = r.setZoneSplit(c, b, z, split, snapped, c.Request().Header.Get(tabIDHeader))
	}
	return c.JSON(http.StatusOK, zoneResponses(c, acc, []supervisordb.Zone{z})[0])
}

// PUT /zones/:id/members {members: [{userId | nickname, level}]} — 사람 목록을 통째로 바꾼다(구역-3(사람마다 단계))
func (r *supervisorRouter) putZoneMembers(c echo.Context) error {
	sess := r.requireSession(c)
	z, b := requireOwnZone(c, sess.Data.ID, paramID(c))
	body := bindBody[zoneMembersRequest](c)
	q, ctx := TxQueries(c), c.Request().Context()
	if len(body.Members) > zoneMemberMax {
		panic(web.Err(400, "구역에는 %d명까지 넣을 수 있습니다", zoneMemberMax))
	}

	next := map[int64]int16{}
	for _, m := range body.Members {
		if m.Level != supervisordb.PermView && m.Level != supervisordb.PermOperate && m.Level != supervisordb.PermEdit {
			panic(web.Err(400, "단계는 10(보기)·20(조작)·30(편집) 중 하나입니다"))
		}
		id := int64(0)
		switch {
		case m.UserID != nil:
			u, err := q.GetUser(ctx, *m.UserID)
			if err != nil {
				panic(web.Err(400, "없는 계정입니다"))
			}
			if u.IsGuest {
				panic(web.Err(400, "손님은 사람 목록에 넣을 수 없습니다(초대 링크로만)"))
			}
			id = u.ID
		case strings.TrimSpace(m.Nickname) != "":
			u, err := q.GetUserByNickname(ctx, strings.TrimSpace(m.Nickname))
			if err != nil {
				panic(web.Err(400, "없는 계정입니다: %s", m.Nickname))
			}
			id = u.ID
		default:
			panic(web.Err(400, "사람을 userId나 nickname으로 알려 주세요"))
		}
		if id == b.OwnerUserID {
			panic(web.Err(400, "탁자 주인은 구역에 넣지 않습니다"))
		}
		if _, dup := next[id]; dup {
			panic(web.Err(400, "같은 사람이 두 번 들어 있습니다"))
		}
		next[id] = m.Level
	}

	lockBoard(c, b.ID)
	if _, err := q.GetZone(ctx, z.ID); err != nil { // 잠그는 사이 지워짐
		panic(web.Err(404, "구역을 찾을 수 없습니다"))
	}
	prev, guests := map[int64]int16{}, 0
	for _, m := range zoneMembers(c, []int64{z.ID})[z.ID] {
		if m.InviteID.Valid { // 손님 행은 링크에 묶여 있어 여기서 안 바꿈(초대-5)
			guests++
			continue
		}
		prev[m.UserID] = m.Level
	}
	if len(next)+guests > zoneMemberMax {
		panic(web.Err(400, "구역에는 손님을 합쳐 %d명까지 넣을 수 있습니다", zoneMemberMax))
	}
	if err := q.DeleteZoneMembers(ctx, z.ID); err != nil {
		panic(web.Err(500, "%v", err))
	}
	for id, level := range next {
		if err := q.AddZoneMember(ctx, supervisordb.AddZoneMemberParams{ZoneID: z.ID, UserID: id, Level: level}); err != nil {
			panic(web.Err(500, "%v", err))
		}
	}
	// 들어오거나 나간 사람 = "나를 넣은 탁자" 목록이 바뀜
	var changed, joined []int64
	for id := range prev {
		if _, ok := next[id]; !ok {
			changed = append(changed, id)
		}
	}
	for id := range next {
		if _, ok := prev[id]; !ok {
			changed, joined = append(changed, id), append(joined, id)
		}
	}
	r.afterZoneChange(c, b, []int64{z.ID}, zoneProcCards(c, z.ID), changed)
	// 새로 든 사람은 아직 구역 토픽을 구독하지 않아 위 신호를 못 받는다 -> 계정 토픽으로(받은 탭은 hash가 보고 있는 탁자일 때만 다시 읽음)
	by := c.Request().Header.Get(tabIDHeader)
	AfterCommit(c, func() {
		r.publishUsers(joined, msgZonesChange, zonesChangeEvent{Hash: b.Hash, By: by})
	})
	return c.JSON(http.StatusOK, zoneResponses(c, boardAccess{owner: true}, []supervisordb.Zone{z})[0])
}

// zoneProcCards: 그 구역 위의 터미널 카드 — 사람이 바뀌면 볼 수 있는 사람이 바뀐다(구역은 그대로라 rezoned.from = 지금 구역)
func zoneProcCards(c echo.Context, zoneID int64) []rezoned {
	rows, err := TxQueries(c).ListProcUidsInZones(c.Request().Context(), []int64{zoneID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	zone := pgtype.Int8{Int64: zoneID, Valid: true}
	out := make([]rezoned, 0, len(rows))
	for _, row := range rows {
		out = append(out, rezoned{card: supervisordb.Card{ID: row.ID, ProcessUid: pgtype.Text{String: row.ProcessUid, Valid: true}, ZoneID: zone}, from: zone})
	}
	return out
}

// DELETE /zones/:id — 구역만 지운다. 그 위 카드는 남고 공유만 풀린다
func (r *supervisorRouter) deleteZone(c echo.Context) error {
	sess := r.requireSession(c)
	z, b := requireOwnZone(c, sess.Data.ID, paramID(c))
	q, ctx := TxQueries(c), c.Request().Context()

	lockBoard(c, b.ID)
	var members []int64
	for _, m := range zoneMembers(c, []int64{z.ID})[z.ID] {
		members = append(members, m.UserID)
	}
	guests, err := q.ListZoneGuests(ctx, z.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	zone := pgtype.Int8{Int64: z.ID, Valid: true}
	noteZone(c, zone)
	moved := rezoneCards(c, b.ID, zone)
	if err := q.DeleteZone(ctx, z.ID); err != nil { // 링크·손님 행은 FK CASCADE
		panic(web.Err(500, "%v", err))
	}
	sessions := cleanupGuests(ctx, q, guests, false)
	r.afterZoneChange(c, b, []int64{z.ID}, moved, members)
	AfterCommit(c, func() { // afterZoneChange의 신호 뒤에
		r.dropTopic(zoneTopic(z.ID))
		r.endLogins(sessions...)
	})
	return c.JSON(http.StatusOK, map[string]any{})
}

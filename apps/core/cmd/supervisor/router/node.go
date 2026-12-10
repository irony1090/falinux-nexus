package router

import (
	"context"
	"log"
	"slices"
	"strconv"

	"nexus/internal/protocol"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/supervisor/store"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// nodes 카탈로그 핸들러 — 인가 = 공유 단계 판정(perm.go), 쓰기 쿼리의 owner 인자 = 대상 노드 소유자(SB4(노드 쓰기 쿼리의 owner 인자)). DTO = nodeDto.go

func (router *supervisorRouter) mountNodes(e *echo.Group) {
	g := e.Group("/nodes")
	g.POST("", router.createNode)
	g.GET("", router.listChildren)
	g.POST("/suggest", router.suggestNodes) // nodeSuggest.go
	g.POST("/order", router.orderNodes)     // nodeOrder.go
	g.GET("/:id", router.getNode)
	g.GET("/:id/runs", router.listNodeRuns)
	g.PATCH("/:id", router.patchNode)
	g.DELETE("/:id", router.deleteNode)
	g.POST("/:id/copy", router.copyNode)
}

// paramID: 경로 :id(실패 = 400)
func paramID(c echo.Context) int64 {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		panic(web.Err(400, "잘못된 id입니다"))
	}
	return id
}

// node 변경 전달 = 볼 수 있는 접속 계정의 계정 토픽 — REF-node-list-sync.md NS2(받는 계정)·NS3(판정 시점)

// publishNode: 받는 계정을 커밋 뒤 판정해서 보낸다(노드 자신 + 부모 + parents)
func (router *supervisorRouter) publishNode(kind protocol.MsgType, node supervisordb.Node, parents ...pgtype.Int8) {
	users := router.nodeRecipients(context.Background(), store.GetStorePool().Queries(), nodeJudgeIDs(node, parents...))
	router.publishUsers(users, kind, newNodeResponse(node))
}

// nodeRecipients: 접속 중 계정 중 ids 하나라도 보기 이상인 계정. 조회 실패 = 아무에게도 안 보냄
func (router *supervisorRouter) nodeRecipients(ctx context.Context, q *supervisordb.Queries, ids []int64) []int64 {
	users := router.tabs.onlineUsers()
	if len(users) == 0 {
		return nil
	}
	vis, err := nodeVisibility(ctx, q, users, ids)
	if err != nil {
		log.Printf("[node] 받는 계정 조회 실패 nodes=%v: %v", ids, err)
		return nil
	}
	var out []int64
	for _, u := range users {
		for _, visible := range vis[u] {
			if visible {
				out = append(out, u)
				break
			}
		}
	}
	return out
}

// nodeJudgeIDs: 노드 자신(공유 루트면 부모를 못 보는 받은 쪽이 있음) + 부모 + 이동 전 부모
func nodeJudgeIDs(node supervisordb.Node, parents ...pgtype.Int8) []int64 {
	ids := []int64{node.ID}
	for _, p := range append([]pgtype.Int8{node.ParentID}, parents...) {
		if p.Valid && !slices.Contains(ids, p.Int64) {
			ids = append(ids, p.Int64)
		}
	}
	return ids
}

// createNode: 부모 편집(30) 이상, 소유 = 부모 소유자, created_by = 요청 계정 — SH8(받은 쪽이 만든 노드의 소유). 루트 = 내 것
func (router *supervisorRouter) createNode(c echo.Context) error {
	sess := router.requireSession(c)
	body := bindCreateRequest(c)

	q := TxQueries(c)
	ctx := c.Request().Context()
	owner, perm := sess.Data.ID, supervisordb.PermOwner
	if body.ParentID != nil {
		var parentNode supervisordb.Node
		parentNode, perm = requireFolder(c, sess.Data.ID, *body.ParentID, supervisordb.PermEdit)
		owner = parentNode.OwnerUserID
	}
	parent := int8Ptr(body.ParentID)

	// ord 없으면 형제 끝
	var ord int64
	if body.Ord != nil {
		ord = *body.Ord
	} else {
		mx, err := q.MaxChildOrd(ctx, supervisordb.MaxChildOrdParams{OwnerUserID: owner, ParentID: parent})
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		ord = mx + 1
	}

	if body.DeviceKey != nil && *body.DeviceKey != "" {
		requireDeviceOwner(ctx, q, *body.DeviceKey, owner)
	}

	var node supervisordb.Node
	var err error
	switch body.Kind {
	case "FOLDER":
		node, err = q.CreateFolder(ctx, supervisordb.CreateFolderParams{
			OwnerUserID: owner, ParentID: parent, Name: body.Name, Ord: ord,
			DeviceKey: textPtr(body.DeviceKey), CreatedBy: sess.Data.ID,
		})
	case "SCRIPT":
		node, err = q.CreateScript(ctx, supervisordb.CreateScriptParams{
			OwnerUserID: owner, ParentID: parent, Name: body.Name, Ord: ord,
			Content: textPtr(body.Content), CreatedBy: sess.Data.ID,
		})
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	AfterCommit(c, func() { router.publishNode(protocol.MsgNodeCreate, node) })
	// 단계 = 부모 단계
	return c.JSON(200, withNodePermission(newNodeResponse(node), perm))
}

// listChildren: 부모 보기(10) 이상, 차단 자식 제외. parentId 없음 = 내 루트
func (router *supervisorRouter) listChildren(c echo.Context) error {
	sess := router.requireVisitor(c)
	q, ctx := TxQueries(c), c.Request().Context()

	s := c.QueryParam("parentId")
	if s == "" {
		nodes, err := q.ListChildren(ctx, supervisordb.ListChildrenParams{OwnerUserID: sess.Data.ID})
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		// 루트 목록 = 내 것만. 공유받은 것은 내 목록에 안 섞인다 — 방문자는 주인의 탁자로 가서 본다(구역-2(상대방이 내 탁자로 옴))
		return c.JSON(200, newOwnedNodeResponses(nodes))
	}

	parentID, err := strconv.ParseInt(s, 10, 64)
	if err != nil {
		panic(web.Err(400, "잘못된 parentId입니다"))
	}
	requireNodePerm(c, sess.Data.ID, parentID, supervisordb.PermView)
	rows, err := q.ListChildrenVisible(ctx, supervisordb.ListChildrenVisibleParams{UserID: sess.Data.ID, ParentID: parentID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(200, newVisibleNodeResponses(rows))
}

// getNode: 보기(10) 이상(볼 수 없음·없음 = 404)
func (router *supervisorRouter) getNode(c echo.Context) error {
	sess := router.requireVisitor(c)
	node, perm := requireNode(c, sess.Data.ID, paramID(c), supervisordb.PermView)
	res := withNodePermission(newNodeResponse(node), perm)
	// 소유자의 부모는 항상 내 것 / 아니면 부모 단계로 판정
	visible := node.ParentID.Valid && (perm == supervisordb.PermOwner || mustNodePerm(c, sess.Data.ID, node.ParentID.Int64) > 0)
	res.ParentVisible = &visible
	if node.OwnerUserID != sess.Data.ID { // 공유받은 노드면 소유자 닉네임 — 공유-e-1
		owner, err := TxQueries(c).GetUser(c.Request().Context(), node.OwnerUserID)
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		res.OwnerNickname = &owner.Nickname
	}
	return c.JSON(200, res)
}

// patchNode: 보낸 필드만 수정, 편집(30) 이상, 이동은 checkMove. device_key = FOLDER만·content = SCRIPT만(어기면 400)
func (router *supervisorRouter) patchNode(c echo.Context) error {
	sess := router.requireSession(c)
	id := paramID(c)
	body := bindPatchRequest(c)
	q, ctx := TxQueries(c), c.Request().Context()

	target, perm := requireNode(c, sess.Data.ID, id, supervisordb.PermEdit)
	oldParent := target.ParentID // 이동이면 옛 부모를 보는 계정에도 보낸다(그 목록에서 빠져야 함)
	moving := body.ParentID.Set
	if moving {
		checkMove(c, sess.Data.ID, target, perm, body.ParentID.Value)
	}
	// 부모가 실제로 바뀐 이동만(순서만 바꾼 건 제외)
	reparent := moving && !sameParent(oldParent, body.ParentID.Value)

	// DB CHECK(nodes_check1)보다 먼저 거름 — 시험-F4-2(스크립트 노드에 장비): 안 거르면 500
	if body.DeviceKey.Set && body.DeviceKey.Value != nil && target.Kind != supervisordb.NodeKindFolder {
		panic(web.Err(400, "장비는 폴더에만 지정할 수 있습니다"))
	}
	if body.Content.Set && body.Content.Value != nil && target.Kind != supervisordb.NodeKindScript {
		panic(web.Err(400, "내용은 스크립트에만 쓸 수 있습니다"))
	}
	if body.DeviceKey.Set && body.DeviceKey.Value != nil && *body.DeviceKey.Value != "" {
		requireDeviceOwner(ctx, q, *body.DeviceKey.Value, target.OwnerUserID)
	}

	params := body.toParams(id, target.OwnerUserID)
	if reparent && !body.Ord.Set { // 옮겨 간 폴더의 끝 — 옛 ord를 들고 가면 새 폴더 아무 데나 끼어든다(칸-2(node 칸 끌기) 넣기)
		mx, err := q.MaxChildOrd(ctx, supervisordb.MaxChildOrdParams{OwnerUserID: target.OwnerUserID, ParentID: params.ParentID})
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		params.Ord = pgtype.Int8{Int64: mx + 1, Valid: true}
	}
	node, err := q.PatchNode(ctx, params)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if moving { // 위치가 바뀌면 가까운 공유도 바뀜
		if perm, err = q.NodePermission(ctx, supervisordb.NodePermissionParams{UserID: sess.Data.ID, NodeID: id}); err != nil {
			panic(web.Err(500, "%v", err))
		}
	}

	AfterCommit(c, func() { router.publishNode(protocol.MsgNodeUpdate, node, oldParent) })
	return c.JSON(200, withNodePermission(newNodeResponse(node), perm))
}

// checkMove: 아래 편집 미만 공유 없음 + 목적지 편집 + 같은 소유자 + 루트로는 소유자만 + SB6(이동 사이클 검사). 같은 부모 안 순서 변경은 통과
func checkMove(c echo.Context, userID int64, target supervisordb.Node, perm int16, dest *int64) {
	if dest != nil && target.ParentID.Valid && target.ParentID.Int64 == *dest {
		return
	}
	if dest == nil {
		if perm < supervisordb.PermOwner {
			panic(web.Err(403, "루트로는 소유자만 옮길 수 있습니다"))
		}
		return
	}
	parent, _ := requireFolder(c, userID, *dest, supervisordb.PermEdit)
	if parent.OwnerUserID != target.OwnerUserID {
		panic(web.Err(403, "소유자가 다른 폴더로 옮길 수 없습니다"))
	}
	cycle, err := TxQueries(c).IsDescendant(c.Request().Context(), supervisordb.IsDescendantParams{AncestorID: target.ID, NodeID: *dest})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if cycle {
		panic(web.Err(400, "자기 자신이나 그 아래로 옮길 수 없습니다"))
	}
}

// deleteNode: 편집(30) 이상, FOLDER면 하위도 CASCADE. 노드를 지워도 process 접근은 안 바뀐다(터미널 카드로만 판정) -> 다시 맞출 것 없음. 발행 payload = 삭제 직전 스냅샷이라 미리 조회
func (router *supervisorRouter) deleteNode(c echo.Context) error {
	sess := router.requireSession(c)
	id := paramID(c)

	victim, _ := requireNode(c, sess.Data.ID, id, supervisordb.PermEdit)
	recipients := router.nodeRecipients(c.Request().Context(), TxQueries(c), nodeJudgeIDs(victim)) // 커밋 뒤엔 노드가 없어 판정 불가
	// 이 노드(와 하위)를 보여 주던 카드는 FK로 같이 지워진다 -> 지우기 전에 모아 커밋 뒤 신호.
	// 순서 의존: 주인의 탁자 행을 먼저 잠근다(탁자 행 -> 노드 행 -> 카드 행). 카드는 주인의 탁자에만 놓이므로(requireCardRefs)
	// 잠근 뒤에는 열기·카드 안 이동이 못 끼어들어 아래 목록이 지워질 카드와 같고, 카드 안 이동과 잠금이 엇갈리지 않는다
	if _, err := TxQueries(c).LockBoardsOfOwner(c.Request().Context(), victim.OwnerUserID); err != nil {
		panic(web.Err(500, "%v", err))
	}
	gone, err := TxQueries(c).ListCardsUnderNode(c.Request().Context(), id)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	byBoard := map[string][]int64{}
	goneIDs := make([]int64, 0, len(gone))
	for _, g := range gone {
		byBoard[g.Hash] = append(byBoard[g.Hash], g.ID)
		goneIDs = append(goneIDs, g.ID)
		noteZone(c, g.ZoneID) // 사라질 카드가 있던 구역의 방문자에게도 신호
	}
	if len(goneIDs) > 0 {
		// 남는 자식 카드는 부모를 비우고 rev를 올려 신호에 넣는다(닫기와 달리 조부모로 안 올림)
		orphans, err := TxQueries(c).OrphanChildren(c.Request().Context(), goneIDs)
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		for _, o := range orphans {
			byBoard[o.Hash] = append(byBoard[o.Hash], o.ID)
		}
	}
	if err := TxQueries(c).DeleteNode(c.Request().Context(), supervisordb.DeleteNodeParams{
		ID:          id,
		OwnerUserID: victim.OwnerUserID,
	}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	AfterCommit(c, func() { router.publishUsers(recipients, protocol.MsgNodeDelete, newNodeResponse(victim)) })
	for hash, ids := range byBoard {
		router.publishCardsAfterCommit(c, hash, ids...)
	}
	return c.JSON(200, map[string]any{})
}

// sameParent: 목적지(dest, nil = 루트)가 지금 부모와 같은지
func sameParent(cur pgtype.Int8, dest *int64) bool {
	if dest == nil {
		return !cur.Valid
	}
	return cur.Valid && cur.Int64 == *dest
}

package router

import (
	"errors"
	"log"

	"nexus/cmd/supervisor/process"
	"nexus/internal/protocol"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/labstack/echo/v4"
)

const tabIDHeader = "X-Tab-Id" // REST 요청이 어느 탭에서 왔는지(TAB:ID로 받은 값)

func (r *supervisorRouter) mountProcesses(e *echo.Group) {
	g := e.Group("/processes")
	g.GET("", r.listProcesses)
	g.GET("/lookup", r.lookupProcesses)
	g.POST("/exec", r.execProcess)
	g.POST("/kill/:processId", r.killProcess)
	g.POST("/resize/:processId", r.resizeProcess)
	g.POST("/size-owner/:processId", r.takeProcessSizeOwner)
	g.GET("/snapshot/:processId", r.snapshotProcess)
}

// requestTab: 요청 헤더의 탭 id. 없거나 요청 세션의 탭이 아니면 ""
func (r *supervisorRouter) requestTab(c echo.Context, sid string) string {
	tabID := c.Request().Header.Get(tabIDHeader)
	if tabID == "" || !r.tabs.belongsTo(tabID, sid) {
		return ""
	}
	return tabID
}

func (r *supervisorRouter) requireTab(c echo.Context, sid string) string {
	tabID := r.requestTab(c, sid)
	if tabID == "" {
		panic(web.Err(400, "탭 id가 없거나 이 세션의 탭이 아닙니다"))
	}
	return tabID
}

// listProcesses: 볼 수 있는 살아 있는 process + 요청 탭 기준 sizeOwner(U(목록 API))
func (r *supervisorRouter) listProcesses(c echo.Context) error {
	sess := r.requireVisitor(c) // 손님에게도 엶(GT1): 프론트가 이 정보로 터미널을 만듦, 목록은 볼 수 있는 것만
	tabID := r.requestTab(c, sess.Name())

	processes, err := r.processManager.ListVisibleLive(sess.Data.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}

	rows := liveRows(processes)
	out := withProcessNames(c, sess.Data.ID, newProcessResponses(rows), processesOf(rows))
	for i := range out {
		out[i] = withSizeOwner(out[i], tabID != "" && r.sizeOwnerOf(out[i].Uid) == tabID)
	}
	return c.JSON(200, out)
}

const lookupMax = 256 // 한 번에 조회할 uid 개수 상한(타일 수보다 넉넉히)

// lookupProcesses: ?uids=의 process를 상태와 무관하게(볼 수 없는 것은 빠짐) — 3-d①(끝난 process 조회), 새로고침 뒤 타일 복원용
func (r *supervisorRouter) lookupProcesses(c echo.Context) error {
	sess := r.requireVisitor(c) // 손님에게도 엶(GT1) — 막으면 손님 화면에 터미널 틀만 보임
	tabID := r.requestTab(c, sess.Name())

	uids := c.QueryParams()["uids"]
	if len(uids) > lookupMax {
		panic(web.Err(400, "uid는 한 번에 %d개까지 조회할 수 있습니다", lookupMax))
	}
	if len(uids) == 0 {
		return c.JSON(200, []processResponse{})
	}
	processes, err := TxQueries(c).ListVisibleProcessesByUids(c.Request().Context(), supervisordb.ListVisibleProcessesByUidsParams{
		UserID: sess.Data.ID,
		Uids:   uids,
	})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}

	rows := uidRows(processes)
	out := withProcessNames(c, sess.Data.ID, newProcessResponses(rows), processesOf(rows))
	for i := range out {
		out[i] = withSizeOwner(out[i], tabID != "" && r.sizeOwnerOf(out[i].Uid) == tabID)
	}
	return c.JSON(200, out)
}

// execRequest: POST /processes/exec
type execRequest struct {
	NodeID    int64      `json:"nodeId" validate:"required"`
	AuthKey   string     `json:"authKey" validate:"required"`               // worker 인스턴스 키(main#sub). 후보 = GET /workers?nodeId=
	Type      string     `json:"type" validate:"omitempty,oneof=EXEC EDIT"` // 비우면 EXEC
	Place     *execPlace `json:"place"`                                     // 터미널 카드 자리(실행한 카드). 없으면 기본 탁자
	PresetIDs *[]int64   `json:"presetIds"`                                 // 환경 변수 프리셋: 없음 = 기본 프리셋, 배열 = 그것만(EXEC만) — REF-user-env.md
}

// execProcess: EXEC = 조작(20) / EDIT = 편집(30) 이상. 요청 탭이 크기 소유자(router.Exec)
func (r *supervisorRouter) execProcess(c echo.Context) error {
	sess := r.requireSession(c)
	tabID := r.requireTab(c, sess.Name())
	var body execRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if err := c.Validate(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}

	min := supervisordb.PermOperate
	if protocol.ExecType(body.Type) == protocol.ExecTypeEdit {
		min = supervisordb.PermEdit
	}
	node, perm := requireNode(c, sess.Data.ID, body.NodeID, min)
	if node.Kind != supervisordb.NodeKindScript {
		panic(web.Err(400, "스크립트만 실행할 수 있습니다"))
	}
	// 다른 장비로 잘못 실행되는 것 방지: authKey의 main_key = 스크립트의 상속 device_key (서브키 위조 검증은 별도)
	if main, _ := splitInstanceKey(body.AuthKey); main != resolveMainKey(c.Request().Context(), TxQueries(c), body.NodeID, node.OwnerUserID) {
		panic(web.Err(400, "이 스크립트의 실행 대상 장비가 아닙니다"))
	}
	// Windows는 확장자로 실행기를 고른다(worker prepareExec와 같은 NodeExt 판정) — WW1(실행 규칙)·WW5(OS 표시)
	if os, _ := r.workerOS.Get(body.AuthKey); os == "windows" && protocol.ExecType(body.Type) != protocol.ExecTypeEdit && process.NodeExt(node.Name) == "" {
		panic(web.Err(400, "Windows에서는 노드 이름에 확장자(.ps1·.bat·.py 등)가 필요합니다"))
	}

	// 방문자가 실행하면 터미널 카드는 실행한 폴더 카드의 구역에 놓인다 — 그 스크립트가 그 카드의 공유 뿌리 아래여야 한다
	spot := resolveExecPlace(c, sess.Data.ID, node.OwnerUserID, body.Place, func(parent supervisordb.Card) bool {
		return cardKind(parent).NodeRoot && parent.RootNodeID.Valid && nodeUnder(c, node.ID, parent.RootNodeID.Int64)
	}, nil)
	var userEnv []string
	if protocol.ExecType(body.Type) != protocol.ExecTypeEdit {
		userEnv = append(pushURLEnv(c), requireRunEnv(c, sess.Data.ID, body.PresetIDs)...) // 서버 값이 앞 = 프리셋과 겹치면 서버 값(NX-1, worker addOnlyEnv는 앞의 것을 남김)
	}
	EndTx(c) // 인가 끝 — worker를 기다리는 동안 DB 연결을 잡지 않고, 방금 만든 기본 탁자가 카드 넣는 트랜잭션에 보이게

	uid, err := r.Exec(sess.Data.ID, body.AuthKey, protocol.ExecType(body.Type), node, tabID, userEnv)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(200, r.execCard(c, sess.Data.ID, tabID, uid, perm, spot))
}

// execResult: 시작한 process의 응답(크기 소유 탭·단계·이름 포함). 스크립트 실행·장비 파일 실행(workerExec.go) 공용
func (r *supervisorRouter) execResult(c echo.Context, userID int64, tabID, uid string, perm int16) processResponse {
	var rec supervisordb.Process
	if entry, ok := r.processManager.Get(uid); ok && entry.Record != nil {
		rec = *entry.Record
	} else {
		// 곧바로 끝난 process는 메모리에서 이미 빠졌다 — DB 행으로 응답
		row, err := TxQueries(c).GetProcess(c.Request().Context(), uid)
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		rec = row
	}
	res := withPermission(withSizeOwner(newProcessResponse(rec), r.sizeOwnerOf(uid) == tabID), perm)
	return withProcessNames(c, userID, []processResponse{res}, []supervisordb.Process{rec})[0]
}

// killRequest: POST /processes/kill/:processId — force = SIGKILL, 아니면 SIGTERM
type killRequest struct {
	Force bool `json:"force"`
}

// killProcess: 종료 요청을 DB에 기록하고 커밋 뒤 worker에 — 끊겨 있으면 재접속 때 reconcileReconnect가 보낸다(REF-process-kill.md)
func (r *supervisorRouter) killProcess(c echo.Context) error {
	sess := r.requireSession(c)
	uid := c.Param("processId")
	var body killRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	perm := r.processPerm(uid, sess.Data.ID)
	checkPerm(perm, supervisordb.PermOperate, "존재하지 않는 process입니다")

	row, err := TxQueries(c).RequestProcessKill(c.Request().Context(), supervisordb.RequestProcessKillParams{Uid: uid, Force: body.Force})
	if errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(404, "실행 중인 process가 아닙니다"))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	AfterCommit(c, func() {
		r.markKillPending()
		r.sendKill(row)
	})

	res := withPermission(newProcessResponse(row), perm)
	return c.JSON(200, withProcessNames(c, sess.Data.ID, []processResponse{res}, []supervisordb.Process{row})[0])
}

// sendKill: 커밋된 종료 요청을 발행하고 접속 중인 worker에 보낸다(끊겨 있으면 안 보냄, 강제면 내려 둠 — processDrop.go)
func (r *supervisorRouter) sendKill(row supervisordb.Process) {
	r.publishProcess(row)
	if row.KillForced && r.dropIfOffline(row.Uid) {
		return
	}
	entry, ok := r.processManager.Get(row.Uid)
	if !ok || entry.Inter == nil {
		return
	}
	entry.SetRecord(&row)
	if err := entry.Inter.Kill(row.KillForced); err != nil {
		log.Printf("[process] 종료 전달 실패 uid=%s force=%v: %v", row.Uid, row.KillForced, err)
	}
}

// resizeRequest: POST /processes/resize/:processId
type resizeRequest struct {
	Rows uint16 `json:"rows" validate:"required"`
	Cols uint16 `json:"cols" validate:"required"`
}

// resizeProcess: worker가 확인한 크기만 DB·메모리에 쓰고 커밋 뒤 PROCESS:UPDATE(뒤따르는 STATUS가 없어 여기서 확정, REF-process-trigger.md)
func (r *supervisorRouter) resizeProcess(c echo.Context) error {
	sess := r.requireSession(c)
	uid := c.Param("processId")
	tabID := r.requireTab(c, sess.Name())

	var body resizeRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if err := c.Validate(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}

	entry := r.requireProcess(uid, sess.Data.ID, supervisordb.PermOperate)
	if !r.claimSizeOwner(uid, tabID) {
		panic(web.Err(403, "크기를 바꿀 수 있는 탭이 아닙니다"))
	}
	// 재발 방지 — 밀림-가(먼저 발행): worker에 보내기 전에 고정 탭들에 새 크기를 먼저 알린다.
	// Publish는 동기 쓰기라 SIGWINCH 뒤 다시 그린 출력(DATA)보다 반드시 앞선다. 커밋 뒤에만 알리면
	// 고정 탭이 새 크기용 출력을 옛 크기 xterm에 그려 화면이 밀린다(REF-size-take.md "실측-3 결과")
	prev := *entry.Record
	next := prev
	next.Rows, next.Cols = int16(body.Rows), int16(body.Cols)
	r.publishProcess(next)
	if err := entry.Inter.Layout(body.Cols, body.Rows); err != nil {
		r.publishProcess(prev) // 고정 탭을 옛 크기로 되돌린다
		panic(web.Err(500, "resize 실패: %v", err))
	}

	row, err := TxQueries(c).UpdateProcessLayout(c.Request().Context(), supervisordb.UpdateProcessLayoutParams{
		Uid:  uid,
		Rows: int16(body.Rows),
		Cols: int16(body.Cols),
	})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	entry.SetRecord(&row)
	AfterCommit(c, func() { r.publishProcess(row) })

	res := withPermission(withSizeOwner(newProcessResponse(row), true), r.processPerm(uid, sess.Data.ID))
	return c.JSON(200, withProcessNames(c, sess.Data.ID, []processResponse{res}, []supervisordb.Process{row})[0])
}

// takeProcessSizeOwner: 요청 탭이 크기 우선권을 바로 가져온다 — 크기-1(가져오기 API). PTY 크기는 가져온 탭이 resize로 맞춘다
func (r *supervisorRouter) takeProcessSizeOwner(c echo.Context) error {
	sess := r.requireSession(c)
	uid := c.Param("processId")
	tabID := r.requireTab(c, sess.Name())
	r.requireProcess(uid, sess.Data.ID, supervisordb.PermOperate)
	owner := r.processPerm(uid, sess.Data.ID) == supervisordb.PermOwner // 스크립트 소유 계정(SH9) — K4(소유 계정 우선)

	switch err := r.takeSizeOwner(uid, tabID, sess.Data.ID, owner); {
	case errors.Is(err, errSizeOtherAccount):
		panic(web.Err(403, "다른 계정이 이 터미널의 크기를 쓰는 중입니다"))
	case errors.Is(err, errSizeNotCandidate):
		panic(web.Err(403, "이 화면에 없는 터미널입니다"))
	}
	return c.JSON(200, map[string]any{})
}

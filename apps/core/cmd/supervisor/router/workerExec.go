package router

import (
	"errors"

	"nexus/internal/protocol"
	"nexus/internal/supervisor/board"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/labstack/echo/v4"
)

// workerExecRequest: POST /workers/:mainKey/:subKey/exec
type workerExecRequest struct {
	FolderID  int64      `json:"folderId"`                // 장비 타일을 연 폴더(Q15(장비 디렉토리 id)). 0·없음 = 폴더 없는 주인 전용
	Cmd       string     `json:"cmd" validate:"required"` // 파일 전체 경로(worker 기준) / "여기서 셸" = protocol.PlaceholderWorkerShell / 편집 = protocol.PlaceholderWorkerEditor
	Cwd       string     `json:"cwd" validate:"required"` // 보고 있던 폴더
	Args      []string   `json:"args"`                    // 편집 대상 파일 경로 1개(Cmd가 편집 토큰일 때만) — 파트(파일 편집기)
	Place     *execPlace `json:"place"`                   // 터미널 카드 자리(실행한 장비 카드). 없으면 기본 탁자
	PresetIDs *[]int64   `json:"presetIds"`               // 환경 변수 프리셋: 없음 = 기본 프리셋, 배열 = 그것만(편집 제외) — REF-user-env.md
}

// execWorkerFile: 장비 디렉토리 파일을 새 터미널 타일로 실행 — 폴더-4(실행), REF-worker-dir-exec.md
// 인가 = requireDeviceAccess(조작 이상). 실행 가능 여부는 worker가 다시 본다(Q24(실행 대상))
func (r *supervisorRouter) execWorkerFile(c echo.Context) error {
	sess := r.requireSession(c)
	tabID := r.requireTab(c, sess.Name())
	mainKey, subKey := pathParam(c, "mainKey"), pathParam(c, "subKey")
	var body workerExecRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if err := c.Validate(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if (body.Cmd == protocol.PlaceholderWorkerEditor) != (len(body.Args) == 1) || len(body.Args) > 1 {
		panic(web.Err(400, "편집은 파일 경로 하나가 필요하고, 그 밖의 실행에는 인자를 줄 수 없습니다"))
	}
	// 실행·여기서 셸 = 조작 이상(구역-17(장비 카드 단계)). 지금 폴더와 실행할 파일(편집이면 그 파일)이 공유 뿌리 아래여야 한다
	grant, _ := r.requireDeviceConn(c, sess.Data.ID, body.FolderID, mainKey, subKey)
	paths := append([]string{body.Cwd}, body.Args...)
	if body.Cmd != protocol.PlaceholderWorkerShell && body.Cmd != protocol.PlaceholderWorkerEditor {
		paths = append(paths, body.Cmd)
	}
	grant.require(supervisordb.PermOperate, paths...)
	perm, root := grant.levelFor(paths...), grant.rootFor(paths...)
	// 방문자가 실행하면 터미널 카드는 실행한 장비 카드의 구역에 놓인다 — 같은 폴더·같은 인스턴스의 장비 카드이고 지금 폴더가 그 뿌리 아래.
	// 방문자는 폴더 있는 길만 지난다(folderId 0은 위 판정에서 404, 폴더 없는 부모 카드는 node_id가 없어 여기서도 떨어짐)
	spot := resolveExecPlace(c, sess.Data.ID, grant.ownerID, body.Place, func(parent supervisordb.Card) bool {
		pk := cardKind(parent)
		return pk.PathRoot && !pk.ShowsFile && parent.RootPath.Valid && parent.NodeID.Valid && parent.NodeID.Int64 == body.FolderID &&
			parent.Instance.String == mainKey+"#"+subKey && board.PathUnder(parent.RootPath.String, body.Cwd)
	}, sameFolderRoute(body.FolderID))
	var userEnv []string
	if body.Cmd != protocol.PlaceholderWorkerEditor {
		userEnv = append(pushURLEnv(c), requireRunEnv(c, sess.Data.ID, body.PresetIDs)...) // 서버 값이 앞 = 프리셋과 겹치면 서버 값(NX-1, worker addOnlyEnv는 앞의 것을 남김)
	}
	EndTx(c) // 인가 끝 — worker 실행 응답을 기다리는 동안 DB 연결을 잡지 않게

	uid, err := r.ExecFile(grant.ownerID, sess.Data.ID, mainKey+"#"+subKey, body.Cmd, body.Args, body.Cwd, root, dirNode(body.FolderID), tabID, userEnv)
	if errors.Is(err, errExecOutside) {
		panicDirErr(protocol.DirErrOutside, "")
	}
	if errors.Is(err, errExecRejected) {
		panic(web.Err(400, "%v", err))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(200, r.execCard(c, sess.Data.ID, tabID, uid, perm, spot))
}

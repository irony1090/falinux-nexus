package router

import (
	"context"
	"errors"
	"strconv"

	"nexus/internal/protocol"
	"nexus/internal/supervisor/board"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/transport"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// worker Err 코드 -> HTTP 상태
var dirErrStatus = map[string]int{
	protocol.DirErrNotFound: 404,
	protocol.DirErrDenied:   403,
	protocol.DirErrNotDir:   400,
	protocol.DirErrBadPath:  400,
	protocol.DirErrExpired:  410,
	protocol.DirErrIsDir:    400,
	protocol.DirErrOutside:  404,
}

// panicDirErr: worker Err 코드를 HTTP 에러로. 뿌리 밖(링크)은 worker 글 대신 "없음"으로 — 있고 없음을 알리지 않음
func panicDirErr(code, reason string) {
	if code == protocol.DirErrOutside {
		panic(web.Err(404, "노드를 찾을 수 없습니다"))
	}
	status, ok := dirErrStatus[code]
	if !ok {
		status = 500
	}
	panic(web.Err(status, "%s", reason))
}

// requireRealDir: 일을 받기 전에 worker에게 그 폴더의 실제 경로가 뿌리 안인지 묻는다(전송은 거절이 응답 뒤에 오므로). 주인(root "")은 안 물음
func requireRealDir(ctx context.Context, conn *transport.Conn, root, dir string) {
	if root == "" {
		return
	}
	var out protocol.DirExistsResponse
	callWorker(ctx, conn, protocol.MsgDirExists, protocol.DirExistsRequest{Path: dir, Names: []string{}, Root: root}, &out)
	if out.Err == protocol.DirErrOutside {
		panicDirErr(out.Err, out.Reason)
	}
}

// queryFolderID: 요청의 ?folderId= — 없거나 0 = 폴더 없는 주인 전용 길. 누가 그 길을 지나는지는 판정 함수(ownerRoute)만 본다
func queryFolderID(c echo.Context) int64 {
	s := c.QueryParam("folderId")
	if s == "" {
		return 0
	}
	id, err := strconv.ParseInt(s, 10, 64)
	if err != nil {
		panic(web.Err(400, "잘못된 folderId입니다"))
	}
	return id
}

// listWorkerDir: worker 디렉토리 한 페이지 — 폴더-1(목록 요청), REF-worker-dir.md
// ?folderId=(연 폴더, 없으면 폴더 없는 주인 전용) &path= 첫 페이지 / &cursor=&offset= 다음 페이지
func (r *supervisorRouter) listWorkerDir(c echo.Context) error {
	sess := r.requireVisitor(c)
	mainKey, subKey := pathParam(c, "mainKey"), pathParam(c, "subKey")
	folderID := queryFolderID(c)
	offset := 0
	if s := c.QueryParam("offset"); s != "" {
		var err error
		if offset, err = strconv.Atoi(s); err != nil {
			panic(web.Err(400, "잘못된 offset입니다"))
		}
	}

	grant, conn := r.requireDeviceConn(c, sess.Data.ID, folderID, mainKey, subKey)
	root := "" // 다음 페이지는 worker가 목록에 남긴 Root를 씀
	if c.QueryParam("cursor") == "" {
		grant.require(supervisordb.PermView, c.QueryParam("path"))
		root = grant.rootFor(c.QueryParam("path"))
	} else {
		grant.require(supervisordb.PermView) // 다음 페이지 = worker가 준 표식(경로는 응답을 받은 뒤 확인)
	}
	EndTx(c) // 인가 끝 — worker 응답(최대 10초)을 기다리는 동안 DB 연결을 잡지 않게

	ctx, cancel := context.WithTimeout(c.Request().Context(), sendCallTimeout)
	defer cancel()
	res, err := conn.Call(ctx, protocol.MsgDirList, protocol.DirListRequest{
		Path:   c.QueryParam("path"),
		Cursor: c.QueryParam("cursor"),
		Offset: offset,
		Root:   root,
	})
	if errors.Is(err, context.DeadlineExceeded) {
		panic(web.Err(504, "worker 응답이 없습니다"))
	}
	if err != nil {
		panic(web.Err(502, "%v", err))
	}
	var body protocol.DirListResponse
	if err := res.Bind(&body); err != nil {
		panic(web.Err(502, "%v", err))
	}
	if body.Err != "" {
		panicDirErr(body.Err, body.Reason)
	}
	// worker가 정리한 실제 경로로 다시 확인(다음 페이지 표식·경로 정리로 뿌리 밖이 될 수 있음)
	if grant.levelFor(body.Path) < supervisordb.PermView {
		panic(web.Err(403, "공유된 범위 밖입니다"))
	}
	return c.JSON(200, body)
}

// suggestWorkerDir: 경로 자동완성 후보 — 경로-2(후보 REST), REF-path-input.md. ?folderId &dir &prefix &max(0 = 폴더인지만)
func (r *supervisorRouter) suggestWorkerDir(c echo.Context) error {
	sess := r.requireVisitor(c)
	mainKey, subKey := pathParam(c, "mainKey"), pathParam(c, "subKey")
	folderID := queryFolderID(c)
	max := 0
	if s := c.QueryParam("max"); s != "" {
		var err error
		if max, err = strconv.Atoi(s); err != nil {
			panic(web.Err(400, "잘못된 max입니다"))
		}
	}
	grant, conn := r.requireDeviceConn(c, sess.Data.ID, folderID, mainKey, subKey)
	grant.require(supervisordb.PermView, c.QueryParam("dir"))
	root := grant.rootFor(c.QueryParam("dir"))
	EndTx(c)

	ctx, cancel := context.WithTimeout(c.Request().Context(), sendCallTimeout)
	defer cancel()
	res, err := conn.Call(ctx, protocol.MsgDirSuggest, protocol.DirSuggestRequest{
		Dir:    c.QueryParam("dir"),
		Prefix: c.QueryParam("prefix"),
		Max:    max,
		Root:   root,
	})
	if errors.Is(err, context.DeadlineExceeded) {
		panic(web.Err(504, "worker 응답이 없습니다"))
	}
	if err != nil {
		panic(web.Err(502, "%v", err)) // 옛 worker(DIR_SUGGEST 모름)도 여기
	}
	var out protocol.DirSuggestResponse
	if err := res.Bind(&out); err != nil {
		panic(web.Err(502, "%v", err))
	}
	if out.Err != "" {
		panicDirErr(out.Err, out.Reason)
	}
	if grant.levelFor(out.Dir) < supervisordb.PermView {
		panic(web.Err(403, "공유된 범위 밖입니다"))
	}
	return c.JSON(200, out)
}

type dirExistsRequest struct {
	FolderID int64    `json:"folderId"` // 0·없음 = 폴더 없는 주인 전용
	Path     string   `json:"path" validate:"required"`
	Names    []string `json:"names" validate:"required"`
}

// workerDirExists: 받을 폴더에 이미 있는 이름 — Q28(여러 파일 겹침) 확인 창의 근거
func (r *supervisorRouter) workerDirExists(c echo.Context) error {
	sess := r.requireSession(c)
	mainKey, subKey := pathParam(c, "mainKey"), pathParam(c, "subKey")
	var body dirExistsRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if err := c.Validate(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	grant, conn := r.requireDeviceConn(c, sess.Data.ID, body.FolderID, mainKey, subKey)
	grant.require(supervisordb.PermView, body.Path)
	root := grant.rootFor(body.Path)
	EndTx(c)

	ctx, cancel := context.WithTimeout(c.Request().Context(), sendCallTimeout)
	defer cancel()
	res, err := conn.Call(ctx, protocol.MsgDirExists, protocol.DirExistsRequest{Path: body.Path, Names: body.Names, Root: root})
	if errors.Is(err, context.DeadlineExceeded) {
		panic(web.Err(504, "worker 응답이 없습니다"))
	}
	if err != nil {
		panic(web.Err(502, "%v", err))
	}
	var out protocol.DirExistsResponse
	if err := res.Bind(&out); err != nil {
		panic(web.Err(502, "%v", err))
	}
	if out.Err != "" {
		panicDirErr(out.Err, out.Reason)
	}
	return c.JSON(200, out.Found)
}

// ===== 장비 인가 — 판정은 requireDeviceAccess 한 곳(S3(카드로 판정), REF-react-rework-s3.md) =====

// deviceQuerier: 장비 판정이 읽는 것 — *supervisordb.Queries가 채운다(시험은 가짜로, workerDir_test.go)
type deviceQuerier interface {
	deviceGetter
	nodeQuerier
	ResolveDeviceKey(ctx context.Context, arg supervisordb.ResolveDeviceKeyParams) (pgtype.Text, error)
	ListDeviceCardRoots(ctx context.Context, arg supervisordb.ListDeviceCardRootsParams) ([]supervisordb.ListDeviceCardRootsRow, error)
}

// deviceGrant: 한 사람이 한 폴더의 장비에서 갖는 자격. 주인이 아니면 roots = 닿을 수 있는 카드의 공유 뿌리들.
// ownerID = 그 장비(= 폴더)의 주인 — 실행하면 생길 process의 주인
type deviceGrant struct {
	owner   bool
	ownerID int64
	roots   []deviceRoot
}

// deviceRoot: 장비·이미지·영상 카드 하나의 공유 뿌리와 그 카드가 놓인 구역에서의 단계. file = 그 파일 하나만(이미지·영상)
type deviceRoot struct {
	path  string
	file  bool
	level int16
}

// levelFor: paths 전부가 한 카드의 공유 뿌리 아래일 때 그 단계 중 가장 높은 것(주인 40, 닿는 카드가 없으면 0).
// paths가 없으면 "닿는 카드가 하나라도 있나"(가장 높은 단계)
func (g deviceGrant) levelFor(paths ...string) int16 {
	level, _ := g.pick(paths...)
	return level
}

// rootFor: paths를 허락한 공유 뿌리 — worker가 링크를 푼 경로로 다시 확인할 기준(PathRoot). 주인 = ""(제한 없음)
func (g deviceGrant) rootFor(paths ...string) string {
	_, root := g.pick(paths...)
	return root
}

// pick: 단계가 가장 높은 카드와 그 뿌리. 같은 단계면 바깥쪽(위) 뿌리 — 재발 방지: 방문자가 뿌리 안의 링크를 열어 만든
// 안쪽 카드의 뿌리로 확인하면 링크 원본이 통째로 허락된다
func (g deviceGrant) pick(paths ...string) (int16, string) {
	if g.owner {
		return supervisordb.PermOwner, ""
	}
	level, best := supervisordb.PermBlock, ""
	for _, root := range g.roots {
		ok := true
		for _, p := range paths {
			if !board.PathUnder(root.path, p) || (root.file && !board.PathUnder(p, root.path)) {
				ok = false
				break
			}
		}
		if ok && (root.level > level || (root.level == level && level > supervisordb.PermBlock && board.PathUnder(root.path, best))) {
			level, best = root.level, root.path
		}
	}
	return level, best
}

// require: 단계가 모자라면 panic(볼 수 없음 = 404 / 미달 = 403)
func (g deviceGrant) require(min int16, paths ...string) {
	checkPerm(g.levelFor(paths...), min, "노드를 찾을 수 없습니다")
}

// ownDevice: 그 장비가 있고 주인이 ownerID인지 — 아니면 404(있는지 알려 주지 않음). 관리자 예외 없음
func ownDevice(ctx context.Context, q deviceGetter, ownerID int64, mainKey string) {
	d, err := q.GetDevice(ctx, mainKey)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if err != nil || d.OwnerUserID != ownerID {
		panic(web.Err(404, "장비를 찾을 수 없습니다"))
	}
}

// ownerRoute: folderID 0 = 폴더 없는 주인 전용 길인지. 그 길이면 요청한 사람이 장비 주인인지까지 여기서 확인한다(아니면 404).
// 권한 판정 근거: 폴더가 없으면 공유의 기준(구역 + 카드의 뿌리 경로)이 없다 -> 닿을 수 있는 사람은 장비 주인 하나뿐이다.
// 방문자·다른 회원·관리자는 전부 404 — 이 확인을 느슨하게 하면 folderId를 뺀 요청에 남의 장비가 열린다.
// folderId를 받는 장비 API는 모두 아래 두 판정(deviceAccess·deviceFolder)을 지나고, 0을 따로 다루는 곳은 여기뿐이다
func ownerRoute(ctx context.Context, q deviceGetter, userID, folderID int64, mainKey string) bool {
	if folderID != 0 {
		return false
	}
	ownDevice(ctx, q, userID, mainKey)
	return true
}

// requireDeviceAccess: 장비 디렉토리 인가 — 그 폴더에 지정된 장비가 mainKey이고(상속 포함, Q12) 요청한 사람이 닿을 수 있어야 한다.
// 닿는 길 = 폴더 주인 / 그 폴더·그 인스턴스를 보여 주는 카드(장비·이미지·영상)가 내가 든 구역 위에 있음 / folderID 0 = 장비 주인(ownerRoute).
// subKey "" = 인스턴스를 안 가림(장비 전체의 실행 목록). 경로별 단계는 돌려준 deviceGrant.require로 확인한다
func requireDeviceAccess(c echo.Context, userID, folderID int64, mainKey, subKey string) deviceGrant {
	return deviceAccess(c.Request().Context(), TxQueries(c), userID, folderID, mainKey, subKey)
}

// deviceAccess: requireDeviceAccess의 본문(요청 컨텍스트 없이 — 시험이 가짜 조회로 부름)
func deviceAccess(ctx context.Context, q deviceQuerier, userID, folderID int64, mainKey, subKey string) deviceGrant {
	if ownerRoute(ctx, q, userID, folderID, mainKey) {
		return deviceGrant{owner: true, ownerID: userID}
	}
	folder, err := q.GetNodeByID(ctx, folderID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if err != nil {
		panic(web.Err(404, "노드를 찾을 수 없습니다"))
	}
	grant := deviceGrant{owner: folder.OwnerUserID == userID, ownerID: folder.OwnerUserID}
	if !grant.owner {
		rows, err := q.ListDeviceCardRoots(ctx, supervisordb.ListDeviceCardRootsParams{UserID: userID, NodeID: folderID})
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		for _, row := range rows {
			main, sub := splitInstanceKey(row.Instance)
			if main != mainKey || (subKey != "" && sub != subKey) {
				continue
			}
			grant.roots = append(grant.roots, deviceRoot{path: row.RootPath, file: board.Kinds[row.Kind].ShowsFile, level: row.Level})
		}
		if len(grant.roots) == 0 {
			panic(web.Err(404, "노드를 찾을 수 없습니다"))
		}
	}
	if folder.Kind != supervisordb.NodeKindFolder {
		panic(web.Err(400, "폴더가 아닙니다"))
	}
	key, err := q.ResolveDeviceKey(ctx, supervisordb.ResolveDeviceKeyParams{ID: folder.ID, OwnerUserID: folder.OwnerUserID})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if !key.Valid || key.String != mainKey {
		panic(web.Err(403, "이 폴더에 지정된 장비가 아닙니다"))
	}
	requireDeviceOwner(ctx, q, mainKey, folder.OwnerUserID)
	return grant
}

// requireDeviceConn: requireDeviceAccess + 인스턴스 접속 중
func (r *supervisorRouter) requireDeviceConn(c echo.Context, userID, folderID int64, mainKey, subKey string) (deviceGrant, *transport.Conn) {
	grant := requireDeviceAccess(c, userID, folderID, mainKey, subKey)
	conn, ok := r.workers.Get(mainKey + "#" + subKey)
	if !ok {
		panic(web.Err(409, "접속 중인 인스턴스가 아닙니다"))
	}
	return grant, conn
}

// requireDeviceDir: 주인만 하는 장비 일(미등록 process·주소 옮기기)의 인가 = requireDeviceFolder + 인스턴스 접속 중
func (r *supervisorRouter) requireDeviceDir(c echo.Context, userID, folderID int64, mainKey, subKey string) *transport.Conn {
	requireDeviceFolder(c, userID, folderID, mainKey)
	conn, ok := r.workers.Get(mainKey + "#" + subKey)
	if !ok {
		panic(web.Err(409, "접속 중인 인스턴스가 아닙니다"))
	}
	return conn
}

// requireDeviceFolder: 주인만 — 연 폴더 소유자(Q5) + 그 폴더에 적용되는 device_key(상속 포함, Q12) == mainKey.
// folderID 0 = 폴더 없는 주인 전용 길: 장비 주인만(ownerRoute).
// 방문자도 닿는 일(목록·파일·전송·실행)은 requireDeviceAccess를 쓴다
func requireDeviceFolder(c echo.Context, userID, folderID int64, mainKey string) {
	deviceFolder(c.Request().Context(), TxQueries(c), userID, folderID, mainKey)
}

// deviceFolder: requireDeviceFolder의 본문(요청 컨텍스트 없이 — 시험이 가짜 조회로 부름)
func deviceFolder(ctx context.Context, q deviceQuerier, userID, folderID int64, mainKey string) {
	if ownerRoute(ctx, q, userID, folderID, mainKey) {
		return
	}
	folder, _ := nodeWithPerm(ctx, q, userID, folderID, supervisordb.PermOwner)
	if folder.Kind != supervisordb.NodeKindFolder {
		panic(web.Err(400, "폴더가 아닙니다"))
	}
	key, err := q.ResolveDeviceKey(ctx, supervisordb.ResolveDeviceKeyParams{ID: folder.ID, OwnerUserID: folder.OwnerUserID})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	if !key.Valid || key.String != mainKey {
		panic(web.Err(403, "이 폴더에 지정된 장비가 아닙니다"))
	}
	requireDeviceOwner(ctx, q, mainKey, folder.OwnerUserID)
}

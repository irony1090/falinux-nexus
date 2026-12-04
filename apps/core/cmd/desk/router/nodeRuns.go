package router

import (
	"strconv"

	deskdb "nexus/internal/desk/db/gen"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// 노드의 상태 리스트·터미널 탭(실시간-6a, 개편-3(목록 API)): 살아 있는 process + 카드가 남은 끝난 process, 그 카드가 놓인 곳.

type runResponse struct {
	Uid         string `json:"uid"`
	NodeID      *int64 `json:"nodeId"`        // null = 장비 파일 실행(폴더-4(실행))
	Name        string `json:"name"`          // 스크립트 노드 이름 — 단독 공유 process는 노드를 못 봐도 이걸로 표시. 장비 실행 = 파일 이름
	Cwd         string `json:"cwd,omitempty"` // 장비 실행만 — 경로 표시용
	Status      string `json:"status"`
	Permission  int16  `json:"permission"`
	StartedBy   string `json:"startedBy"`
	StartedByMe bool   `json:"startedByMe,omitempty"` // 내가 실행했으면 프론트가 닉네임 대신 "나"
	Terminating bool   `json:"terminating,omitempty"` // 종료 요청됨 — processResponse와 같은 뜻
	Forced      bool   `json:"forced,omitempty"`

	CardID    *int64  `json:"cardId"`           // 터미널 카드. 없으면 null(모두 닫음·고아 안전망 전) -> 누르면 그 카드로 이동
	BoardHash *string `json:"boardHash"`        // 그 카드가 놓인 탁자
	Hidden    bool    `json:"hidden,omitempty"` // 내가 치운 카드
}

// listNodeRuns: 폴더(보기 이상, id 0 = 루트 목록)의 직접 자식 스크립트 process를 평평하게 돌려준다(프론트가 nodeId로 묶음).
// ?deep=1 = 그 폴더 하위 전체(터미널 탭), id 0이면 볼 수 있는 process 전부
func (r *supervisorRouter) listNodeRuns(c echo.Context) error {
	sess := r.requireVisitor(c)
	folderID := paramID(c)
	parent := pgtype.Int8{} // id 0 = 루트 목록
	if folderID != 0 {
		requireNodePerm(c, sess.Data.ID, folderID, deskdb.PermView)
		parent = pgtype.Int8{Int64: folderID, Valid: true}
	}
	q, ctx := TxQueries(c), c.Request().Context()

	var rows []deskdb.ListVisibleRunsInFolderRow
	var err error
	if c.QueryParam("deep") == "1" {
		sub, err := q.ListVisibleRunsInSubtree(ctx, deskdb.ListVisibleRunsInSubtreeParams{UserID: sess.Data.ID, FolderID: parent})
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		rows = make([]deskdb.ListVisibleRunsInFolderRow, len(sub))
		for i, row := range sub {
			rows[i] = deskdb.ListVisibleRunsInFolderRow(row)
		}
	} else {
		rows, err = q.ListVisibleRunsInFolder(ctx, deskdb.ListVisibleRunsInFolderParams{UserID: sess.Data.ID, FolderID: parent})
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
	}
	return c.JSON(200, toRunResponses(rows, sess.Data.ID))
}

// listDeviceRuns: 루트 장비 타일 터미널 탭 = 그 장비(main_key)의 볼 수 있는 process 전부 — 이동-3(장비 목록 API), REF-worker-dir-board.md.
// ?folderId= 연 폴더(장비 디렉토리와 같은 인가, 인스턴스 접속 여부는 안 봄)
func (r *supervisorRouter) listDeviceRuns(c echo.Context) error {
	sess := r.requireVisitor(c)
	mainKey := pathParam(c, "mainKey")
	folderID, err := strconv.ParseInt(c.QueryParam("folderId"), 10, 64)
	if err != nil {
		panic(web.Err(400, "잘못된 folderId입니다"))
	}
	requireDeviceAccess(c, sess.Data.ID, folderID, mainKey, "").require(deskdb.PermView) // 그 장비의 카드가 하나라도 내게 보이면(목록은 볼 수 있는 process만)

	sub, err := TxQueries(c).ListVisibleRunsOnDevice(c.Request().Context(), deskdb.ListVisibleRunsOnDeviceParams{UserID: sess.Data.ID, MainKey: mainKey})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	rows := make([]deskdb.ListVisibleRunsInFolderRow, len(sub))
	for i, row := range sub {
		rows[i] = deskdb.ListVisibleRunsInFolderRow(row)
	}
	return c.JSON(200, toRunResponses(rows, sess.Data.ID))
}

func toRunResponses(rows []deskdb.ListVisibleRunsInFolderRow, userID int64) []runResponse {
	out := make([]runResponse, len(rows))
	for i, row := range rows {
		name, cwd := row.Name, ""
		if !row.NodeID.Valid {
			name, cwd = execName(row.Cmd, row.Args), row.Cwd
		}
		out[i] = runResponse{Uid: row.Uid, NodeID: nullID(row.NodeID), Name: name, Cwd: cwd, Status: row.Status, Permission: row.Permission,
			StartedBy: row.StartedByNickname, StartedByMe: row.StartedBy == userID,
			Terminating: row.Terminating, Forced: row.KillForced, CardID: nullID(row.CardID), Hidden: row.Hidden}
		if row.CardID.Valid {
			out[i].BoardHash = &row.BoardHash
		}
	}
	return out
}

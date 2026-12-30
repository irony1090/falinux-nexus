package router

import (
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"nexus/internal/protocol"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v4"
)

// 장비 디렉토리 경로 북마크 — 본인 것만, 장비(메인키)마다. 결정 = REF-dir-marks.md

const (
	dirMarkMax         = 50 // 계정·장비마다
	dirMarkNameMax     = 40
	dirMarkPathMaxByte = 4096
)

type dirMarkResponse struct {
	ID   int64  `json:"id"`
	Path string `json:"path"`
	Name string `json:"name"` // "" = 폴더 이름 자동
}

func (r *supervisorRouter) mountDirMarks(e *echo.Group) {
	g := e.Group("/dir-marks")
	g.GET("", r.listDirMarks)
	g.POST("", r.addDirMark)
	g.PATCH("/:id", r.renameDirMark)
	g.DELETE("/:id", r.deleteDirMark)
}

func readDirMarks(c echo.Context, userID int64, mainKey string) []dirMarkResponse {
	rows, err := TxQueries(c).ListDirMarks(c.Request().Context(), supervisordb.ListDirMarksParams{UserID: userID, MainKey: mainKey})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	out := make([]dirMarkResponse, 0, len(rows))
	for _, m := range rows {
		out = append(out, dirMarkResponse{ID: m.ID, Path: m.Path, Name: m.Name})
	}
	return out
}

// dirMarksChanged: 그 장비의 새 목록을 응답하고, 같은 계정의 다른 탭에는 다시 읽으라는 신호만
func (r *supervisorRouter) dirMarksChanged(c echo.Context, userID int64, mainKey string) error {
	AfterCommit(c, func() {
		r.publishUser(userID, protocol.MsgDirMarkChange, protocol.DirMarkChangeEvent{MainKey: mainKey})
	})
	return c.JSON(http.StatusOK, readDirMarks(c, userID, mainKey))
}

// GET /dir-marks?mainKey= — 추가한 순서
func (r *supervisorRouter) listDirMarks(c echo.Context) error {
	sess := r.requireSession(c)
	return c.JSON(http.StatusOK, readDirMarks(c, sess.Data.ID, c.QueryParam("mainKey")))
}

type dirMarkAddRequest struct {
	MainKey  string `json:"mainKey" validate:"required"`
	SubKey   string `json:"subKey" validate:"required"`
	FolderID int64  `json:"folderId"` // 0·없음 = 폴더 없는 주인 전용
	Path     string `json:"path" validate:"required"`
}

// POST /dir-marks — 지금 볼 수 있는 폴더만(목록 보기와 같은 판정). 이미 있으면 그대로
func (r *supervisorRouter) addDirMark(c echo.Context) error {
	sess := r.requireSession(c)
	userID := sess.Data.ID
	body := bindBody[dirMarkAddRequest](c)
	if len(body.Path) > dirMarkPathMaxByte || strings.ContainsRune(body.Path, 0) || !utf8.ValidString(body.Path) {
		panic(web.Err(400, "북마크할 수 없는 경로입니다"))
	}
	requireDeviceAccess(c, userID, body.FolderID, body.MainKey, body.SubKey).require(supervisordb.PermView, body.Path)

	ctx, q := c.Request().Context(), TxQueries(c)
	if err := q.LockDirMarks(ctx, userID); err != nil {
		panic(web.Err(500, "%v", err))
	}
	err := q.AddDirMark(ctx, supervisordb.AddDirMarkParams{UserID: userID, MainKey: body.MainKey, Path: body.Path})
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23503" { // 폴더에 지정만 남고 지워진 장비
		panic(web.Err(404, "장비를 찾을 수 없습니다"))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	// 넣은 뒤 셈: 이미 있던 경로는 꽉 찼어도 통과, 넘으면 panic으로 되돌려짐
	n, err := q.CountDirMarks(ctx, supervisordb.CountDirMarksParams{UserID: userID, MainKey: body.MainKey})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if n > dirMarkMax {
		panic(web.Err(400, "북마크는 장비마다 %d개까지입니다", dirMarkMax))
	}
	return r.dirMarksChanged(c, userID, body.MainKey)
}

type dirMarkRenameRequest struct {
	Name string `json:"name"`
}

// PATCH /dir-marks/:id {name} — 빈 이름 = 폴더 이름 자동으로 되돌림
func (r *supervisorRouter) renameDirMark(c echo.Context) error {
	sess := r.requireSession(c)
	name := strings.TrimSpace(bindBody[dirMarkRenameRequest](c).Name)
	if utf8.RuneCountInString(name) > dirMarkNameMax || strings.ContainsRune(name, 0) || !utf8.ValidString(name) {
		panic(web.Err(400, "북마크 이름은 %d자까지입니다", dirMarkNameMax))
	}
	m, err := TxQueries(c).RenameDirMark(c.Request().Context(), supervisordb.RenameDirMarkParams{ID: paramID(c), UserID: sess.Data.ID, Name: name})
	return r.dirMarkDone(c, sess.Data.ID, m, err)
}

// DELETE /dir-marks/:id
func (r *supervisorRouter) deleteDirMark(c echo.Context) error {
	sess := r.requireSession(c)
	m, err := TxQueries(c).DeleteDirMark(c.Request().Context(), supervisordb.DeleteDirMarkParams{ID: paramID(c), UserID: sess.Data.ID})
	return r.dirMarkDone(c, sess.Data.ID, m, err)
}

func (r *supervisorRouter) dirMarkDone(c echo.Context, userID int64, m supervisordb.DirMark, err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(404, "북마크를 찾을 수 없습니다"))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return r.dirMarksChanged(c, userID, m.MainKey)
}

package router

import (
	"errors"
	"math"

	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/labstack/echo/v4"
)

// 영상 이어보기 위치(S1(이어보기), REF-video-view.md) — 키 = 파일(instance+path), 계정마다. 내 행만 읽고 쓰므로 세션만
// F4-1(공용 바탕)에서 되살림: S0에서 옛 타일 파일과 같이 빠졌던 것(REF-react-rework-f4.md)

func (r *supervisorRouter) mountViewers(e *echo.Group) {
	e.GET("/viewers/video/position", r.getVideoPosition)
	e.PUT("/viewers/video/position", r.saveVideoPosition)
}

type videoPosResponse struct {
	Pos *float64 `json:"pos"` // null = 저장된 위치 없음
}

type videoPosRequest struct {
	Instance string  `json:"instance" validate:"required"`
	Path     string  `json:"path" validate:"required"`
	Pos      float64 `json:"pos"`
}

// GET /viewers/video/position?instance&path
func (r *supervisorRouter) getVideoPosition(c echo.Context) error {
	sess := r.requireVisitor(c)
	pos, err := TxQueries(c).GetVideoPosition(c.Request().Context(), supervisordb.GetVideoPositionParams{
		UserID: sess.Data.ID, Instance: c.QueryParam("instance"), Path: c.QueryParam("path"),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return c.JSON(200, videoPosResponse{})
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(200, videoPosResponse{Pos: &pos})
}

// PUT /viewers/video/position — 그 파일의 영상 카드가 내게 보이지 않으면 저장 안 함(204, 닫힌 뒤 늦게 온 저장)
func (r *supervisorRouter) saveVideoPosition(c echo.Context) error {
	sess := r.requireSession(c)
	body := bindBody[videoPosRequest](c)
	if !isVideoPath(body.Path) {
		panic(web.Err(415, "영상 형식이 아닙니다"))
	}
	if body.Pos < 0 || math.IsNaN(body.Pos) || math.IsInf(body.Pos, 0) {
		panic(web.Err(400, "잘못된 위치입니다"))
	}
	n, err := TxQueries(c).SaveVideoPosition(c.Request().Context(), supervisordb.SaveVideoPositionParams{
		UserID: sess.Data.ID, Instance: body.Instance, Path: body.Path, Pos: body.Pos, Kinds: viewerKinds(),
	})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if n == 0 {
		return c.NoContent(204)
	}
	return c.NoContent(200)
}

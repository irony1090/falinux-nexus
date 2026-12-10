package router

import (
	"context"
	"strings"

	"nexus/internal/protocol"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// 옛 보드·공유·타일 파일에서 순수 계산만 복사한 도우미(보드와 무관)

func bindBody[T any](c echo.Context) T {
	var body T
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if err := c.Validate(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	return body
}

// nodeName: 알림 문구용 — 권한 판정은 부르는 쪽에서 이미 끝남
func nodeName(ctx context.Context, q *supervisordb.Queries, nodeID int64) string {
	n, err := q.GetNodeByID(ctx, nodeID)
	if err != nil {
		return ""
	}
	return n.Name
}

// execName: 장비 실행 이름 — 편집 = "편집 <파일 이름>", 그 밖은 fileBase
func execName(cmd string, args []string) string {
	if cmd == protocol.PlaceholderWorkerEditor && len(args) > 0 {
		return "편집 " + fileBase(args[0])
	}
	return fileBase(cmd)
}

// fileBase: 경로 끝 이름 — worker가 Windows일 수 있어 `\`도 구분자로. "여기서 셸" = "셸", 편집 = "편집"
func fileBase(p string) string {
	switch p {
	case protocol.PlaceholderWorkerShell:
		return "셸"
	case protocol.PlaceholderWorkerEditor:
		return "편집"
	}
	return p[strings.LastIndexAny(p, `/\`)+1:]
}

// nullID: NULL 가능 id -> 포인터(NULL = nil)
func nullID(v pgtype.Int8) *int64 {
	if !v.Valid {
		return nil
	}
	return &v.Int64
}

package router

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"strings"

	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// GE(전역 환경 변수) — 관리자가 정하는 모든 회원 셸의 환경 변수와 서버 값 직접 값. 결정 → REF-global-env.md

const (
	envPushURL      = "NEXUS_PUSH_URL"
	envServiceGuide = "NEXUS_SERVICE_GUIDE"
)

var (
	serverEnvNames = []string{envPushURL, envServiceGuide}                     // 서버 값: 직접 값이 없으면 자동(GE-3)
	fixedEnvNames  = []string{"TERM", pushLinkEnv, agentTokenEnv, agentURLEnv} // 관리하지 않는 값(worker·카드가 정함)
)

type serverEnvItem struct {
	Name  string  `json:"name"`
	Value *string `json:"value"` // 직접 값, null = 자동
	Auto  *string `json:"auto"`  // 지금 계산한 자동 값, null = 자동으로는 안 들어감
}

type globalVarItem struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	Value     string `json:"value"`
	Enabled   bool   `json:"enabled"`
	UpdatedAt int64  `json:"updatedAt"`
}

type globalEnvResponse struct {
	Server []serverEnvItem `json:"server"`
	Vars   []globalVarItem `json:"vars"`
}

type globalVarCreateRequest struct {
	Name    string `json:"name"`
	Value   string `json:"value"`
	Enabled *bool  `json:"enabled"`
}

type globalVarPatchRequest struct {
	Name    *string `json:"name"`
	Value   *string `json:"value"`
	Enabled *bool   `json:"enabled"`
}

type serverEnvRequest struct {
	Value *string `json:"value"`
}

func (r *supervisorRouter) mountGlobalEnv(api *echo.Group) {
	g := api.Group("/admin/env")
	g.GET("", r.adminGetGlobalEnv)
	g.POST("", r.adminCreateGlobalVar)
	g.PATCH("/:id", r.adminPatchGlobalVar)
	g.DELETE("/:id", r.adminDeleteGlobalVar)
	g.PUT("/server/:name", r.adminPutServerEnv)
}

func inNames(names []string, name string) bool {
	return slices.ContainsFunc(names, func(n string) bool { return strings.EqualFold(n, name) })
}

// ===== 셸에 넣는 값 =====

// shellEnv: 새 셸에 넣는 사용자 값. 핸들러용 — 인가 트랜잭션 안에서(EndTx 전에) 부른다
func shellEnv(c echo.Context, userID int64, ids *[]int64) []string {
	env, err := shellEnvAt(c.Request().Context(), TxQueries(c), pushBase(c), userID, ids)
	if errors.Is(err, errEnvPreset) {
		panic(web.Err(400, "%v", err))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return env
}

// shellEnvAt: 앞이 이김(worker addOnlyEnv는 앞의 것을 남기고, 장비 자신의 환경이 그보다 앞) — GE-4: 서버 값 > 회원 프리셋 > 관리자 변수.
// base = 이 서버의 바깥 주소(pushBase). 요청 없이도 부른다(에이전트 도구가 여는 셸)
func shellEnvAt(ctx context.Context, q *supervisordb.Queries, base string, userID int64, ids *[]int64) ([]string, error) {
	rows, err := q.ListGlobalEnv(ctx)
	if err != nil {
		return nil, err
	}
	env := []string{}
	for _, s := range serverEnvAt(ctx, q, base, rows) {
		if v := s.Value; v != nil {
			env = append(env, s.Name+"="+*v)
		} else if a := s.Auto; a != nil {
			env = append(env, s.Name+"="+*a)
		}
	}
	if base != "" {
		env = append(env, agentURLEnv+"="+base+APIPrefix+agentMCPPath)
	}
	run, err := runEnv(ctx, q, userID, ids)
	if err != nil {
		return nil, err
	}
	env = append(env, run...)
	for _, g := range rows {
		if g.Enabled && !inNames(serverEnvNames, g.Name) && !inNames(fixedEnvNames, g.Name) {
			env = append(env, g.Name+"="+g.Value)
		}
	}
	return env, nil
}

func listGlobalEnv(c echo.Context) []supervisordb.GlobalEnv {
	rows, err := TxQueries(c).ListGlobalEnv(c.Request().Context())
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return rows
}

// serverEnvOf: 서버 값마다 직접 값(행)과 자동 값. 자동 = PUBLIC_URL, 없으면 요청의 Origin 기준(PL2(주소 자동 주입)), 안내는 guide 페이지가 공개일 때만(SG)
func serverEnvOf(c echo.Context, rows []supervisordb.GlobalEnv) []serverEnvItem {
	return serverEnvAt(c.Request().Context(), TxQueries(c), pushBase(c), rows)
}

func serverEnvAt(ctx context.Context, q *supervisordb.Queries, base string, rows []supervisordb.GlobalEnv) []serverEnvItem {
	out := make([]serverEnvItem, len(serverEnvNames))
	for i, name := range serverEnvNames {
		out[i].Name = name
		if j := slices.IndexFunc(rows, func(g supervisordb.GlobalEnv) bool { return strings.EqualFold(g.Name, name) }); j >= 0 {
			out[i].Value = &rows[j].Value
		}
		if base == "" {
			continue
		}
		switch name {
		case envPushURL:
			a := base + APIPrefix + "/push/send"
			out[i].Auto = &a
		case envServiceGuide:
			if ok, err := q.SitePagePublic(ctx, serviceGuideSlug); err == nil && ok {
				a := base + "/page/" + serviceGuideSlug
				out[i].Auto = &a
			}
		}
	}
	return out
}

// ===== 관리자 API =====

func (r *supervisorRouter) adminGetGlobalEnv(c echo.Context) error {
	r.requireAdmin(c)
	rows := listGlobalEnv(c)
	vars := []globalVarItem{}
	for _, g := range rows {
		if !inNames(serverEnvNames, g.Name) {
			vars = append(vars, globalVarOut(g))
		}
	}
	return c.JSON(200, globalEnvResponse{Server: serverEnvOf(c, rows), Vars: vars})
}

func (r *supervisorRouter) adminCreateGlobalVar(c echo.Context) error {
	uid := r.requireAdmin(c)
	body := bindBody[globalVarCreateRequest](c)
	name := checkGlobalVarName(c, 0, body.Name)
	checkVarValue(body.Value)
	g, err := TxQueries(c).CreateGlobalEnv(c.Request().Context(), supervisordb.CreateGlobalEnvParams{
		Name: name, Value: body.Value, Enabled: body.Enabled == nil || *body.Enabled, UpdatedBy: pgtype.Int8{Int64: uid, Valid: true},
	})
	if err != nil {
		panic(envWriteErr(err))
	}
	return c.JSON(201, globalVarOut(g))
}

func (r *supervisorRouter) adminPatchGlobalVar(c echo.Context) error {
	uid := r.requireAdmin(c)
	body := bindBody[globalVarPatchRequest](c)
	g := requireGlobalVar(c)
	if body.Name != nil {
		g.Name = checkGlobalVarName(c, g.ID, *body.Name)
	}
	if body.Value != nil {
		checkVarValue(*body.Value)
		g.Value = *body.Value
	}
	if body.Enabled != nil {
		g.Enabled = *body.Enabled
	}
	out, err := TxQueries(c).UpdateGlobalEnv(c.Request().Context(), supervisordb.UpdateGlobalEnvParams{
		ID: g.ID, Name: g.Name, Value: g.Value, Enabled: g.Enabled, UpdatedBy: pgtype.Int8{Int64: uid, Valid: true},
	})
	if err != nil {
		panic(envWriteErr(err))
	}
	return c.JSON(200, globalVarOut(out))
}

func (r *supervisorRouter) adminDeleteGlobalVar(c echo.Context) error {
	r.requireAdmin(c)
	g := requireGlobalVar(c)
	if _, err := TxQueries(c).DeleteGlobalEnv(c.Request().Context(), g.ID); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.NoContent(204)
}

// PUT /admin/env/server/:name {value} — null·” = 자동으로 되돌림
func (r *supervisorRouter) adminPutServerEnv(c echo.Context) error {
	uid := r.requireAdmin(c)
	name := c.Param("name")
	if !slices.Contains(serverEnvNames, name) {
		panic(web.Err(404, "서버 값이 아닙니다"))
	}
	body := bindBody[serverEnvRequest](c)
	q, ctx := TxQueries(c), c.Request().Context()
	if body.Value == nil || *body.Value == "" {
		if err := q.ClearServerEnv(ctx, name); err != nil {
			panic(web.Err(500, "%v", err))
		}
	} else {
		checkVarValue(*body.Value)
		if _, err := q.SetServerEnv(ctx, supervisordb.SetServerEnvParams{Name: name, Value: *body.Value, UpdatedBy: pgtype.Int8{Int64: uid, Valid: true}}); err != nil {
			panic(web.Err(500, "%v", err))
		}
	}
	items := serverEnvOf(c, listGlobalEnv(c))
	return c.JSON(200, items[slices.Index(serverEnvNames, name)])
}

// ===== 검사 =====

func checkGlobalVarName(c echo.Context, selfID int64, raw string) string {
	name := strings.TrimSpace(raw)
	if !envVarNameRe.MatchString(name) {
		panic(web.Err(400, "이름은 영문·숫자·_ 만 쓰고 숫자로 시작할 수 없습니다(128자까지)"))
	}
	if inNames(fixedEnvNames, name) {
		panic(web.Err(400, "%s는 정해져 들어가므로 쓸 수 없습니다", strings.ToUpper(name)))
	}
	if inNames(serverEnvNames, name) {
		panic(web.Err(400, "%s는 서버 값에서 고칩니다", strings.ToUpper(name)))
	}
	taken, err := TxQueries(c).GlobalEnvNameTaken(c.Request().Context(), supervisordb.GlobalEnvNameTakenParams{Name: name, ID: selfID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if taken {
		panic(web.Err(409, "같은 이름의 변수가 있습니다"))
	}
	return name
}

// requireGlobalVar: 관리자 변수 행(서버 값 행은 이 길로 못 고침 = 404)
func requireGlobalVar(c echo.Context) supervisordb.GlobalEnv {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		panic(web.Err(400, "잘못된 변수 번호입니다"))
	}
	g, err := TxQueries(c).GetGlobalEnv(c.Request().Context(), id)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && inNames(serverEnvNames, g.Name)) {
		panic(web.Err(404, "변수를 찾을 수 없습니다"))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return g
}

func globalVarOut(g supervisordb.GlobalEnv) globalVarItem {
	return globalVarItem{ID: g.ID, Name: g.Name, Value: g.Value, Enabled: g.Enabled, UpdatedAt: unixOf(g.UpdatedAt)}
}

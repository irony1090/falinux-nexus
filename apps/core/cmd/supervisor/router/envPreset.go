package router

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf8"

	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/transport"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/labstack/echo/v4"
)

// shell 환경 변수 프리셋 — 본인 것만(남의 id = 404). 결정·계약 = REF-user-env.md

const (
	envPresetMax    = 32
	envVarMax       = 64
	envNameMaxRunes = 40
	envValueMax     = 4096
)

var envVarNameRe = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]{0,127}$`)

type envVarResponse struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Value   string `json:"value"`
	Enabled bool   `json:"enabled"`
}

type envPresetResponse struct {
	ID        int64            `json:"id"`
	Name      string           `json:"name"`
	IsDefault bool             `json:"isDefault"`
	Vars      []envVarResponse `json:"vars"`
}

type envDeviceResponse struct {
	Instance string   `json:"instance"`
	OS       string   `json:"os"`
	Names    []string `json:"names"` // null = 옛 worker(확인 불가)
}

func (r *supervisorRouter) mountEnvPresets(e *echo.Group) {
	g := e.Group("/env-presets")
	g.GET("", r.listEnvPresets)
	g.POST("", r.createEnvPreset)
	g.GET("/devices", r.listEnvDevices)
	g.PUT("/order", r.orderEnvPresets)
	g.PATCH("/:id", r.updateEnvPreset)
	g.DELETE("/:id", r.deleteEnvPreset)
	g.POST("/:id/copy", r.copyEnvPreset)
	g.POST("/:id/vars", r.createEnvVar)
	v := e.Group("/env-vars")
	v.PATCH("/:id", r.updateEnvVar)
	v.DELETE("/:id", r.deleteEnvVar)
}

func newEnvVarResponse(v supervisordb.EnvVar) envVarResponse {
	return envVarResponse{ID: v.ID, Name: v.Name, Value: v.Value, Enabled: v.Enabled}
}

// readEnvPresets: 목록 순서(위쪽이 이김) 그대로
func readEnvPresets(c echo.Context, userID int64) []envPresetResponse {
	ctx, q := c.Request().Context(), TxQueries(c)
	presets, err := q.ListEnvPresets(ctx, userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	vars, err := q.ListEnvVarsOfUser(ctx, userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	by := map[int64][]envVarResponse{}
	for _, v := range vars {
		by[v.PresetID] = append(by[v.PresetID], newEnvVarResponse(v))
	}
	out := make([]envPresetResponse, 0, len(presets))
	for _, p := range presets {
		out = append(out, envPresetOut(p, by[p.ID]))
	}
	return out
}

func envPresetOut(p supervisordb.EnvPreset, vars []envVarResponse) envPresetResponse {
	if vars == nil {
		vars = []envVarResponse{}
	}
	return envPresetResponse{ID: p.ID, Name: p.Name, IsDefault: p.IsDefault, Vars: vars}
}

func readEnvPreset(c echo.Context, p supervisordb.EnvPreset) envPresetResponse {
	rows, err := TxQueries(c).ListEnvVars(c.Request().Context(), p.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	vars := make([]envVarResponse, 0, len(rows))
	for _, v := range rows {
		vars = append(vars, newEnvVarResponse(v))
	}
	return envPresetOut(p, vars)
}

func requireEnvPreset(c echo.Context, userID int64) supervisordb.EnvPreset {
	p, err := TxQueries(c).GetEnvPreset(c.Request().Context(), supervisordb.GetEnvPresetParams{ID: paramID(c), UserID: userID})
	if errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(404, "프리셋을 찾을 수 없습니다"))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return p
}

// checkPresetName: 앞뒤 공백을 뺀 이름(1~40자), 겹치면 409
func checkPresetName(c echo.Context, userID, selfID int64, raw string) string {
	name := strings.TrimSpace(raw)
	if n := utf8.RuneCountInString(name); n == 0 || n > envNameMaxRunes {
		panic(web.Err(400, "프리셋 이름은 1~%d자입니다", envNameMaxRunes))
	}
	taken, err := TxQueries(c).EnvPresetNameTaken(c.Request().Context(), supervisordb.EnvPresetNameTakenParams{UserID: userID, Name: name, ID: selfID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if taken {
		panic(web.Err(409, "같은 이름의 프리셋이 있습니다"))
	}
	return name
}

// checkVarName: 형식 + 막는 이름(NEXUS_*·TERM — supervisor·worker가 shell에 주는 값) + 프리셋 안 겹침(대소문자 무시)
func checkVarName(c echo.Context, presetID, selfID int64, name string) {
	if !envVarNameRe.MatchString(name) {
		panic(web.Err(400, "이름은 영문·숫자·_ 만 쓰고 숫자로 시작할 수 없습니다(128자까지)"))
	}
	if up := strings.ToUpper(name); strings.HasPrefix(up, "NEXUS_") || up == "TERM" {
		panic(web.Err(400, "NEXUS_로 시작하는 이름과 TERM은 쓸 수 없습니다"))
	}
	taken, err := TxQueries(c).EnvVarNameTaken(c.Request().Context(), supervisordb.EnvVarNameTakenParams{PresetID: presetID, ID: selfID, Name: name})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if taken {
		panic(web.Err(409, "이 프리셋에 같은 이름의 변수가 있습니다"))
	}
}

func checkVarValue(v string) {
	if len(v) > envValueMax {
		panic(web.Err(400, "값은 %d바이트까지입니다", envValueMax))
	}
	if strings.ContainsRune(v, 0) || !utf8.ValidString(v) {
		panic(web.Err(400, "값에 쓸 수 없는 문자가 있습니다"))
	}
}

// envWriteErr: 확인과 저장 사이 다른 요청이 같은 이름을 먼저 쓴 경우(UNIQUE 위반) = 409
func envWriteErr(err error) web.ClientError {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return web.Err(409, "같은 이름이 이미 있습니다")
	}
	return web.Err(500, "%v", err)
}

// GET /env-presets
func (r *supervisorRouter) listEnvPresets(c echo.Context) error {
	sess := r.requireSession(c)
	return c.JSON(http.StatusOK, readEnvPresets(c, sess.Data.ID))
}

type envPresetCreateRequest struct {
	Name string `json:"name"`
}

// POST /env-presets {name} — 맨 아래에 붙음
func (r *supervisorRouter) createEnvPreset(c echo.Context) error {
	sess := r.requireSession(c)
	userID := sess.Data.ID
	body := bindBody[envPresetCreateRequest](c)
	ctx, q := c.Request().Context(), TxQueries(c)
	if n, err := q.CountEnvPresets(ctx, userID); err != nil {
		panic(web.Err(500, "%v", err))
	} else if n >= envPresetMax {
		panic(web.Err(400, "프리셋은 %d개까지입니다", envPresetMax))
	}
	name := checkPresetName(c, userID, 0, body.Name)
	p, err := q.CreateEnvPreset(ctx, supervisordb.CreateEnvPresetParams{UserID: userID, Name: name})
	if err != nil {
		panic(envWriteErr(err))
	}
	return c.JSON(http.StatusOK, envPresetOut(p, nil))
}

type envPresetUpdateRequest struct {
	Name      *string `json:"name"`
	IsDefault *bool   `json:"isDefault"`
}

// PATCH /env-presets/:id {name?, isDefault?}
func (r *supervisorRouter) updateEnvPreset(c echo.Context) error {
	sess := r.requireSession(c)
	userID := sess.Data.ID
	p := requireEnvPreset(c, userID)
	body := bindBody[envPresetUpdateRequest](c)
	name, def := p.Name, p.IsDefault
	if body.Name != nil {
		name = checkPresetName(c, userID, p.ID, *body.Name)
	}
	if body.IsDefault != nil {
		def = *body.IsDefault
	}
	np, err := TxQueries(c).UpdateEnvPreset(c.Request().Context(), supervisordb.UpdateEnvPresetParams{ID: p.ID, UserID: userID, Name: name, IsDefault: def})
	if err != nil {
		panic(envWriteErr(err))
	}
	return c.JSON(http.StatusOK, readEnvPreset(c, np))
}

// DELETE /env-presets/:id — 변수는 FK로 같이 지워짐
func (r *supervisorRouter) deleteEnvPreset(c echo.Context) error {
	sess := r.requireSession(c)
	p := requireEnvPreset(c, sess.Data.ID)
	if _, err := TxQueries(c).DeleteEnvPreset(c.Request().Context(), supervisordb.DeleteEnvPresetParams{ID: p.ID, UserID: sess.Data.ID}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.NoContent(http.StatusNoContent)
}

// POST /env-presets/:id/copy — 원본 바로 아래, 이름 "<원본> 복사"(겹치면 " 2"…), 기본 표시는 안 옮김
func (r *supervisorRouter) copyEnvPreset(c echo.Context) error {
	sess := r.requireSession(c)
	userID := sess.Data.ID
	src := requireEnvPreset(c, userID)
	ctx, q := c.Request().Context(), TxQueries(c)
	if n, err := q.CountEnvPresets(ctx, userID); err != nil {
		panic(web.Err(500, "%v", err))
	} else if n >= envPresetMax {
		panic(web.Err(400, "프리셋은 %d개까지입니다", envPresetMax))
	}
	name := ""
	for i := 1; ; i++ {
		cand := src.Name + " 복사"
		if i > 1 {
			cand = fmt.Sprintf("%s %d", cand, i)
		}
		if r := []rune(cand); len(r) > envNameMaxRunes {
			cand = string(r[len(r)-envNameMaxRunes:])
		}
		taken, err := q.EnvPresetNameTaken(ctx, supervisordb.EnvPresetNameTakenParams{UserID: userID, Name: cand, ID: 0})
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
		if !taken {
			name = cand
			break
		}
	}
	if err := q.ShiftEnvPresetsBelow(ctx, supervisordb.ShiftEnvPresetsBelowParams{UserID: userID, Sort: src.Sort}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	p, err := q.InsertEnvPresetAt(ctx, supervisordb.InsertEnvPresetAtParams{UserID: userID, Name: name, Sort: src.Sort + 1})
	if err != nil {
		panic(envWriteErr(err))
	}
	if err := q.CopyEnvVars(ctx, supervisordb.CopyEnvVarsParams{ToID: p.ID, FromID: src.ID}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(http.StatusOK, readEnvPreset(c, p))
}

type envOrderRequest struct {
	IDs []int64 `json:"ids"`
}

// PUT /env-presets/order {ids} — 내 프리셋 전부를 새 순서로(빠지거나 남의 id = 400)
func (r *supervisorRouter) orderEnvPresets(c echo.Context) error {
	sess := r.requireSession(c)
	userID := sess.Data.ID
	body := bindBody[envOrderRequest](c)
	ctx, q := c.Request().Context(), TxQueries(c)
	cur, err := q.ListEnvPresets(ctx, userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	mine := make(map[int64]bool, len(cur))
	for _, p := range cur {
		mine[p.ID] = true
	}
	seen := map[int64]bool{}
	for _, id := range body.IDs {
		if !mine[id] || seen[id] {
			panic(web.Err(400, "프리셋 목록이 맞지 않습니다"))
		}
		seen[id] = true
	}
	if len(seen) != len(mine) {
		panic(web.Err(400, "프리셋 목록이 맞지 않습니다"))
	}
	for i, id := range body.IDs {
		if err := q.SetEnvPresetSort(ctx, supervisordb.SetEnvPresetSortParams{ID: id, UserID: userID, Sort: int32(i + 1)}); err != nil {
			panic(web.Err(500, "%v", err))
		}
	}
	return c.JSON(http.StatusOK, readEnvPresets(c, userID))
}

type envVarCreateRequest struct {
	Name    string `json:"name"`
	Value   string `json:"value"`
	Enabled *bool  `json:"enabled"`
}

// POST /env-presets/:id/vars {name, value, enabled?}
func (r *supervisorRouter) createEnvVar(c echo.Context) error {
	sess := r.requireSession(c)
	p := requireEnvPreset(c, sess.Data.ID)
	body := bindBody[envVarCreateRequest](c)
	ctx, q := c.Request().Context(), TxQueries(c)
	if n, err := q.CountEnvVars(ctx, p.ID); err != nil {
		panic(web.Err(500, "%v", err))
	} else if n >= envVarMax {
		panic(web.Err(400, "프리셋 하나에 변수는 %d개까지입니다", envVarMax))
	}
	checkVarName(c, p.ID, 0, body.Name)
	checkVarValue(body.Value)
	enabled := body.Enabled == nil || *body.Enabled
	v, err := q.CreateEnvVar(ctx, supervisordb.CreateEnvVarParams{PresetID: p.ID, Name: body.Name, Value: body.Value, Enabled: enabled})
	if err != nil {
		panic(envWriteErr(err))
	}
	return c.JSON(http.StatusOK, newEnvVarResponse(v))
}

func requireEnvVar(c echo.Context, userID int64) supervisordb.EnvVar {
	v, err := TxQueries(c).GetEnvVarOfUser(c.Request().Context(), supervisordb.GetEnvVarOfUserParams{ID: paramID(c), UserID: userID})
	if errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(404, "변수를 찾을 수 없습니다"))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return v
}

type envVarUpdateRequest struct {
	Name    *string `json:"name"`
	Value   *string `json:"value"`
	Enabled *bool   `json:"enabled"`
}

// PATCH /env-vars/:id {name?, value?, enabled?}
func (r *supervisorRouter) updateEnvVar(c echo.Context) error {
	sess := r.requireSession(c)
	v := requireEnvVar(c, sess.Data.ID)
	body := bindBody[envVarUpdateRequest](c)
	name, value, enabled := v.Name, v.Value, v.Enabled
	if body.Name != nil {
		checkVarName(c, v.PresetID, v.ID, *body.Name)
		name = *body.Name
	}
	if body.Value != nil {
		checkVarValue(*body.Value)
		value = *body.Value
	}
	if body.Enabled != nil {
		enabled = *body.Enabled
	}
	nv, err := TxQueries(c).UpdateEnvVar(c.Request().Context(), supervisordb.UpdateEnvVarParams{ID: v.ID, Name: name, Value: value, Enabled: enabled})
	if err != nil {
		panic(envWriteErr(err))
	}
	return c.JSON(http.StatusOK, newEnvVarResponse(nv))
}

// DELETE /env-vars/:id
func (r *supervisorRouter) deleteEnvVar(c echo.Context) error {
	sess := r.requireSession(c)
	v := requireEnvVar(c, sess.Data.ID)
	if err := TxQueries(c).DeleteEnvVar(c.Request().Context(), v.ID); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.NoContent(http.StatusNoContent)
}

// GET /env-presets/devices — 내 장비 중 지금 접속한 instance의 env 이름 목록(값은 worker가 안 보냄)
func (r *supervisorRouter) listEnvDevices(c echo.Context) error {
	sess := r.requireSession(c)
	devices, err := TxQueries(c).ListDevicesByOwner(c.Request().Context(), sess.Data.ID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	mains := make(map[string]bool, len(devices))
	for _, d := range devices {
		mains[d.MainKey] = true
	}
	out := []envDeviceResponse{}
	for _, w := range r.workers.FindAll(func(key string, _ *transport.Conn) bool {
		main, _ := splitInstanceKey(key)
		return mains[main]
	}) {
		os, _ := r.workerOS.Get(w.Key)
		names, _ := r.workerEnv.Get(w.Key)
		out = append(out, envDeviceResponse{Instance: w.Key, OS: os, Names: names})
	}
	return c.JSON(http.StatusOK, out)
}

// runEnv: 실행에 넣을 "KEY=VALUE" 목록. ids nil = 기본 프리셋, 아니면 그 프리셋만(남의 id = 400).
// 합치는 순서 = 목록 순서(위쪽이 이김, E6(이름 겹침)) — 보낸 id 순서와 무관. 이름 비교는 대소문자 무시(Windows)
// envQuerier: runEnv가 읽는 조회(시험에서 가짜로 바꿈)
type envQuerier interface {
	ListEnvPresets(ctx context.Context, userID int64) ([]supervisordb.EnvPreset, error)
	ListEnvVarsOfUser(ctx context.Context, userID int64) ([]supervisordb.EnvVar, error)
}

func runEnv(ctx context.Context, q envQuerier, userID int64, ids *[]int64) ([]string, error) {
	presets, err := q.ListEnvPresets(ctx, userID)
	if err != nil {
		return nil, err
	}
	pick := map[int64]bool{}
	if ids == nil {
		for _, p := range presets {
			if p.IsDefault {
				pick[p.ID] = true
			}
		}
	} else {
		mine := make(map[int64]bool, len(presets))
		for _, p := range presets {
			mine[p.ID] = true
		}
		for _, id := range *ids {
			if !mine[id] {
				return nil, errEnvPreset
			}
			pick[id] = true
		}
	}
	if len(pick) == 0 {
		return nil, nil
	}
	vars, err := q.ListEnvVarsOfUser(ctx, userID)
	if err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	var out []string
	for _, v := range vars {
		up := strings.ToUpper(v.Name)
		if !pick[v.PresetID] || !v.Enabled || seen[up] {
			continue
		}
		seen[up] = true
		out = append(out, v.Name+"="+v.Value)
	}
	return out, nil
}

var errEnvPreset = errors.New("고른 프리셋을 찾을 수 없습니다")

// requireRunEnv: 핸들러용 — 인가 트랜잭션 안에서(EndTx 전에) 부른다
func requireRunEnv(c echo.Context, userID int64, ids *[]int64) []string {
	env, err := runEnv(c.Request().Context(), TxQueries(c), userID, ids)
	if errors.Is(err, errEnvPreset) {
		panic(web.Err(400, "%v", err))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return env
}

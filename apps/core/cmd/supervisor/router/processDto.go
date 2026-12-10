package router

import (
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/labstack/echo/v4"
)

// process 응답 DTO + DTO↔pgtype 변환. 핸들러는 processApi.go. nodeDto.go와 대칭.

type processResponse struct {
	Uid         string   `json:"uid"`
	Type        string   `json:"type"`
	NodeID      *int64   `json:"nodeId"`
	DeviceKey   string   `json:"deviceKey"`
	Cmd         string   `json:"cmd"`
	Args        []string `json:"args"`
	Env         []string `json:"env"`
	Cwd         string   `json:"cwd"`
	Rows        int16    `json:"rows"`
	Cols        int16    `json:"cols"`
	Status      string   `json:"status"`
	Pid         *int32   `json:"pid"`
	ExitCode    *int32   `json:"exitCode"`
	CreatedAt   int64    `json:"createdAt"`
	StartedAt   *int64   `json:"startedAt"`
	FinishedAt  *int64   `json:"finishedAt"`
	UpdatedAt   *int64   `json:"updatedAt"`
	Terminating bool     `json:"terminating,omitempty"` // 종료 요청됨 — 상태 값과 별개(KP2(상태 표현))
	Forced      bool     `json:"forced,omitempty"`      // 강제 종료(SIGKILL)까지 요청됨
	SizeOwner   *bool    `json:"sizeOwner,omitempty"`   // 요청 탭 기준이라 REST 응답에만 싣는다(토픽 발행 땐 nil)
	Permission  *int16   `json:"permission,omitempty"`  // 요청 계정의 단계(supervisordb.Perm*). 계정 기준이라 REST 응답에만

	OwnerNickname string `json:"ownerNickname,omitempty"` // 소유자가 요청 계정이 아닐 때만(공유받은 process) — 공유-e-1
	StartedBy     string `json:"startedBy,omitempty"`     // 실행한 계정 닉네임, 소유자와 다를 때만 — SH9
	StartedByMe   bool   `json:"startedByMe,omitempty"`   // StartedBy가 요청 계정이면 true — 프론트가 "나"로 표시(닉네임은 유일하지 않음)
	NodeName      string `json:"nodeName,omitempty"`      // 스크립트 실행의 노드 이름. process를 볼 수 있으면 노드를 못 읽는 방문자도 받음(시험-F3-2) — REST 응답만
}

func newProcessResponse(p supervisordb.Process) processResponse {
	r := processResponse{
		Uid: p.Uid, Type: p.Type, DeviceKey: p.DeviceKey,
		Cmd: p.Cmd, Args: p.Args, Env: p.Env, Cwd: p.Cwd,
		Rows: p.Rows, Cols: p.Cols, Status: p.Status,
		Terminating: p.KillRequestedAt.Valid, Forced: p.KillForced,
	}
	if p.NodeID.Valid {
		v := p.NodeID.Int64
		r.NodeID = &v
	}
	if p.Pid.Valid {
		v := p.Pid.Int32
		r.Pid = &v
	}
	if p.ExitCode.Valid {
		v := p.ExitCode.Int32
		r.ExitCode = &v
	}
	if p.CreatedAt.Valid {
		r.CreatedAt = p.CreatedAt.Time.Unix()
	}
	if p.StartedAt.Valid {
		v := p.StartedAt.Time.Unix()
		r.StartedAt = &v
	}
	if p.FinishedAt.Valid {
		v := p.FinishedAt.Time.Unix()
		r.FinishedAt = &v
	}
	if p.UpdatedAt.Valid {
		v := p.UpdatedAt.Time.Unix()
		r.UpdatedAt = &v
	}
	return r
}

func withSizeOwner(r processResponse, owner bool) processResponse {
	r.SizeOwner = &owner
	return r
}

func withPermission(r processResponse, perm int16) processResponse {
	r.Permission = &perm
	return r
}

// visibleProcess는 판정 쿼리 행(process + 요청 계정의 단계)이다.
type visibleProcess struct {
	Process    supervisordb.Process
	Permission int16
}

func liveRows(rows []supervisordb.ListVisibleLiveProcessesRow) []visibleProcess {
	out := make([]visibleProcess, len(rows))
	for i, row := range rows {
		out[i] = visibleProcess(row)
	}
	return out
}

func uidRows(rows []supervisordb.ListVisibleProcessesByUidsRow) []visibleProcess {
	out := make([]visibleProcess, len(rows))
	for i, row := range rows {
		out[i] = visibleProcess(row)
	}
	return out
}

func newProcessResponses(ps []visibleProcess) []processResponse {
	out := make([]processResponse, len(ps))
	for i, p := range ps {
		out[i] = withPermission(newProcessResponse(p.Process), p.Permission)
	}
	return out
}

// withProcessNames는 ps[i]에 대응하는 rs[i]에 노드 이름과 소유자·실행한 사람 닉네임을 채운다(REST 응답만, 토픽 발행엔 안 씀).
func withProcessNames(c echo.Context, userID int64, rs []processResponse, ps []supervisordb.Process) []processResponse {
	rs = withNodeNames(c, rs, ps)
	var ids []int64
	for _, p := range ps {
		if p.OwnerUserID != userID {
			ids = append(ids, p.OwnerUserID)
		}
		if p.StartedBy != p.OwnerUserID {
			ids = append(ids, p.StartedBy)
		}
	}
	if len(ids) == 0 {
		return rs
	}
	rows, err := TxQueries(c).ListUserNicknames(c.Request().Context(), ids)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	nick := make(map[int64]string, len(rows))
	for _, row := range rows {
		nick[row.ID] = row.Nickname
	}
	for i, p := range ps {
		if p.OwnerUserID != userID {
			rs[i].OwnerNickname = nick[p.OwnerUserID]
		}
		if p.StartedBy != p.OwnerUserID {
			rs[i].StartedBy = nick[p.StartedBy]
			rs[i].StartedByMe = p.StartedBy == userID
		}
	}
	return rs
}

func processesOf(vs []visibleProcess) []supervisordb.Process {
	out := make([]supervisordb.Process, len(vs))
	for i, v := range vs {
		out[i] = v.Process
	}
	return out
}

// withNodeNames는 스크립트 실행(nodeId 있음)의 노드 이름을 채운다. 노드가 지워졌으면 비운다.
func withNodeNames(c echo.Context, rs []processResponse, ps []supervisordb.Process) []processResponse {
	var ids []int64
	for _, p := range ps {
		if p.NodeID.Valid {
			ids = append(ids, p.NodeID.Int64)
		}
	}
	if len(ids) == 0 {
		return rs
	}
	rows, err := TxQueries(c).ListNodeNames(c.Request().Context(), ids)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	name := make(map[int64]string, len(rows))
	for _, row := range rows {
		name[row.ID] = row.Name
	}
	for i, p := range ps {
		if p.NodeID.Valid {
			rs[i].NodeName = name[p.NodeID.Int64]
		}
	}
	return rs
}

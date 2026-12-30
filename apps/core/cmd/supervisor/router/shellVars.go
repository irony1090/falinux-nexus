package router

import (
	"context"
	"slices"
	"strings"

	supervisordb "nexus/internal/supervisor/db/gen"
)

// 셸에 늘 넣는 환경 변수의 유일한 목록 — 넣기·이름 막기·관리자 화면이 모두 이 표를 본다(REF-global-env.md "한 표").
// 변수를 늘리려면 여기 한 줄만 더한다. 화면은 응답(server·fixed)을 그대로 그린다

const (
	envPushURL      = "NEXUS_PUSH_URL"
	envServiceGuide = "NEXUS_SERVICE_GUIDE"
	pushLinkEnv     = "NEXUS_PUSH_LINK"
	agentTokenEnv   = "NEXUS_AGENT_TOKEN"
	agentURLEnv     = "NEXUS_MCP_URL"
)

type shellVar struct {
	name    string
	managed bool   // 관리자가 직접 값을 정할 수 있음(서버 값)
	note    string // 관리하지 않는 값의 설명(보여 줄 값이 없을 때 화면에)
	// 셋 중 하나: site = 서버 주소로 정해짐("" = 안 들어감) / term = 터미널마다 다름("" = 안 들어감) / 둘 다 없음 = worker가 넣음
	site func(ctx context.Context, q *supervisordb.Queries, base string) string
	term func(t shellTerm) string
}

// shellTerm: 터미널마다 다른 값의 재료. board = 카드가 놓일 탁자 hash, own = 주인이 직접 실행함
type shellTerm struct {
	board, uid string
	own        bool
}

var shellVars = []shellVar{
	{name: envPushURL, managed: true, site: func(_ context.Context, _ *supervisordb.Queries, base string) string {
		return base + APIPrefix + "/push/send"
	}},
	{name: envServiceGuide, managed: true, site: func(ctx context.Context, q *supervisordb.Queries, base string) string { // guide 페이지가 공개일 때만(SG)
		if ok, err := q.SitePagePublic(ctx, serviceGuideSlug); err != nil || !ok {
			return ""
		}
		return base + "/page/" + serviceGuideSlug
	}},
	{name: agentURLEnv, note: "서버 주소를 알 수 없어 안 들어감", site: func(_ context.Context, _ *supervisordb.Queries, base string) string {
		return base + APIPrefix + agentMCPPath
	}},
	// 방문자가 연 셸에는 안 넣는다 — 주인의 다른 터미널에 닿게 되므로
	{name: agentTokenEnv, note: "터미널마다 다름 · 비밀 값 · 주인이 연 터미널에만", term: func(t shellTerm) string {
		if !t.own {
			return ""
		}
		return agentToken(t.uid)
	}},
	{name: pushLinkEnv, note: "터미널 카드마다 다름", term: func(t shellTerm) string { return pushJumpLink(t.board, t.uid) }},
	{name: "TERM", note: "xterm-256color"}, // cmd/worker/router/process.go
}

func shellVarNames(managed bool) []string {
	var out []string
	for _, v := range shellVars {
		if v.managed == managed {
			out = append(out, v.name)
		}
	}
	return out
}

var (
	serverEnvNames = shellVarNames(true)  // 서버 값: 직접 값이 없으면 자동(GE-3)
	fixedEnvNames  = shellVarNames(false) // 관리하지 않는 값
)

// siteValue: 서버 주소로 정해지는 값. nil = 안 들어감
func (v shellVar) siteValue(ctx context.Context, q *supervisordb.Queries, base string) *string {
	if v.site == nil || base == "" {
		return nil
	}
	if s := v.site(ctx, q, base); s != "" {
		return &s
	}
	return nil
}

// withTermVars: 터미널마다 다른 값을 맨 앞에 넣는다 — 셸 env는 앞의 것이 이김(프리셋에 같은 이름이 있어도 이 값). board "" = 카드가 없는 실행(편집)이라 안 넣음
func withTermVars(env []string, t shellTerm) []string {
	if t.board == "" {
		return env
	}
	var out []string
	for _, v := range shellVars {
		if v.term == nil {
			continue
		}
		if s := v.term(t); s != "" {
			out = append(out, v.name+"="+s)
		}
	}
	return append(out, env...)
}

type serverEnvItem struct {
	Name  string  `json:"name"`
	Value *string `json:"value"` // 직접 값, null = 자동
	Auto  *string `json:"auto"`  // 지금 계산한 자동 값, null = 자동으로는 안 들어감
}

type fixedEnvItem struct {
	Name  string  `json:"name"`
	Value *string `json:"value"` // 지금 들어가는 값, null = 하나로 정해지지 않음 -> note
	Note  string  `json:"note"`
}

// serverEnvAt: 서버 값마다 직접 값(행)과 자동 값. base = PUBLIC_URL, 없으면 요청의 Origin 기준(PL2(주소 자동 주입))
func serverEnvAt(ctx context.Context, q *supervisordb.Queries, base string, rows []supervisordb.GlobalEnv) []serverEnvItem {
	out := []serverEnvItem{}
	for _, v := range shellVars {
		if !v.managed {
			continue
		}
		it := serverEnvItem{Name: v.name, Auto: v.siteValue(ctx, q, base)}
		if j := slices.IndexFunc(rows, func(g supervisordb.GlobalEnv) bool { return strings.EqualFold(g.Name, v.name) }); j >= 0 {
			it.Value = &rows[j].Value
		}
		out = append(out, it)
	}
	return out
}

func fixedEnvAt(ctx context.Context, q *supervisordb.Queries, base string) []fixedEnvItem {
	out := []fixedEnvItem{}
	for _, v := range shellVars {
		if !v.managed {
			out = append(out, fixedEnvItem{Name: v.name, Value: v.siteValue(ctx, q, base), Note: v.note})
		}
	}
	return out
}

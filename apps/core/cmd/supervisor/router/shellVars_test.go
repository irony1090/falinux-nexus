package router

import (
	"context"
	"slices"
	"strings"
	"testing"
)

func envGet(env []string, name string) (string, bool) { // 셸 env는 앞의 것이 이김
	for _, e := range env {
		if v, ok := strings.CutPrefix(e, name+"="); ok {
			return v, true
		}
	}
	return "", false
}

func TestWithTermVars(t *testing.T) {
	loadTestEnv(t, "")
	in := []string{pushLinkEnv + "=preset", agentTokenEnv + "=preset"}
	if got := withTermVars(in, shellTerm{uid: "u", own: true}); !slices.Equal(got, in) {
		t.Errorf("카드 없는 실행(편집)인데 바뀜: %d개", len(got))
	}
	got := withTermVars(in, shellTerm{board: "0123456789ab", uid: "u", own: true})
	if v, _ := envGet(got, pushLinkEnv); v != "/b/0123456789ab?proc=u" {
		t.Errorf("링크: %q", v)
	}
	if v, _ := envGet(got, agentTokenEnv); v != agentToken("u") {
		t.Error("토큰이 프리셋보다 앞이 아님")
	}
	if _, ok := envGet(withTermVars(nil, shellTerm{board: "0123456789ab", uid: "u"}), agentTokenEnv); ok {
		t.Error("방문자가 연 셸에 토큰이 들어감")
	}
}

func TestShellVars(t *testing.T) {
	seen := map[string]bool{}
	for _, v := range shellVars {
		if key := strings.ToUpper(v.name); seen[key] {
			t.Errorf("%s 겹침", v.name)
		} else {
			seen[key] = true
		}
		if v.managed && v.site == nil {
			t.Errorf("%s: 서버 값인데 자동 값이 없음", v.name)
		}
		if !v.managed && v.note == "" {
			t.Errorf("%s: 화면에 보일 설명이 없음", v.name)
		}
		if v.site != nil && v.term != nil {
			t.Errorf("%s: site와 term은 하나만", v.name)
		}
	}
	for _, f := range fixedEnvAt(context.Background(), nil, "https://n.example") {
		if want := f.Name == agentURLEnv; (f.Value != nil) != want || (want && *f.Value != "https://n.example/api/mcp") {
			t.Errorf("%s: 보여 줄 값 %v", f.Name, f.Value)
		}
	}
}

package router

import (
	"os"
	"runtime"
	"strings"
)

// 사용자 환경 변수 프리셋 — 추가만(E4(덮어쓰기)): worker 환경에 이미 있는 이름은 넣지 않는다. REF-user-env.md

func envName(kv string) string {
	name, _, _ := strings.Cut(kv, "=")
	return name
}

// envNames: worker 환경 변수 이름 목록(값은 보내지 않음) — 접속 때 supervisor에 알림
func envNames() []string {
	env := os.Environ()
	out := make([]string, 0, len(env))
	for _, kv := range env {
		if n := envName(kv); n != "" && !strings.HasPrefix(n, "=") { // Windows의 숨은 "=C:" 줄 제외
			out = append(out, n)
		}
	}
	return out
}

// addOnlyEnv: base에 없는 이름만 남긴다(fold = 대소문자 무시, Windows). 반환 = 넣을 것, 건너뛴 이름
func addOnlyEnv(base, user []string, fold bool) (keep, skipped []string) {
	key := func(n string) string {
		if fold {
			return strings.ToUpper(n)
		}
		return n
	}
	have := make(map[string]bool, len(base))
	for _, kv := range base {
		have[key(envName(kv))] = true
	}
	for _, kv := range user {
		n := envName(kv)
		if n == "" || have[key(n)] {
			skipped = append(skipped, n)
			continue
		}
		have[key(n)] = true
		keep = append(keep, kv)
	}
	return keep, skipped
}

var foldEnv = runtime.GOOS == "windows"

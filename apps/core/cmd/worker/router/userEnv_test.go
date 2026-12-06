package router

import (
	"slices"
	"testing"
)

// 추가만(E4(덮어쓰기)) 시험 — worker 환경에 있는 이름은 빼고, Windows는 대소문자 무시
func TestAddOnlyEnv(t *testing.T) {
	base := []string{"PATH=/usr/bin", "HOME=/home/a", "EDITOR=nano"}
	user := []string{"EDITOR=vim", "path=/x", "TOKEN=abc", "TOKEN=dup", "LANG=ko"}

	keep, skipped := addOnlyEnv(base, user, false)
	if want := []string{"path=/x", "TOKEN=abc", "LANG=ko"}; !slices.Equal(keep, want) {
		t.Errorf("linux keep = %v, want %v", keep, want)
	}
	if want := []string{"EDITOR", "TOKEN"}; !slices.Equal(skipped, want) {
		t.Errorf("linux skipped = %v, want %v", skipped, want)
	}

	keep, skipped = addOnlyEnv(base, user, true)
	if want := []string{"TOKEN=abc", "LANG=ko"}; !slices.Equal(keep, want) {
		t.Errorf("windows keep = %v, want %v", keep, want)
	}
	if want := []string{"EDITOR", "path", "TOKEN"}; !slices.Equal(skipped, want) {
		t.Errorf("windows skipped = %v, want %v", skipped, want)
	}
}

func TestEnvNamesHasNoValues(t *testing.T) {
	t.Setenv("NEXUS_TEST_SECRET", "s3cret")
	names := envNames()
	if !slices.Contains(names, "NEXUS_TEST_SECRET") {
		t.Fatal("이름이 목록에 없음")
	}
	for _, n := range names {
		if n == "s3cret" || len(n) == 0 {
			t.Fatalf("값이나 빈 이름이 섞임: %q", n)
		}
	}
}

package router

import (
	"strings"
	"testing"
	"unicode/utf8"
)

// 찾음-E: 한글이 끊기는 자리·잘못된 UTF-8·NUL이 있어도 DB에 넣을 수 있는 값이어야 한다
func TestDBTail(t *testing.T) {
	ko := strings.Repeat("가", runDBTailMax) // 3바이트 글자 -> 끝 4096바이트는 글자 중간에서 시작
	for name, in := range map[string][]byte{
		"cut-mid-rune": []byte(ko),
		"invalid":      append([]byte("ok \xff\xfe end"), 0),
		"nul":          []byte("a\x00b"),
		"short":        []byte("짧은 로그"),
	} {
		got := dbTail(in)
		if !utf8.ValidString(got) || strings.ContainsRune(got, 0) || len(got) > runDBTailMax {
			t.Errorf("%s: len %d valid %v", name, len(got), utf8.ValidString(got))
		}
	}
	if got := dbTail([]byte(ko)); !strings.HasSuffix(got, "가가") || strings.ContainsRune(got, utf8.RuneError) {
		t.Errorf("cut-mid-rune: 끝이 보존되지 않거나 깨진 글자가 남음")
	}
	if got := dbTail([]byte("짧은 로그")); got != "짧은 로그" {
		t.Errorf("short: %q", got)
	}
}

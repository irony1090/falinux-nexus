package router

import (
	"testing"
	"time"
)

func TestMailLimiterGapAndMax(t *testing.T) {
	l := newMailLimiter()
	if !l.allow("k", time.Minute, 2) {
		t.Fatal("첫 발송 거절")
	}
	if l.allow("k", time.Minute, 2) {
		t.Fatal("간격 안 재발송 허용")
	}
	l.sent["k"][0] = time.Now().Add(-2 * time.Minute)
	if !l.allow("k", time.Minute, 2) {
		t.Fatal("간격 지난 뒤 거절")
	}
	l.sent["k"][1] = time.Now().Add(-90 * time.Second)
	if l.allow("k", time.Minute, 2) {
		t.Fatal("시간당 상한 넘김 허용")
	}
	l.sent["k"] = []time.Time{time.Now().Add(-2 * time.Hour)}
	l.prune()
	if _, ok := l.sent["k"]; ok {
		t.Fatal("1시간 지난 키가 안 지워짐")
	}
}

func TestEmailProblem(t *testing.T) {
	for s, bad := range map[string]bool{
		"a@b.co": false, "A.B+x@mail.example.kr": false,
		"": true, "a@b": true, "Name <a@b.co>": true, "a b@c.co": true, "no-at.co": true,
	} {
		if (emailProblem(s) != "") != bad {
			t.Errorf("%q: 문제=%q", s, emailProblem(s))
		}
	}
}

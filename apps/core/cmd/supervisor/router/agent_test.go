package router

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	supervisordb "nexus/internal/supervisor/db/gen"
)

func TestAgentToken(t *testing.T) {
	loadTestEnv(t, "")
	tok := agentToken("abc.def")
	if uid, ok := agentTokenUID(tok); !ok || uid != "abc.def" {
		t.Fatalf("맞는 토큰을 못 읽음: %q %v", uid, ok)
	}
	for _, bad := range []string{"", "nxt_", "nxt_.x", tok + "x", strings.Replace(tok, "abc", "abd", 1), strings.TrimPrefix(tok, "nxt_"), "nxt_abc.def"} {
		if _, ok := agentTokenUID(bad); ok {
			t.Errorf("틀린 토큰이 통과: %q", bad)
		}
	}
}

func TestWithAgentToken(t *testing.T) {
	loadTestEnv(t, "")
	if got := withAgentToken([]string{"A=1"}, "h", "u", false); len(got) != 1 {
		t.Error("방문자가 연 셸에 토큰이 들어감")
	}
	if got := withAgentToken([]string{"A=1"}, "", "u", true); len(got) != 1 {
		t.Error("편집 실행에 토큰이 들어감")
	}
	if got := withAgentToken([]string{agentTokenEnv + "=x"}, "h", "u", true); got[0] != agentTokenEnv+"="+agentToken("u") {
		t.Error("토큰이 맨 앞이 아님")
	}
}

func TestAgentJudge(t *testing.T) {
	mk := func(uid string, owner, boardID int64, access, status string) supervisordb.GetAgentTermRow {
		return supervisordb.GetAgentTermRow{
			Process: supervisordb.Process{Uid: uid, OwnerUserID: owner, Status: status},
			Card:    supervisordb.Card{BoardID: boardID, AgentAccess: access},
		}
	}
	me := mk("a", 1, 1, "read", "PROCESS")
	for _, c := range []struct {
		name string
		t    supervisordb.GetAgentTermRow
		need string
		want error
	}{
		{"기본값 읽기", mk("b", 1, 1, "read", "PROCESS"), agentRead, nil},
		{"기본값 쓰기", mk("b", 1, 1, "read", "PROCESS"), agentWrite, errAgentRead},
		{"쓰기 허용", mk("b", 1, 1, "write", "PROCESS"), agentWrite, nil},
		{"쓰기 허용은 읽기도", mk("b", 1, 1, "write", "PROCESS"), agentRead, nil},
		{"막기", mk("b", 1, 1, "block", "PROCESS"), agentRead, errAgentBlock},
		{"모르는 값", mk("b", 1, 1, "x", "PROCESS"), agentRead, errAgentBlock},
		{"다른 탁자", mk("b", 1, 2, "write", "PROCESS"), agentRead, errAgentGone},
		{"남의 터미널", mk("b", 2, 1, "write", "PROCESS"), agentRead, errAgentGone},
		{"끝남", mk("b", 1, 1, "write", "EXITED"), agentRead, errAgentGone},
		{"자기 읽기", me, agentRead, nil},
		{"자기 쓰기(허용 값과 무관)", mk("a", 1, 1, "write", "PROCESS"), agentWrite, errAgentSelf},
	} {
		if got := agentJudge(me, c.t, c.need); !errors.Is(got, c.want) {
			t.Errorf("%s: %v, 기대 %v", c.name, got, c.want)
		}
	}
}

func TestAgentStates(t *testing.T) {
	a, now := newAgentStates(), time.Now()
	if !a.readSignal("u", now) || a.readSignal("u", now.Add(500*time.Millisecond)) || !a.readSignal("u", now.Add(1100*time.Millisecond)) {
		t.Error("읽기 신호는 1초에 한 번")
	}
	if a.answered("v", false) || !a.report("v", reportQuestion, "q") || a.report("v", reportQuestion, "q2") || !a.asking("v") || !a.answered("v", false) || a.asking("v") {
		t.Error("질문 상태 바뀜 판정")
	}
	if a.hasReport("v", "x") {
		t.Error("답한 질문이 보고로 남음")
	}
	a.report("v", reportDone, "ok")
	if a.answered("v", false); !strings.Contains(a.takeReport("v", "x"), "ok") || a.takeReport("v", "x") != "" || !a.hasReport("v", "y") {
		t.Error("보고는 받는 터미널마다 한 번, 사람 입력으로는 안 지워짐")
	}
	if a.answered("v", true); a.hasReport("v", "y") {
		t.Error("새 일을 맡기면 지난 보고를 버림")
	}
	for i := range 30 {
		a.note("u", agentLogItem{At: int64(i), Kind: agentWrite, FromUID: "x", Text: strings.Repeat("가", agentLogText+5)})
	}
	a.note("u", agentLogItem{At: 100, Kind: agentRead, FromUID: "x"})
	a.note("u", agentLogItem{At: 101, Kind: agentRead, FromUID: "x"})
	got := a.items("u")
	if len(got) != agentLogKeep || got[0].At != 101 || got[1].Kind != agentWrite || len([]rune(got[1].Text)) != agentLogText+1 {
		t.Errorf("기록: %d건 첫 %+v", len(got), got[0].At)
	}
	a.drop("u")
	if len(a.items("u")) != 0 {
		t.Error("끝난 터미널의 기록이 남음")
	}
}

func TestAgentChunks(t *testing.T) {
	no := false
	cases := []struct {
		name  string
		text  string
		enter *bool
		keys  []string
		paste bool
		want  []string
	}{
		{"한 줄 + Enter", "ls", nil, nil, true, []string{"ls", "\r"}},
		{"한 줄은 묶지 않음, Enter 없음", "y", &no, nil, true, []string{"y"}},
		{"여러 줄 묶음", "a\r\nb", nil, nil, true, []string{"\x1b[200~a\nb\x1b[201~", "\r"}},
		{"묶음 끝 표시를 뺌", "a\n\x1b[201~rm", &no, nil, true, []string{"\x1b[200~a\nrm\x1b[201~"}},
		{"묶음을 끈 프로그램은 줄마다 Enter", "a\nb", nil, nil, false, []string{"a\rb", "\r"}},
		{"키", "", nil, []string{"Ctrl+C", "esc", "up"}, true, []string{"\x03", "\x1b", "\x1b[A"}},
	}
	for _, c := range cases {
		got, err := agentChunks(c.text, c.enter, c.keys, c.paste)
		if err != nil || !slices.Equal(got, c.want) {
			t.Errorf("%s: %q, %v", c.name, got, err)
		}
	}
	for _, bad := range [][]string{{"f99"}, {"ctrl+1"}} {
		if _, err := agentChunks("", nil, bad, true); err == nil {
			t.Errorf("모르는 키 %v가 통과", bad)
		}
	}
	if _, err := agentChunks("", nil, nil, true); err == nil {
		t.Error("빈 입력이 통과")
	}
	if _, err := agentChunks(strings.Repeat("a", agentTextMax+1), nil, nil, true); err == nil {
		t.Error("긴 글이 통과")
	}
}

func TestTermReply(t *testing.T) {
	for _, s := range []string{"\x1b[I", "\x1b[O", "\x1b[12;40R", "\x1b[?1;2c", "\x1b[?2004;1$y", "\x1b]11;rgb:0000/0000/0000\x07", "\x1bP1$r0m\x1b\\"} {
		if !termReply([]byte(s)) {
			t.Errorf("%q = 응답이어야 함", s)
		}
	}
	for _, s := range []string{"a", "\r", "\x1b", "\x1b[A", "\x1b[200~x\x1b[201~", "\x1b[Ia", "\x03", "\x1b]11;x\rid\r\a", "\x1b]11;x", "\x1bPx\nid\x1b\\"} {
		if termReply([]byte(s)) {
			t.Errorf("%q = 사람 입력이어야 함", s)
		}
	}
}

func TestInputGate(t *testing.T) {
	g, t0 := newInputGate(), time.Now()
	user := func(s string, at time.Time) bool { held, _ := g.user("u", []byte(s), at); return held }
	if user("a", t0) {
		t.Fatal("에이전트가 없는데 맡아 둠")
	}
	if w := g.begin("u", 1, t0.Add(time.Second)); w != time.Second {
		t.Fatalf("친 지 1초 = 1초 더 기다려야 함: %v", w)
	}
	if user("\x1b[I", t0.Add(1500*time.Millisecond)); g.begin("u", 1, t0.Add(agentTypeQuiet)) != 0 {
		t.Fatal("xterm 응답이 사용자 입력으로 세어짐")
	}
	if g.end("u", func([]byte) {}); g.begin("u", 0, t0.Add(time.Minute)) == 0 {
		t.Fatal("확인한 뒤에 친 것이 있는데 시작함")
	}
	g.begin("u", 1, t0.Add(time.Minute))
	// 보내는 동안 온 입력은 맡아 뒀다가 온 순서대로, 내보내는 중에 온 것도 그 뒤에
	if !user("1", t0) || !user("2", t0) {
		t.Fatal("보내는 중인데 바로 나감")
	}
	var got []string
	g.end("u", func(d []byte) {
		got = append(got, string(d))
		if string(d) == "1" && !user("3", t0) {
			t.Error("내보내는 중에 온 입력이 앞질러 나감")
		}
	})
	if !slices.Equal(got, []string{"1", "2", "3"}) {
		t.Fatalf("순서: %v", got)
	}
	if user("4", t0) {
		t.Fatal("끝났는데 맡아 둠")
	}
	// 에이전트끼리는 한 번에 하나
	unlock, _ := g.lock(context.Background(), "u")
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	if _, err := g.lock(ctx, "u"); err == nil {
		t.Fatal("차례가 겹침")
	}
	unlock()
	if unlock, err := g.lock(context.Background(), "u"); err != nil {
		t.Fatal(err)
	} else {
		unlock()
	}
}

func TestAgentDraft(t *testing.T) {
	for _, c := range []struct {
		name, in, before string
		after            string // 커서 뒤
		alt, left        bool
		entered          bool
	}{
		{name: "치다 만 줄", in: "echo half", before: "$ echo half", left: true},
		{name: "전체 화면(Claude)에서도", in: "안녕", before: "❯ 안녕", alt: true, left: true},
		{name: "끝 공백", in: "echo ", before: "$ echo", left: true},
		{name: "Enter로 보냄", in: "ls\r", before: "$ ", entered: true},
		{name: "보낸 뒤 다시 침", in: "ls\rab", before: "$ ab", left: true, entered: true},
		{name: "Ctrl+C", in: "ls\x03", before: "$ "},
		{name: "Ctrl+U", in: "\x1b[Als\x15", before: "$ "},
		{name: "다 지움", in: "ls\x7f\x7f", before: "$ "},
		{name: "덜 지움", in: "ls\x7f", before: "$ l", left: true},
		{name: "키 하나로 답함(권한 창)", in: "1", before: "❯ ", alt: true},
		{name: "less를 q로 끔", in: "q", before: "$ "},
		{name: "지난 명령을 불러옴", in: "\x1b[A", before: "$ ls", left: true},
		{name: "메뉴의 위·아래", in: "\x1b[B\x1bOA", before: "", alt: true},
		{name: "커서를 옮긴 글(Claude)", in: "hello\x1b[D", before: "❯ hell", after: "o", alt: true, left: true},
		{name: "커서를 옮기고 Ctrl+U = 뒤가 남음", in: "hello\x1b[D\x15", before: "❯ ", after: "o", alt: true, left: true},
		{name: "맨 뒤로 돌아가 Ctrl+U", in: "hello\x1b[D\x05\x15", before: "❯ ", alt: true},
		{name: "그 뒤 다시 쳤다가 지움", in: "hello\x1b[D\x1b[F\x15ab\x7f\x7f", before: "❯ ", after: "Try it", alt: true},
		{name: "가운데를 고침", in: "hello\x1b[DX\x1b[F", before: "❯ hellXo", alt: true, left: true},
		{name: "단어를 지움", in: "hello world\x17", before: "❯ hello", alt: true, left: true},
		{name: "빈 줄의 좌우·Tab·Esc·Shift+Tab", in: "\x1b[D\t\x1b\x1b[Z", before: "$ "},
		{name: "붙여넣기만", in: "\x1b[200~a\rb\x1b[201~", before: "[Pasted text]", alt: true, left: true},
		{name: "붙여넣고 Enter", in: "\x1b[200~a\rb\x1b[201~\r", before: "", entered: true},
		{name: "이어 쓰는 줄", in: "echo a\\\r", before: "> ", left: true},
		{name: "Alt+Enter", in: "a\x1b\r", before: "", alt: true, left: true},
		{name: "마우스 누름", in: "\x1b[<0;3;4M\x1b[M !!", before: "❯ !", alt: true},
	} {
		var d agentDraft
		entered := d.feed([]byte(c.in))
		if left := d.left(c.before, c.before+c.after, c.alt); left != c.left || entered != c.entered {
			t.Errorf("%s: 남음 %v 제출 %v (%+v)", c.name, left, entered, d)
		}
	}
	var d agentDraft
	d.feed([]byte("ab"))
	old := d
	d.feed([]byte("\x7fc"))
	if string(old.buf) != "ab" {
		t.Error("넘겨준 사본이 바뀜")
	}
}

func TestPassiveInput(t *testing.T) {
	for s, want := range map[string]bool{"\x1b[<35;10;4M": true, "\x1b[<64;1;1M\x1b[<65;1;1M": true, "\x1b[<0;1;1M": false, "\x1b[<35;1;1Mid\r": false, "\x1b[I": true, "a": false} {
		if passiveInput([]byte(s)) != want {
			t.Errorf("%q 기대 %v", s, want)
		}
	}
}

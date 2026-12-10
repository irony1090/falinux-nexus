package router

import (
	"regexp"
	"strings"
	"testing"
	"time"

	"nexus/cmd/supervisor/constants"
	"nexus/internal/supervisor/mail"
	"nexus/internal/web"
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

// 시험용 환경 — constants.GetEnv()는 LoadEnv 전에 panic이라 가짜 값으로 먼저 올린다. PUBLIC_URL은 한 번 정하면 빈 값으로 못 되돌린다(LoadEnv가 앞 값 유지)
func loadTestEnv(t *testing.T, publicURL string) {
	t.Helper()
	for _, k := range []string{"PORT", "WORKER_PATH", "DB_USER", "DB_PASS", "DB_NAME", "DB_HOST", "SESSION_KEY", "KEY_SECRET", "PUBLIC_URL"} {
		t.Setenv(k, "") // 시험이 끝나면 원래 값으로
	}
	content := "WORKER_PATH=/worker\nDB_USER=u\nDB_PASS=p\nDB_NAME=n\nDB_HOST=h\nSESSION_KEY=sk\nKEY_SECRET=test-secret\n"
	if publicURL != "" {
		content += "PUBLIC_URL=" + publicURL + "\n"
	}
	if _, err := constants.LoadEnvFromString(content, t.TempDir()); err != nil {
		t.Fatal(err)
	}
}

func TestRequireCode(t *testing.T) {
	good := map[string]string{"482913": "482913", " 482913 ": "482913", "\t482913\n": "482913", "000123": "000123", "000000": "000000"}
	for in, want := range good {
		got, ok := tryCode(in)
		if !ok || got != want {
			t.Errorf("%q: 받음=%q ok=%v, 기대=%q", in, got, ok, want)
		}
	}
	for _, in := range []string{"", "      ", "12345", "1234567", "abcdef", "12 456", "+12345", "-12345", "１２３４５６", "12345６", "12.456", "0x1234"} {
		if got, ok := tryCode(in); ok {
			t.Errorf("%q: 거절돼야 하는데 %q로 받음", in, got)
		}
	}
}

// tryCode: requireCode는 틀리면 panic(web.Err 400)이라 recover로 받는다
func tryCode(s string) (got string, ok bool) {
	defer func() {
		if r := recover(); r != nil {
			if ce, isErr := r.(web.ClientError); !isErr || ce.Status != 400 {
				panic(r)
			}
			ok = false
		}
	}()
	return requireCode(s), true
}

func TestCodeHash(t *testing.T) {
	loadTestEnv(t, "")
	base := codeHash(7, "verify", "a@b.co", "482913")
	if !regexp.MustCompile(`^[0-9a-f]{64}$`).MatchString(base) {
		t.Fatalf("64자 hex가 아님: %q", base)
	}
	if base != codeHash(7, "verify", "a@b.co", "482913") {
		t.Error("같은 입력인데 값이 다름")
	}
	if base != codeHash(7, "verify", "A@B.Co", "482913") {
		t.Error("주소 대소문자만 다른데 값이 다름")
	}
	for name, other := range map[string]string{
		"회원":    codeHash(8, "verify", "a@b.co", "482913"),
		"종류":    codeHash(7, "reset", "a@b.co", "482913"),
		"주소":    codeHash(7, "verify", "c@d.co", "482913"),
		"번호":    codeHash(7, "verify", "a@b.co", "482914"),
		"앞자리 0": codeHash(7, "verify", "a@b.co", "082913"),
	} {
		if other == base {
			t.Errorf("%s만 다른데 값이 같음", name)
		}
	}
	if strings.Contains(base, "482913") {
		t.Error("값에 번호 평문이 들어 있음")
	}
	keyed := base
	t.Setenv("KEY_SECRET", "other-secret")
	if _, err := constants.LoadEnvFromString("WORKER_PATH=/worker\nDB_USER=u\nDB_PASS=p\nDB_NAME=n\nDB_HOST=h\nSESSION_KEY=sk\nKEY_SECRET=other-secret\n", t.TempDir()); err != nil {
		t.Fatal(err)
	}
	if codeHash(7, "verify", "a@b.co", "482913") == keyed {
		t.Error("KEY_SECRET이 달라졌는데 값이 같음")
	}
}

func TestNewCodeShape(t *testing.T) {
	re := regexp.MustCompile(`^\d{6}$`)
	zero := false
	for i := 0; i < 2000; i++ {
		c := newCode()
		if !re.MatchString(c) {
			t.Fatalf("6자리 숫자 문자열이 아님: %q", c)
		}
		zero = zero || c[0] == '0'
	}
	if !zero {
		t.Error("2000번에 앞자리 0 번호가 한 번도 안 나옴(0으로 채우지 않는 것 아닌지)")
	}
}

// hasLine: 평문에 그 내용만 있는 줄이 있는지(번호·아이디 단독 줄)
func hasLine(text, line string) bool {
	for _, l := range strings.Split(text, "\n") {
		if l == line {
			return true
		}
	}
	return false
}

func TestMailFormats(t *testing.T) {
	loadTestEnv(t, "") // 이 시험의 앞 단계 = PUBLIC_URL 없음(뒤에서 값을 정한다)
	noLogo := constants.GetEnv().PublicURL == ""

	cases := []struct {
		name    string
		m       mail.Message
		subject string
		box     string
		paras   int
	}{
		{"verifyMail", verifyMail("a@b.co", "닉님, 가입 화면에 아래 인증번호 6자리를 입력해 주세요. 인증 전에는 로그인할 수 없습니다.", "048213"), "[Nexus] 이메일 인증번호", "048213", 4},
		{"resetMail", resetMail("a@b.co", "닉", "482913"), "[Nexus] 비밀번호 재설정 인증번호", "482913", 4},
		{"findIDMail", findIDMail("a@b.co", "닉", "my-id_1"), "[Nexus] 아이디 안내", "my-id_1", 3},
	}
	for _, c := range cases {
		m := c.m
		if m.To != "a@b.co" || m.Subject != c.subject {
			t.Errorf("%s: 받는이=%q 제목=%q, 기대 제목=%q", c.name, m.To, m.Subject, c.subject)
		}
		if regexp.MustCompile(`\d{6}`).MatchString(m.Subject) {
			t.Errorf("%s: 제목에 번호가 있음: %q", c.name, m.Subject)
		}
		if ps := strings.Split(m.Text, "\n\n"); len(ps) != c.paras {
			t.Errorf("%s: 문단 %d개, 기대 %d개: %q", c.name, len(ps), c.paras, m.Text)
		} else if ps[1] != c.box {
			t.Errorf("%s: 둘째 문단=%q, 기대 %q", c.name, ps[1], c.box)
		}
		if !hasLine(m.Text, c.box) {
			t.Errorf("%s: 평문에 %q 단독 줄이 없음", c.name, c.box)
		}
		if low := strings.ToLower(m.Text + m.Subject); strings.Contains(low, "http") || strings.Contains(low, "token") {
			t.Errorf("%s: 평문·제목에 링크(http)나 token이 있음", c.name)
		}
		if strings.Contains(strings.ToLower(m.HTML), "token") || (noLogo && strings.Contains(m.HTML, "http")) {
			t.Errorf("%s: HTML에 token이나 (로고 없는데) 링크가 있음", c.name)
		}
		if strings.Contains(m.HTML, "<a ") || strings.Contains(m.HTML, "href") {
			t.Errorf("%s: HTML에 링크가 있음", c.name)
		}
		if strings.Count(m.HTML, ">"+c.box+"</td>") != 1 {
			t.Errorf("%s: HTML 상자에 %q가 한 번 들어가야 함", c.name, c.box)
		}
		if noLogo && strings.Contains(m.HTML, "<img") {
			t.Errorf("%s: PUBLIC_URL이 없는데 img가 있음", c.name)
		}
	}
	if !noLogo {
		t.Log("PUBLIC_URL이 이미 정해져 있어 '없으면 img 없음' 확인은 건너뜀")
	}

	// 닉네임·아이디의 HTML 문자는 HTML에서만 이스케이프(평문은 그대로)
	vm := verifyMail("a@b.co", "<b>닉</b>님, 가입 화면에 입력해 주세요.", "482913")
	rm := resetMail("a@b.co", "<b>닉</b>", "482913")
	im := findIDMail("a@b.co", "<b>닉</b>", `a<b>&"x`)
	for name, m := range map[string]mail.Message{"verifyMail": vm, "resetMail": rm, "findIDMail": im} {
		if strings.Contains(m.HTML, "<b>") || strings.Contains(m.HTML, "</b>") {
			t.Errorf("%s: HTML에 이스케이프 안 된 <b>가 있음", name)
		}
		if !strings.Contains(m.HTML, "&lt;b&gt;") {
			t.Errorf("%s: HTML에 &lt;b&gt;가 없음", name)
		}
		if !strings.Contains(m.Text, "<b>") {
			t.Errorf("%s: 평문은 이스케이프하면 안 됨", name)
		}
	}
	if strings.Contains(im.HTML, `a<b>&"x`) || !strings.Contains(im.HTML, "a&lt;b&gt;&amp;&#34;x") {
		t.Errorf("findIDMail: 아이디 이스케이프 이상: %q", im.HTML)
	}

	// PUBLIC_URL이 있으면 로고 img(끝 슬래시는 뗌), 평문에는 여전히 링크 없음
	loadTestEnv(t, "https://nexus.example.test/")
	for name, m := range map[string]mail.Message{"verifyMail": verifyMail("a@b.co", "x", "482913"), "resetMail": resetMail("a@b.co", "닉", "482913"), "findIDMail": findIDMail("a@b.co", "닉", "id")} {
		if !strings.Contains(m.HTML, `<img src="https://nexus.example.test/mail-logo.png"`) {
			t.Errorf("%s: PUBLIC_URL이 있는데 로고 img가 없음", name)
		}
		if !strings.Contains(m.HTML, `alt="Nexus"`) {
			t.Errorf("%s: 로고 alt 없음", name)
		}
		if strings.Contains(m.Text, "http") {
			t.Errorf("%s: 평문에 링크가 들어감", name)
		}
	}
}

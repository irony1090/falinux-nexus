package router

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestPushEndpointOK(t *testing.T) {
	extra := []string{"127.0.0.1:5053"}
	good := []string{
		"https://fcm.googleapis.com/fcm/send/abc",
		"https://updates.push.services.mozilla.com/wpush/v2/abc",
		"https://web.push.apple.com/abc",
		"https://wns2-pn1p.notify.windows.com/w/?token=abc",
		"https://fcm.googleapis.com:443/fcm/send/abc",
		"http://127.0.0.1:5053/sub/a",
	}
	for _, u := range good {
		if !pushEndpointOK(u, extra) {
			t.Errorf("받아야 함: %s", u)
		}
	}
	// 재발 방지(SSRF): 안쪽 주소·비슷한 이름·http·다른 포트·계정 정보가 든 주소는 모두 거절
	bad := []string{
		"http://fcm.googleapis.com/fcm/send/abc",
		"https://127.0.0.1/x",
		"https://localhost:8022/api",
		"http://127.0.0.1:5054/sub/a",
		"https://evilfcm.googleapis.com.example.com/x",
		"https://fcm.googleapis.com.example.com/x",
		"https://notify.windows.com.evil.io/x",
		"https://xpush.apple.com/x",
		"https://fcm.googleapis.com:8443/x",
		"https://user:pw@fcm.googleapis.com/x",
		"https://fcm.googleapis.com@127.0.0.1/x",
		"ftp://fcm.googleapis.com/x",
		"fcm.googleapis.com/x",
		"",
		"https://fcm.googleapis.com/" + strings.Repeat("a", 2100),
	}
	for _, u := range bad {
		if pushEndpointOK(u, extra) {
			t.Errorf("거절해야 함: %s", u)
		}
	}
	if pushEndpointOK("http://127.0.0.1:5053/sub/a", nil) {
		t.Error("시험용 호스트는 env에 있을 때만")
	}
}

func TestPushLinkOK(t *testing.T) {
	for _, l := range []string{"", "/", "/w/abc", "/w/abc?card=3#x"} {
		if !pushLinkOK(l) {
			t.Errorf("받아야 함: %q", l)
		}
	}
	for _, l := range []string{"//evil.com", "https://evil.com", "w/abc", "/\\evil.com", "javascript:alert(1)", "/a\nb", "/" + strings.Repeat("a", 600)} {
		if pushLinkOK(l) {
			t.Errorf("거절해야 함: %q", l)
		}
	}
}

func TestPushPayload(t *testing.T) {
	short := pushPayload(7, "제목", "내용", "/w/a", "닉")
	var m map[string]any
	if err := json.Unmarshal(short, &m); err != nil || m["title"] != "제목" || m["body"] != "내용" || m["link"] != "/w/a" || m["sender"] != "닉" || m["id"] != float64(7) {
		t.Fatalf("짧은 본문이 그대로여야 함: %s", short)
	}
	// 한글 2000자(6000바이트)·이스케이프로 늘어나는 글자 모두 한계 안으로 줄고 JSON이 깨지지 않아야 한다
	for _, body := range []string{strings.Repeat("가", 2000), strings.Repeat("<", 2000), strings.Repeat("\"\n", 1000)} {
		b := pushPayload(1, strings.Repeat("제", 80), body, "/"+strings.Repeat("a", 500), strings.Repeat("닉", 64))
		if len(b) > pushPayloadMax {
			t.Errorf("한계 넘음: %d바이트", len(b))
		}
		var got map[string]any
		if err := json.Unmarshal(b, &got); err != nil {
			t.Errorf("JSON 깨짐: %v", err)
			continue
		}
		cut, _ := got["body"].(string)
		if cut == "" || !strings.HasSuffix(cut, "…") || !strings.HasPrefix(body, strings.TrimSuffix(cut, "…")) {
			t.Errorf("본문은 앞부분 + … 여야 함: %d자", len([]rune(cut)))
		}
	}
}

func TestPushLimiter(t *testing.T) {
	l, now := newPushLimiter(), time.Now()
	for i := 0; i < pushPerMinute; i++ {
		if !l.allow(1, now) {
			t.Fatalf("%d번째가 막힘", i+1)
		}
	}
	if l.allow(1, now) {
		t.Error("분당 한계를 넘었는데 통과")
	}
	if !l.allow(2, now) {
		t.Error("다른 사람은 따로 세야 함")
	}
	if !l.allow(1, now.Add(61*time.Second)) {
		t.Error("1분 뒤에는 다시 통과해야 함")
	}
	// 시간당 한계: 1분에 한계 아래로 나눠 보내도 600번 뒤에는 막힌다
	h, at := newPushLimiter(), now
	for i := 0; i < pushPerHour; i++ {
		if i%(pushPerMinute-1) == 0 {
			at = at.Add(61 * time.Second)
		}
		if !h.allow(1, at) {
			t.Fatalf("시간당 %d번째가 막힘", i+1)
		}
	}
	if h.allow(1, at.Add(61*time.Second)) {
		t.Error("시간당 한계를 넘었는데 통과")
	}
	if !h.allow(1, at.Add(61*time.Minute)) {
		t.Error("1시간 뒤에는 다시 통과해야 함")
	}
	l.prune(now.Add(2 * time.Hour))
	if len(l.sent) != 0 {
		t.Error("오래된 기록이 남음")
	}
}

func TestPushSendKeyShape(t *testing.T) {
	k := newPushSendKey()
	if !validPushSendKey(k) || !strings.HasPrefix(k, "nxs_") {
		t.Errorf("새 키 모양: %q", k)
	}
	for _, bad := range []string{"", "nxs_", "nxk_" + k[4:], k + "x", k[:len(k)-1], "Bearer " + k} {
		if validPushSendKey(bad) {
			t.Errorf("거절해야 함: %q", bad)
		}
	}
}

func TestPushKeyBytes(t *testing.T) {
	if b := pushKeyBytes("BAEC"); len(b) != 3 || b[0] != 4 {
		t.Errorf("base64url: %v", b)
	}
	if b := pushKeyBytes("_-8="); len(b) != 2 {
		t.Errorf("패딩 있는 base64url: %v", b)
	}
	if b := pushKeyBytes("+/8="); len(b) != 2 {
		t.Errorf("표준 base64: %v", b)
	}
	if b := pushKeyBytes("!!"); b != nil {
		t.Errorf("잘못된 값: %v", b)
	}
}

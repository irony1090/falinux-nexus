package mail

import (
	"bytes"
	"context"
	"encoding/json"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

// brevoURL 을 서버 주소로 바꾸고 테스트가 끝나면 되돌린다.
func useServer(t *testing.T, h http.HandlerFunc) {
	t.Helper()
	srv := httptest.NewServer(h)
	old := brevoURL
	brevoURL = srv.URL
	t.Cleanup(func() { brevoURL = old; srv.Close() })
}

func TestSendRequestShape(t *testing.T) {
	var gotHeader http.Header
	var gotBody map[string]any
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		gotHeader = r.Header.Clone()
		if r.Method != http.MethodPost {
			t.Errorf("method = %s", r.Method)
		}
		if err := json.NewDecoder(r.Body).Decode(&gotBody); err != nil {
			t.Errorf("decode: %v", err)
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"messageId":"<abc@brevo>"}`))
	})

	s, err := New("key-1", "Nexus <noreply@example.com>")
	if err != nil {
		t.Fatal(err)
	}
	if !s.Enabled() {
		t.Fatal("Enabled() = false")
	}

	var logBuf bytes.Buffer
	log.SetOutput(&logBuf)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })

	err = s.Send(context.Background(), Message{To: "u@example.com", Subject: "제목", Text: "본문 링크"})
	if err != nil {
		t.Fatal(err)
	}

	for k, want := range map[string]string{"Api-Key": "key-1", "Content-Type": "application/json", "Accept": "application/json"} {
		if got := gotHeader.Get(k); got != want {
			t.Errorf("header %s = %q, want %q", k, got, want)
		}
	}
	sender, _ := gotBody["sender"].(map[string]any)
	if sender["name"] != "Nexus" || sender["email"] != "noreply@example.com" {
		t.Errorf("sender = %v", sender)
	}
	to, _ := gotBody["to"].([]any)
	if len(to) != 1 || to[0].(map[string]any)["email"] != "u@example.com" {
		t.Errorf("to = %v", gotBody["to"])
	}
	if gotBody["subject"] != "제목" || gotBody["textContent"] != "본문 링크" {
		t.Errorf("body = %v", gotBody)
	}
	if _, ok := gotBody["htmlContent"]; ok {
		t.Error("htmlContent 는 HTML 이 비면 빠져야 한다")
	}
	if !strings.Contains(logBuf.String(), "messageId=<abc@brevo>") || strings.Contains(logBuf.String(), "key-1") {
		t.Errorf("log = %q", logBuf.String())
	}
}

func TestSendHTMLIncluded(t *testing.T) {
	var gotBody map[string]any
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewDecoder(r.Body).Decode(&gotBody)
		w.WriteHeader(http.StatusCreated)
	})
	s, err := New("key-1", "noreply@example.com")
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Send(context.Background(), Message{To: "u@example.com", Subject: "s", Text: "t", HTML: "<b>h</b>"}); err != nil {
		t.Fatal(err)
	}
	if gotBody["htmlContent"] != "<b>h</b>" {
		t.Errorf("htmlContent = %v", gotBody["htmlContent"])
	}
	if sender, _ := gotBody["sender"].(map[string]any); sender["email"] != "noreply@example.com" {
		t.Errorf("sender = %v", sender)
	}
}

func TestSendErrorStatus(t *testing.T) {
	const key = "secret-key-123"
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"code":"unauthorized","message":"Key not found"}`))
	})
	s, err := New(key, "noreply@example.com")
	if err != nil {
		t.Fatal(err)
	}
	err = s.Send(context.Background(), Message{To: "u@example.com", Subject: "s", Text: "t"})
	if err == nil {
		t.Fatal("에러가 나와야 한다")
	}
	for _, want := range []string{"401", "unauthorized", "Key not found"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("err %q 에 %q 없음", err, want)
		}
	}
	if strings.Contains(err.Error(), key) {
		t.Errorf("err 에 api key 가 들어감: %q", err)
	}
}

func TestSendRequiresToAndText(t *testing.T) {
	s, err := New("key-1", "noreply@example.com")
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Send(context.Background(), Message{To: "u@example.com"}); err == nil {
		t.Error("본문이 없으면 에러여야 한다")
	}
	if err := s.Send(context.Background(), Message{Text: "t"}); err == nil {
		t.Error("받는 주소가 없으면 에러여야 한다")
	}
}

func TestNewLogOnly(t *testing.T) {
	s, err := New("", "")
	if err != nil {
		t.Fatal(err)
	}
	if s.Enabled() {
		t.Fatal("Enabled() = true")
	}

	var logBuf bytes.Buffer
	log.SetOutput(&logBuf)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })

	if err := s.Send(context.Background(), Message{To: "u@example.com", Subject: "s", Text: "https://x/verify?t=1"}); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(logBuf.String(), "https://x/verify?t=1") {
		t.Errorf("로그에 본문 링크가 없음: %q", logBuf.String())
	}
}

func TestNewInvalidFrom(t *testing.T) {
	if _, err := New("k", "not an address"); err == nil {
		t.Fatal("잘못된 from 은 에러여야 한다")
	}
}

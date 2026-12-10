// Package mail 은 거래성 메일(가입 인증·비밀번호 재설정 등)을 Brevo REST API로 보낸다.
package mail

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	netmail "net/mail"
	"time"
)

// 테스트에서 httptest.Server 로 바꿔 끼운다.
var brevoURL = "https://api.brevo.com/v3/smtp/email"

const maxBody = 4 << 10 // 응답 본문은 최대 4 KiB 만 읽는다

type Message struct {
	To      string // 받는 주소
	Subject string
	Text    string // 평문 본문(필수)
	HTML    string // 선택
}

type Sender interface {
	Send(ctx context.Context, m Message) error
	Enabled() bool // true = 실제 발송(Brevo), false = 로그만
}

// New: apiKey 가 비면 로그만 남기는 Sender. from 은 "이름 <주소>" 또는 "주소".
func New(apiKey, from string) (Sender, error) {
	if apiKey == "" {
		return logSender{}, nil
	}
	addr, err := netmail.ParseAddress(from)
	if err != nil {
		return nil, fmt.Errorf("mail: 보내는 주소 형식 오류: %w", err)
	}
	return &brevoSender{
		apiKey: apiKey,
		from:   party{Name: addr.Name, Email: addr.Address},
		client: &http.Client{Timeout: 10 * time.Second},
	}, nil
}

type logSender struct{}

func (logSender) Enabled() bool { return false }

func (logSender) Send(_ context.Context, m Message) error {
	log.Printf("[mail] (발송 꺼짐) to=%s subject=%s\n%s", m.To, m.Subject, m.Text)
	return nil
}

type party struct {
	Name  string `json:"name,omitempty"`
	Email string `json:"email"`
}

type brevoRequest struct {
	Sender      party   `json:"sender"`
	To          []party `json:"to"`
	Subject     string  `json:"subject"`
	TextContent string  `json:"textContent"`
	HTMLContent string  `json:"htmlContent,omitempty"`
}

type brevoSender struct {
	apiKey string
	from   party
	client *http.Client
}

func (*brevoSender) Enabled() bool { return true }

func (s *brevoSender) Send(ctx context.Context, m Message) error {
	if m.To == "" || m.Text == "" {
		return errors.New("mail: 받는 주소와 평문 본문은 필수")
	}
	body, err := json.Marshal(brevoRequest{
		Sender:      s.from,
		To:          []party{{Email: m.To}},
		Subject:     m.Subject,
		TextContent: m.Text,
		HTMLContent: m.HTML,
	})
	if err != nil {
		return fmt.Errorf("mail: 요청 만들기: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, brevoURL, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("mail: 요청 만들기: %w", err)
	}
	req.Header.Set("api-key", s.apiKey)
	req.Header.Set("content-type", "application/json")
	req.Header.Set("accept", "application/json")

	resp, err := s.client.Do(req)
	if err != nil {
		return fmt.Errorf("mail: brevo 요청: %w", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, maxBody))

	var out struct {
		MessageID string `json:"messageId"`
		Code      string `json:"code"`
		Message   string `json:"message"`
	}
	_ = json.Unmarshal(raw, &out) // 본문이 JSON 이 아니어도 상태 코드만으로 판단한다

	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return fmt.Errorf("mail: brevo 발송 실패 HTTP %d code=%q message=%q", resp.StatusCode, out.Code, out.Message)
	}
	log.Printf("[mail] 보냄 to=%s subject=%s messageId=%s", m.To, m.Subject, out.MessageID)
	return nil
}

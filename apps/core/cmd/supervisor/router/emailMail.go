package router

import (
	"fmt"
	"html"
	"strings"

	"nexus/cmd/supervisor/constants"
	"nexus/internal/supervisor/mail"
)

// 메일 서식 3종(인증번호·재설정·아이디) → REF-email-pin.md "메일 서식 결정"
// 메일 앱은 flex·외부 스타일을 안 받으므로 표 + style 속성으로 쓴다. 색도 Vuetify 밖이라 값을 직접 적는다

type mailDoc struct {
	title  string
	lead   string
	box    string // 번호·아이디
	boxCSS string
	note   string // 상자 아래 작은 안내("" = 없음)
	foot   string
}

const (
	codeBoxCSS = "font-size:36px;letter-spacing:12px;text-indent:12px;" // 마지막 글자 뒤 간격만큼 앞을 밀어 가운데로
	idBoxCSS   = "font-size:22px;word-break:break-all;"
)

// verifyMail: 제목에 번호를 넣지 않는다 — 실제 발송 로그에 제목이 찍힌다
func verifyMail(to, lead, code string) mail.Message {
	return buildMail(to, "이메일 인증번호", mailDoc{
		title: "이메일 인증", lead: lead, box: code, boxCSS: codeBoxCSS,
		note: "인증번호는 30분 동안 쓸 수 있고, 5번 틀리면 새 번호를 받아야 합니다.",
		foot: "본인이 요청하지 않았다면 이 메일을 무시하세요. 인증번호는 다른 사람에게 알려 주지 마세요.",
	})
}

func resetMail(to, nickname, code string) mail.Message {
	return buildMail(to, "비밀번호 재설정 인증번호", mailDoc{
		title: "비밀번호 재설정",
		lead:  nickname + "님, 비밀번호 찾기 화면에 아래 인증번호를 입력하고 새 비밀번호를 정해 주세요.",
		box:   code, boxCSS: codeBoxCSS,
		note: "인증번호는 30분 동안 한 번만 쓸 수 있고, 5번 틀리면 새 번호를 받아야 합니다. 비밀번호를 바꾸면 로그인한 모든 기기에서 로그아웃됩니다.",
		foot: "본인이 요청하지 않았다면 이 메일을 무시하세요. 비밀번호는 바뀌지 않습니다. 인증번호는 다른 사람에게 알려 주지 마세요.",
	})
}

func findIDMail(to, nickname, ident string) mail.Message {
	return buildMail(to, "아이디 안내", mailDoc{
		title: "아이디 안내", lead: nickname + "님의 로그인 아이디는 아래와 같습니다.",
		box: ident, boxCSS: idBoxCSS,
		foot: "본인이 요청하지 않았다면 이 메일을 무시하세요.",
	})
}

// mailLogo: PUBLIC_URL이 있을 때만 그림 — 요청 Origin을 쓰면 남의 주소 그림을 메일에 넣을 수 있다
func mailLogo() string {
	base := strings.TrimRight(constants.GetEnv().PublicURL, "/")
	if base == "" {
		return ""
	}
	return fmt.Sprintf(`<td style="padding-right:10px"><img src="%s/mail-logo.png" alt="Nexus" width="36" height="36" style="display:block;border:0;border-radius:8px"></td>`, html.EscapeString(base))
}

func buildMail(to, subject string, d mailDoc) mail.Message {
	parts := []string{d.lead, d.box}
	if d.note != "" {
		parts = append(parts, d.note)
	}
	parts = append(parts, d.foot)

	e := html.EscapeString
	var h strings.Builder
	h.WriteString(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#eef2f6">`)
	h.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef2f6" style="background:#eef2f6;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif"><tr><td align="center" style="padding:32px 12px">`)
	h.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;text-align:left">`)
	fmt.Fprintf(&h, `<tr><td style="padding:0 4px 20px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>%s<td style="font-size:20px;font-weight:700;color:#10161e">Nexus</td></tr></table></td></tr>`, mailLogo())
	h.WriteString(`<tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid #dde3ea;border-radius:12px;padding:32px 28px">`)
	fmt.Fprintf(&h, `<h1 style="margin:0 0 16px;font-size:22px;line-height:1.4;font-weight:700;color:#10161e">%s</h1>`, e(d.title))
	fmt.Fprintf(&h, `<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#3b4654">%s</p>`, e(d.lead))
	h.WriteString(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>`)
	fmt.Fprintf(&h, `<td align="center" bgcolor="#eef2f6" style="background:#eef2f6;border-radius:10px;padding:22px 8px;font-family:SFMono-Regular,Consolas,'Liberation Mono',monospace;font-weight:700;color:#10161e;%s">%s</td></tr></table>`, d.boxCSS, e(d.box))
	if d.note != "" {
		fmt.Fprintf(&h, `<p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#5b6673">%s</p>`, e(d.note))
	}
	h.WriteString(`</td></tr>`)
	fmt.Fprintf(&h, `<tr><td style="padding:20px 4px 0;font-size:12px;line-height:1.6;color:#5b6673">%s</td></tr>`, e(d.foot))
	h.WriteString(`</table></td></tr></table></body></html>`)
	return mail.Message{To: to, Subject: "[Nexus] " + subject, Text: strings.Join(parts, "\n\n"), HTML: h.String()}
}

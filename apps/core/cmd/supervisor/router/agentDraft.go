package router

import (
	"bytes"
	"context"
	"regexp"
	"strings"
	"unicode/utf8"
)

// 사용자가 치다 만 글 — 남아 있으면 에이전트 글이 그 뒤에 붙어 실행되므로 보내지 않는다. REF-agent-mcp.md "치다 만 글"
// 입력만 보면 키 하나로 답한 것(권한 창의 1, less의 q)도 글로 보여서, 끝내 판정은 화면의 커서 앞 글자로 한다

const agentDraftMax = 4096 // 글자 수

type agentDraft struct {
	buf    []rune
	edited bool // 위·아래로 지난 명령을 불러왔을 수 있음
	moved  bool // 커서를 글 가운데로 옮김: Ctrl+U가 커서 뒤를 남긴다
	unsure bool // 붙여넣음·이어 씀·가운데를 고침: 화면의 글을 짐작할 수 없어 Enter나 지울 때까지 남은 것으로 봄
}

func (d *agentDraft) empty() bool { return len(d.buf) == 0 && !d.edited && !d.moved && !d.unsure }

func (d *agentDraft) put(r rune) {
	if len(d.buf) >= agentDraftMax {
		d.unsure = true
		return
	}
	d.buf = append(d.buf[:len(d.buf):len(d.buf)], r) // 새로 복사: draft()가 준 사본과 배열을 같이 쓰지 않게
}

// feed: 사용자가 친 묶음을 반영한다. true = 제출하는 Enter가 있음(붙여넣은 줄바꿈·이어 쓰는 줄은 아님)
func (d *agentDraft) feed(b []byte) (entered bool) {
	touch := func(flag *bool) { // 쓰던 글이 있을 때만 뜻이 있는 키
		if len(d.buf) > 0 {
			*flag = true
		}
	}
	for len(b) > 0 {
		if rest, ok := bytes.CutPrefix(b, []byte(pasteOpen)); ok {
			_, b, _ = bytes.Cut(rest, []byte(pasteClose))
			d.unsure = true
			continue
		}
		if b[0] == 0x1b {
			n := escLen(b)
			switch last := b[n-1]; {
			case n == 2 && last == '\r':
				d.unsure = true // Alt+Enter = 줄바꿈
			case n >= 3 && (last == 'A' || last == 'B'):
				d.edited = true // 위·아래 = 지난 명령
			case n >= 3 && last == 'F': // End: 커서가 다시 맨 뒤
				d.moved = false
			case n >= 3 && strings.IndexByte("CDH", last) >= 0:
				touch(&d.moved)
			case n == 2, n == 4 && last == '~':
				touch(&d.unsure)
			}
			b = b[n:]
			continue
		}
		r, n := utf8.DecodeRune(b)
		b = b[n:]
		switch {
		case r == '\r' || r == '\n':
			if k := len(d.buf); k > 0 && d.buf[k-1] == '\\' && !d.edited && !d.moved {
				d.unsure = true // 역슬래시 + Enter = 줄을 이어 씀
				continue
			}
			*d, entered = agentDraft{}, true
		case r == 0x03 || (r == 0x15 && !d.moved): // Ctrl+C · Ctrl+U
			*d = agentDraft{}
		case r == 0x7f || r == 0x08:
			if k := len(d.buf); d.moved {
				d.unsure = true
			} else if k > 0 {
				d.buf = d.buf[:k-1]
			}
		case r == 0x0e || r == 0x10 || r == 0x12 || r == 0x19: // Ctrl+N·P(지난 명령) · R(찾기) · Y(붙이기)
			d.edited = true
		case r == 0x05: // Ctrl+E
			d.moved = false
		case r == 0x01 || r == 0x02 || r == 0x06: // Ctrl+A·B·F
			touch(&d.moved)
		case r == '\t' || r == 0x0b || r == 0x17: // Tab · Ctrl+K · W
			touch(&d.unsure)
		case r >= 0x20:
			d.unsure = d.unsure || d.moved
			d.put(r)
		}
	}
	return entered
}

// escLen: b 맨 앞 ESC 시퀀스의 길이
func escLen(b []byte) int {
	if len(b) < 2 || b[1] == 0x1b {
		return 1
	}
	switch b[1] {
	case 'O':
		return min(3, len(b))
	case '[':
		for i := 2; i < len(b); i++ {
			if b[i] >= 0x40 && b[i] <= 0x7e {
				if i == 2 && b[i] == 'M' { // 옛 마우스 보고: 뒤에 3바이트
					return min(6, len(b))
				}
				return i + 1
			}
		}
		return len(b)
	}
	return 2
}

// left: 커서 앞의 글(before)과 커서 줄(row)로 보아 글이 아직 남아 있나
func (d *agentDraft) left(before, row string, alt bool) bool {
	if d.unsure || (d.edited && !alt) { // 전체 화면의 위·아래는 대개 메뉴·스크롤이라 화면으로 본다
		return true
	}
	rs := []rune(strings.TrimRight(string(d.buf), " "))
	if len(rs) == 0 {
		return false
	}
	end := string(rs[len(rs)-1:])
	if d.moved && (strings.Contains(row, string(rs[max(0, len(rs)-4):])) || strings.HasSuffix(strings.TrimRight(row, " "), end)) {
		return true
	}
	return strings.HasSuffix(strings.TrimRight(before, " "), end)
}

// agentDraftLeft: 그 터미널에 사용자가 치다 만 글이 있나. ver = 확인한 때(begin에 넘김)
func (r *supervisorRouter) agentDraftLeft(ctx context.Context, uid string) (left bool, ver int, err error) {
	d, ver := r.inputs.draft(uid)
	if d.empty() || d.unsure {
		return d.unsure, ver, nil
	}
	scr, err := r.agentScreen(ctx, uid, 0)
	if err != nil {
		return false, ver, err
	}
	before, row := scr.Around()
	return d.left(before, row, scr.Alt), ver, nil
}

var mousePassive = regexp.MustCompile(`^(\x1b\[<(3[5-9]|[4-9][0-9]|1[0-2][0-9]);[0-9]+;[0-9]+[Mm])+$`)

// passiveInput: 사람이 무엇을 넣은 것이 아닌 묶음 — xterm의 자동 응답, 마우스를 그냥 움직임·휠(보고만 하는 프로그램에서 계속 온다)
func passiveInput(d []byte) bool { return termReply(d) || mousePassive.Match(d) }

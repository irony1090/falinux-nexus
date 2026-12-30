package router

import (
	"bytes"
	"context"
	"fmt"
	"strings"
	"sync"
	"time"
)

// 에이전트 입력과 사용자 입력을 터미널마다 한 줄로 세운다 — REF-agent-mcp.md "입력 한 줄"

const (
	agentTypeQuiet = 2 * time.Second        // 사용자가 친 뒤 이만큼 조용해야 에이전트가 보냄
	agentTypeWait  = 10 * time.Second       // 그때까지 기다리는 최대
	agentChunkGap  = 150 * time.Millisecond // 글 -> Enter -> 키 사이(붙여 보내면 TUI가 Enter를 붙여넣은 줄바꿈으로 봄)
	agentHeldMax   = 64 << 10               // 에이전트가 보내는 동안 미뤄 둘 사용자 입력(바이트)
	agentTextMax   = 32 << 10
	agentKeysMax   = 32

	pasteOpen  = "\x1b[200~"
	pasteClose = "\x1b[201~"
)

type inputLine struct {
	typed time.Time     // 사용자가 마지막으로 친 때
	ver   int           // 칠 때마다 +1(begin이 확인한 글이 그대로인지)
	draft agentDraft    // 사용자가 치다 만 글(agentDraft.go)
	busy  bool          // 에이전트가 보내는 중 -> 사용자 입력은 held에
	held  [][]byte      // 온 순서
	heldN int           // held 바이트
	turn  chan struct{} // 에이전트끼리의 차례(크기 1)
}

type inputGate struct {
	mu sync.Mutex
	m  map[string]*inputLine // uid
}

func newInputGate() *inputGate { return &inputGate{m: map[string]*inputLine{}} }

func (g *inputGate) line(uid string) *inputLine {
	l := g.m[uid]
	if l == nil {
		l = &inputLine{turn: make(chan struct{}, 1)}
		g.m[uid] = l
	}
	return l
}

func (g *inputGate) drop(uid string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	delete(g.m, uid)
}

// user: 브라우저 입력이 올 때마다. held = 에이전트가 보내는 중이라 맡아 둠(끝나면 순서대로 나감) -> 부른 쪽은 쓰지 않는다. entered = Enter로 제출함
func (g *inputGate) user(uid string, data []byte, now time.Time) (held, entered bool) {
	g.mu.Lock()
	defer g.mu.Unlock()
	l := g.m[uid]
	typing := !passiveInput(data)
	if l == nil {
		if !typing {
			return false, false
		}
		l = g.line(uid)
	}
	if typing {
		l.typed = now
		l.ver++
		entered = l.draft.feed(data)
	}
	if !l.busy {
		return false, entered
	}
	if l.heldN+len(data) <= agentHeldMax { // 넘치면 버림(0.몇 초 사이에 64KB = 사람 입력이 아님)
		l.held = append(l.held, bytes.Clone(data))
		l.heldN += len(data)
	}
	return true, entered
}

func (g *inputGate) draft(uid string) (d agentDraft, ver int) {
	g.mu.Lock()
	defer g.mu.Unlock()
	l := g.line(uid)
	return l.draft, l.ver
}

// lock: 그 터미널에 보내는 에이전트의 차례를 잡는다
func (g *inputGate) lock(ctx context.Context, uid string) (unlock func(), err error) {
	g.mu.Lock()
	turn := g.line(uid).turn
	g.mu.Unlock()
	select {
	case turn <- struct{}{}:
		return func() { <-turn }, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// begin: 사용자가 조용하고 ver(치다 만 글을 확인한 때) 뒤로 친 것이 없으면 보내기 시작(busy). 아니면 더 기다릴 시간을 돌려준다.
// 순서 의존: 조용한지 보는 것과 busy를 켜는 것이 한 잠금 안이어야 한다 — 따로면 그 사이에 온 사용자 입력이 에이전트 글 중간에 끼어든다
func (g *inputGate) begin(uid string, ver int, now time.Time) (wait time.Duration) {
	g.mu.Lock()
	defer g.mu.Unlock()
	l := g.line(uid)
	if rest := agentTypeQuiet - now.Sub(l.typed); rest > 0 {
		return rest
	}
	if l.ver != ver {
		return agentPoll
	}
	l.busy = true
	l.draft = agentDraft{} // 남은 글이 없다고 확인됨
	return 0
}

// end: 맡아 둔 사용자 입력을 온 순서대로 내보내고 busy를 끈다.
// 순서 의존: held가 빈 것을 확인한 잠금 안에서 busy를 끈다 — 먼저 끄면 뒤에 온 입력이 맡아 둔 것보다 앞서 나간다
func (g *inputGate) end(uid string, write func([]byte)) {
	for {
		g.mu.Lock()
		l := g.m[uid]
		if l == nil {
			g.mu.Unlock()
			return
		}
		held := l.held
		l.held, l.heldN = nil, 0
		if len(held) == 0 {
			l.busy = false
			g.mu.Unlock()
			return
		}
		g.mu.Unlock()
		for _, d := range held {
			write(d)
		}
	}
}

// termReply: xterm이 프로그램의 질의에 스스로 보내는 응답·포커스 알림인가(사람이 친 것이 아님).
// CSI(I·O·R·c·n·t·y로 끝남)·OSC·DCS 하나로만 된 묶음. Shift+F3(ESC[1;2R)도 여기 들지만 입력을 미루는 판단에만 쓴다
func termReply(d []byte) bool {
	if len(d) < 3 || d[0] != 0x1b {
		return false
	}
	switch d[1] {
	case ']', 'P': // 안에 제어 문자가 있으면 응답이 아님(응답인 척 Enter를 넣지 못하게)
		body, ok := bytes.CutSuffix(d[2:], []byte("\x1b\\"))
		if !ok {
			body, ok = bytes.CutSuffix(d[2:], []byte("\a"))
		}
		return ok && !bytes.ContainsFunc(body, func(r rune) bool { return r < 0x20 || r == 0x7f })
	case '[':
		for _, b := range d[2 : len(d)-1] {
			if b < 0x20 || b > 0x3f { // 매개변수·중간 바이트만
				return false
			}
		}
		return strings.IndexByte("IORcnty", d[len(d)-1]) >= 0
	}
	return false
}

var agentKeyBytes = map[string]string{
	"enter": "\r", "esc": "\x1b", "escape": "\x1b", "tab": "\t", "shift+tab": "\x1b[Z", "backspace": "\x7f", "space": " ", "delete": "\x1b[3~",
	"up": "\x1b[A", "down": "\x1b[B", "right": "\x1b[C", "left": "\x1b[D", "home": "\x1b[H", "end": "\x1b[F", "pageup": "\x1b[5~", "pagedown": "\x1b[6~",
}

// agentKeySeq: 키 이름 -> 보낼 바이트. ctrl+글자는 계산
func agentKeySeq(name string) (string, bool) {
	k := strings.ToLower(strings.TrimSpace(name))
	if s, ok := agentKeyBytes[k]; ok {
		return s, true
	}
	if rest, ok := strings.CutPrefix(k, "ctrl+"); ok && len(rest) == 1 && rest[0] >= 'a' && rest[0] <= 'z' {
		return string(rune(rest[0] - 'a' + 1)), true
	}
	return "", false
}

// agentChunks: 보낼 묶음들(사이에 agentChunkGap). 여러 줄은 프로그램이 붙여넣기 묶음을 켰으면(모르면 켠 것으로) 묶어서 한 번에,
// 껐으면 줄마다 Enter. 한 줄은 묶지 않는다 — 키 하나를 기다리는 물음(y/n·번호)은 붙여넣기를 키로 안 받음
func agentChunks(text string, enter *bool, keys []string, paste bool) ([]string, error) {
	if len(text) > agentTextMax {
		return nil, agentDenied(fmt.Sprintf("text가 너무 깁니다(최대 %dKB). 나눠 보내거나 파일로 넘기세요", agentTextMax>>10))
	}
	if len(keys) > agentKeysMax {
		return nil, agentDenied(fmt.Sprintf("keys는 한 번에 %d개까지입니다", agentKeysMax))
	}
	var out []string
	if text != "" {
		text = strings.ReplaceAll(strings.ReplaceAll(text, "\r\n", "\n"), "\r", "\n")
		switch {
		case !strings.Contains(text, "\n"):
		case paste:
			text = pasteOpen + strings.ReplaceAll(text, pasteClose, "") + pasteClose // 글 안의 끝 표시가 묶음을 일찍 닫지 못하게
		default:
			text = strings.ReplaceAll(text, "\n", "\r")
		}
		out = append(out, text)
		if enter == nil || *enter {
			out = append(out, "\r")
		}
	}
	for _, name := range keys {
		k, ok := agentKeySeq(name)
		if !ok {
			return nil, agentDenied("모르는 키입니다: " + name + " (enter, esc, tab, shift+tab, backspace, delete, space, up, down, left, right, home, end, pageup, pagedown, ctrl+a~z)")
		}
		out = append(out, k)
	}
	if len(out) == 0 {
		return nil, agentDenied("text나 keys 중 하나는 있어야 합니다")
	}
	return out, nil
}

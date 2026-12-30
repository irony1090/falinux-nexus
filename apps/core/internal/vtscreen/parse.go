package vtscreen

import "unicode/utf8"

const (
	maxParam  = 99999 // 숫자 인자 상한(넘으면 이 값)
	maxParams = 32    // 인자 개수 상한(넘으면 버림)
)

type state int

const (
	stText   state = iota
	stEsc          // ESC 다음
	stEscArg       // ESC + 중간 바이트(문자 집합 지정 등) 다음
	stCSI
	stString    // OSC·DCS·APC·PM·SOS — 끝날 때까지 버림
	stStringEsc // 문자열 안의 ESC 다음(\면 끝)
)

type parser struct {
	st     state
	inter  byte // 중간 바이트(없으면 0)
	prefix byte // CSI 앞의 ? > < =
	osc    bool // BEL로도 끝나는 문자열인가
	params []int
}

// feed는 data를 끝까지 처리한다. 매 반복이 1바이트 이상 나아가므로 반드시 끝난다.
func (t *term) feed(data []byte) {
	p := parser{params: make([]int, 0, maxParams)}
	for i := 0; i < len(data); {
		b := data[i]
		if b >= 0x80 && p.st != stString {
			p.st = stText // 시퀀스 중간의 비 ASCII는 시퀀스를 버리고 글자로
			if !utf8.FullRune(data[i:]) {
				return // 끝이 잘린 글자
			}
			r, n := utf8.DecodeRune(data[i:])
			if r >= 0xa0 { // C1(U+0080~9F)은 버림
				t.put(r)
			}
			i += n
			continue
		}
		i++
		t.step(&p, b)
	}
}

func (t *term) step(p *parser, b byte) {
	switch {
	case p.st == stString:
		switch {
		case b == 0x1b:
			p.st = stStringEsc
		case b == 0x18 || b == 0x1a || (b == 0x07 && p.osc):
			p.st = stText
		}
		return
	case p.st == stStringEsc && b == '\\':
		p.st = stText
		return
	case p.st == stStringEsc:
		p.st = stEsc // ST가 아닌 ESC = 문자열이 끊기고 새 시퀀스
	}
	switch {
	case b == 0x1b:
		p.st, p.inter = stEsc, 0
		return
	case b == 0x18 || b == 0x1a:
		p.st = stText
		return
	case b < 0x20:
		t.control(b) // 시퀀스 중간의 C0는 실행하고 시퀀스를 잇는다
		return
	case b == 0x7f:
		return
	}
	switch p.st {
	case stText:
		t.put(rune(b))
	case stEsc:
		t.escape(p, b)
	case stEscArg:
		if b < 0x30 {
			p.inter = 1 // 중간 바이트가 둘 이상인 시퀀스는 쓰지 않음
			return
		}
		p.st = stText
		if p.inter >= '(' && p.inter <= '+' {
			t.cur.g[p.inter-'('] = b == '0'
		}
	case stCSI:
		switch {
		case b >= '0' && b <= '9':
			n := len(p.params) - 1
			p.params[n] = min(p.params[n]*10+int(b-'0'), maxParam)
		case b == ';' || b == ':':
			if len(p.params) < maxParams {
				p.params = append(p.params, 0)
			} else {
				p.params[maxParams-1] = 0
			}
		case b >= 0x3c && b <= 0x3f:
			p.prefix = b
		case b < 0x30:
			p.inter = b
		default:
			p.st = stText
			t.csi(p, b)
		}
	}
}

func (t *term) control(b byte) {
	switch b {
	case '\b':
		t.moveX(t.cur.x - 1)
	case '\t':
		t.tab(1)
	case '\n', '\v', '\f':
		t.index()
		if t.newline {
			t.cur.x = 0
		}
	case '\r':
		t.moveX(0)
	case 0x0e:
		t.cur.gl = 1
	case 0x0f:
		t.cur.gl = 0
	}
}

func (t *term) escape(p *parser, b byte) {
	p.st = stText
	switch b {
	case '[':
		p.st, p.prefix, p.inter = stCSI, 0, 0
		p.params = append(p.params[:0], 0)
	case ']':
		p.st, p.osc = stString, true
	case 'P', '_', '^', 'X', 'k': // DCS APC PM SOS, k = screen·tmux 제목
		p.st, p.osc = stString, false
	case '7':
		t.save()
	case '8':
		t.restore()
	case 'D':
		t.index()
	case 'E':
		t.index()
		t.moveX(0)
	case 'M':
		t.reverseIndex()
	case 'H':
		t.tabs[t.cur.x] = true
	case 'c':
		t.scr = &t.main
		t.reset()
	case 'n':
		t.cur.gl = 2
	case 'o':
		t.cur.gl = 3
	default:
		if b < 0x30 {
			p.st, p.inter = stEscArg, b
		}
	}
}

// csi는 끝 바이트 b로 CSI 명령을 실행한다. 모르는 것(SGR 등)은 무시한다.
func (t *term) csi(p *parser, b byte) {
	arg := func(i int) int { // 없거나 0이면 1
		if i < len(p.params) {
			return max(p.params[i], 1)
		}
		return 1
	}
	if p.inter != 0 {
		if p.inter == '!' && b == 'p' { // DECSTR
			t.scr.top, t.scr.bot, t.scr.saved = 0, t.rows-1, cursor{}
			t.cur.origin, t.cur.g, t.cur.gl = false, [4]bool{}, 0
			t.noWrap, t.insert = false, false
		}
		return
	}
	if p.prefix != 0 {
		switch {
		case p.prefix != '?':
		case b == 'h' || b == 'l':
			for _, m := range p.params {
				t.privateMode(m, b == 'h')
			}
		case b == 'J':
			t.eraseDisplay(p.params[0])
		case b == 'K':
			t.eraseLine(p.params[0])
		}
		return
	}
	n := arg(0)
	c, s := &t.cur, t.scr
	switch b {
	case '@':
		t.insertCells(n)
		c.pend = false
	case 'A':
		t.up(n)
	case 'B', 'e':
		t.down(n)
	case 'C', 'a':
		t.moveX(c.x + n)
	case 'D':
		t.moveX(c.x - n)
	case 'E':
		t.down(n)
		t.moveX(0)
	case 'F':
		t.up(n)
		t.moveX(0)
	case 'G', '`':
		t.moveX(n - 1)
	case 'H', 'f':
		t.moveY(n - 1)
		t.moveX(arg(1) - 1)
	case 'd':
		t.moveY(n - 1)
	case 'I':
		t.tab(n)
	case 'Z':
		t.backTab(n)
	case 'J':
		t.eraseDisplay(p.params[0])
	case 'K':
		t.eraseLine(p.params[0])
	case 'X':
		t.eraseCells(c.y, c.x, min(c.x+n, t.cols))
		c.pend = false
	case 'P':
		t.deleteCells(n)
		c.pend = false
	case 'L', 'M':
		if c.y < s.top || c.y > s.bot {
			return
		}
		if b == 'L' {
			t.scrollDown(c.y, s.bot, n)
		} else {
			t.deleteLines(c.y, s.bot, n)
		}
		t.moveX(0)
	case 'S':
		t.scrollUp(s.top, s.bot, n)
	case 'T':
		if len(p.params) == 1 { // 인자가 여럿이면 마우스 추적
			t.scrollDown(s.top, s.bot, n)
		}
	case 'b':
		if t.last != 0 {
			for range min(n, t.cols) { // 한 줄 폭까지만
				t.putRaw(t.last)
			}
		}
	case 'g':
		switch p.params[0] {
		case 0:
			t.tabs[c.x] = false
		case 3:
			clear(t.tabs)
		}
	case 'h', 'l':
		for _, m := range p.params {
			switch m {
			case 4:
				t.insert = b == 'h'
			case 20:
				t.newline = b == 'h'
			}
		}
	case 'r':
		bot := t.rows
		if len(p.params) > 1 && p.params[1] > 0 {
			bot = min(p.params[1], t.rows)
		}
		if n < bot {
			s.top, s.bot = n-1, bot-1
			t.moveY(0)
			t.moveX(0)
		}
	case 's':
		t.save()
	case 'u':
		t.restore()
	}
}

func (t *term) privateMode(m int, on bool) {
	switch {
	case m == 6:
		t.cur.origin = on
		t.moveY(0)
		t.moveX(0)
	case m == 7:
		t.noWrap = !on
	case m == 1048 && on:
		t.save()
	case m == 1048:
		t.restore()
	case isAltMode(m):
		t.setAlt(on, m)
	}
}

// eraseFrom은 "커서부터" 지울 때의 시작 칸이다. 줄 넘김을 미룬 상태면 마지막 글자를 지우지 않는다(xterm.js·tmux와 같음).
func (t *term) eraseFrom() int {
	if t.cur.pend {
		return t.cols
	}
	return t.cur.x
}

func (t *term) eraseLine(mode int) {
	switch mode {
	case 0:
		t.eraseCells(t.cur.y, t.eraseFrom(), t.cols)
	case 1:
		t.eraseCells(t.cur.y, 0, t.cur.x+1)
	case 2:
		t.eraseCells(t.cur.y, 0, t.cols)
	}
}

func (t *term) eraseDisplay(mode int) {
	lines := t.scr.lines
	switch mode {
	case 0:
		t.eraseLine(0)
		clearLines(lines[t.cur.y+1:])
	case 1:
		clearLines(lines[:t.cur.y])
		t.eraseLine(1)
	case 2:
		clearLines(lines)
	case 3:
		t.history = t.history[:0]
	}
}

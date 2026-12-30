// Package vtscreen은 터미널 원본 출력(제어 문자 포함)을 사람이 보는 "지금 화면 글자"로 바꾼다.
package vtscreen

const (
	maxCols    = 1000
	maxRows    = 500
	maxHistory = 10000      // maxLines 상한
	ringCap    = 256 * 1024 // 원본 버퍼 상한(hold.ScreenCap과 같은 값) — 이만큼 차 있으면 앞이 잘린 것으로 본다
	headScan   = 4096       // 앞이 잘린 data에서 버릴 조각을 찾는 범위
)

// Result는 Render가 만든 화면이다.
type Result struct {
	Lines     []string // 위에서 아래로. 각 줄 오른쪽 공백은 뺌, 맨 끝의 빈 줄들도 뺌
	CursorRow int      // Lines 기준 0부터. 뺀 빈 줄에 있으면 len(Lines) 이상, maxLines로 잘린 위쪽에 있으면 음수
	CursorCol int
	Alt       bool // 마지막 상태가 alt screen인가
}

// Around는 커서 줄에서 커서 앞의 글과 그 줄 전체를 반환한다. 커서가 맨 앞이면 앞 줄이 이어진 것으로 보고 앞 줄을 준다.
func (r Result) Around() (before, row string) {
	y, x := r.CursorRow, r.CursorCol
	if x == 0 {
		y, x = y-1, maxCols
	}
	if y < 0 || y >= len(r.Lines) {
		return "", ""
	}
	row, w := r.Lines[y], 0
	for i, c := range row {
		if w >= x && runeWidth(c) > 0 { // 폭 0(결합 문자)은 앞 글자에 붙은 것
			return row[:i], row
		}
		w += runeWidth(c)
	}
	return row, row
}

// Render는 data를 cols x rows 터미널에 처음부터 써 본 뒤의 화면을 반환한다.
// data는 앞이 잘려 있을 수 있고, alt는 진입 시퀀스가 잘려 나갔을 때만 쓴다.
// maxLines는 일반 화면에서 위로 올라간 줄까지 합쳐 끝에서부터 최대 몇 줄인지(0 이하 = 화면만). alt면 무시한다.
func Render(data []byte, cols, rows int, alt bool, maxLines int) Result {
	if cols <= 0 || rows <= 0 {
		cols, rows = 80, 24
	}
	cols, rows = min(cols, maxCols), min(rows, maxRows)
	maxLines = min(max(maxLines, 0), maxHistory)

	first, seen := firstAltSwitch(data)
	cut := len(data) >= ringCap || (alt && !seen)
	t := newTerm(cols, rows, maxLines)
	if cut {
		// 첫 전환이 "해제"면 잘린 앞부분은 alt screen 안이었다 — 일반 화면에 섞이지 않게 alt에서 시작한다.
		if (seen && !first) || (!seen && alt) {
			t.scr = &t.alt
		}
		data = dropHead(data)
	}
	t.feed(skipContinuation(data))
	return t.result(maxLines)
}

// dropHead는 잘린 제어 문자열의 나머지("8;5;12m" 등)가 글자로 찍히지 않게 첫 ESC·LF·CR 앞을 버린다.
func dropHead(data []byte) []byte {
	for i, b := range data[:min(len(data), headScan)] {
		if b == 0x1b || b == '\n' || b == '\r' {
			return data[i:]
		}
	}
	return data
}

// skipContinuation은 맨 앞의 잘린 UTF-8 뒷바이트(최대 3개)를 버린다.
func skipContinuation(data []byte) []byte {
	for i := 0; i < 3 && len(data) > 0 && data[0]&0xc0 == 0x80; i++ {
		data = data[1:]
	}
	return data
}

// firstAltSwitch는 처음 나온 alt screen 전환이 진입(true)인지 해제(false)인지 반환한다. 없으면 seen=false.
func firstAltSwitch(data []byte) (enter, seen bool) {
	for i := 0; i+3 < len(data); i++ {
		if data[i] != 0x1b || data[i+1] != '[' || data[i+2] != '?' {
			continue
		}
		n, hit := 0, false
		for i += 3; i < len(data); i++ {
			b := data[i]
			if b >= '0' && b <= '9' {
				n = min(n*10+int(b-'0'), maxParam)
				continue
			}
			hit = hit || isAltMode(n)
			n = 0
			if b == ';' {
				continue
			}
			if hit && (b == 'h' || b == 'l') {
				return b == 'h', true
			}
			if b == 0x1b {
				i-- // 끊긴 시퀀스 뒤에 바로 새 시퀀스가 온 경우
			}
			break
		}
	}
	return false, false
}

func isAltMode(n int) bool { return n == 47 || n == 1047 || n == 1049 }

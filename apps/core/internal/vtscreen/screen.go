package vtscreen

import (
	"slices"
	"strings"
)

const (
	contRune = -1 // 두 칸 글자의 오른쪽 칸
	maxMarks = 8  // 한 칸에 붙는 결합 문자 수 상한
)

// cell은 화면 한 칸이다. r = 0이면 빈칸, mark는 term.marks의 번호(0 = 결합 문자 없음).
type cell struct {
	r    rune
	mark uint32
}

type cursor struct {
	x, y   int
	pend   bool // 마지막 칸에 쓴 뒤 줄 넘김을 미룬 상태
	origin bool
	g      [4]bool // G0~G3이 DEC 선 그리기인가
	gl     int
}

// screen은 일반·alt 화면 하나다. 줄은 쓴 만큼만 길이를 가진다(짧은 줄 = 뒤는 빈칸)
// — 지우기가 길이 0으로 자르는 일이 되어, 지우기를 반복하는 입력에도 비용이 칸 수에 비례하지 않는다.
type screen struct {
	lines    [][]cell
	top, bot int // 스크롤 영역(둘 다 포함)
	saved    cursor
}

type term struct {
	cols, rows int
	main, alt  screen
	scr        *screen
	cur        cursor
	noWrap     bool
	insert     bool
	newline    bool // LNM: LF가 CR도 함
	last       rune // REP용 마지막 글자
	tabs       []bool
	marks      []string
	history    []string // 일반 화면 위로 올라간 줄
	histMax    int
}

func newTerm(cols, rows, histMax int) *term {
	t := &term{cols: cols, rows: rows, histMax: histMax, marks: make([]string, 1), tabs: make([]bool, cols)}
	t.main.lines = make([][]cell, rows)
	t.alt.lines = make([][]cell, rows)
	t.scr = &t.main
	t.reset()
	return t
}

// reset은 RIS(ESC c)다. 줄 버퍼는 다시 쓴다.
func (t *term) reset() {
	for _, s := range []*screen{&t.main, &t.alt} {
		clearLines(s.lines)
		s.top, s.bot, s.saved = 0, t.rows-1, cursor{}
	}
	t.cur = cursor{}
	t.noWrap, t.insert, t.newline = false, false, false
	for i := range t.tabs {
		t.tabs[i] = i%8 == 0
	}
}

func clearLines(lines [][]cell) {
	for i := range lines {
		lines[i] = lines[i][:0]
	}
}

// ---- 글자 쓰기 ----

func (t *term) put(r rune) {
	if t.cur.g[t.cur.gl] && r >= 0x60 && r <= 0x7e {
		r = decGraphics[r-0x60]
	}
	t.putRaw(r)
}

// putRaw는 문자 집합 변환을 마친 글자를 쓴다(REP가 두 번 변환하지 않게 나눔).
func (t *term) putRaw(r rune) {
	w := runeWidth(r)
	if w == 0 {
		t.combine(r)
		return
	}
	t.last = r
	if w > t.cols {
		w = 1
	}
	c := &t.cur
	if c.pend || c.x+w > t.cols {
		if t.noWrap {
			c.x = t.cols - w
		} else {
			c.x = 0
			t.index()
		}
		c.pend = false
	}
	if t.insert {
		t.insertCells(w)
	}
	row := t.pad(c.x + w)
	split(row, c.x)
	split(row, c.x+w)
	row[c.x] = cell{r: r}
	if w == 2 {
		row[c.x+1] = cell{r: contRune}
	}
	c.x += w
	if c.x >= t.cols {
		c.x, c.pend = t.cols-1, true
	}
}

// combine은 결합 문자를 방금 쓴 글자에 붙인다. 붙일 글자가 없으면 버린다.
func (t *term) combine(r rune) {
	x, row := t.cur.x, t.scr.lines[t.cur.y]
	if !t.cur.pend {
		x--
	}
	if x > 0 && x < len(row) && row[x].r == contRune {
		x--
	}
	if x < 0 || x >= len(row) || row[x].r == 0 {
		return
	}
	old := t.marks[row[x].mark]
	if len([]rune(old)) >= maxMarks {
		return
	}
	t.marks = append(t.marks, old+string(r))
	row[x].mark = uint32(len(t.marks) - 1)
}

// pad는 커서 줄을 n칸 이상으로 늘려 반환한다.
func (t *term) pad(n int) []cell {
	row := t.scr.lines[t.cur.y]
	if len(row) < n {
		old := len(row)
		row = slices.Grow(row, n-old)[:n]
		clear(row[old:])
		t.scr.lines[t.cur.y] = row
	}
	return row
}

// split은 x 경계에 걸친 두 칸 글자를 빈칸으로 만든다. 칸을 덮거나 옮기기 전에 양쪽 경계에서 불러야 반쪽 글자가 남지 않는다.
func split(row []cell, x int) {
	if x > 0 && x < len(row) && row[x].r == contRune {
		row[x-1], row[x] = cell{}, cell{}
	}
}

// ---- 줄 안에서 지우기·밀기 ----

// eraseCells는 y줄의 [from, to)를 빈칸으로 만든다.
func (t *term) eraseCells(y, from, to int) {
	row := t.scr.lines[y]
	if from >= len(row) || from >= to {
		return
	}
	split(row, from)
	if to >= len(row) {
		t.scr.lines[y] = row[:from]
		return
	}
	split(row, to)
	clear(row[from:to])
}

func (t *term) insertCells(n int) {
	x, row := t.cur.x, t.scr.lines[t.cur.y]
	if x >= len(row) {
		return
	}
	n = min(n, t.cols-x)
	split(row, x)
	size := min(len(row)+n, t.cols)
	split(row, size-n) // 오른쪽 끝에서 밀려 나갈 경계
	row = t.pad(size)
	copy(row[x+n:], row[x:size-n])
	clear(row[x : x+n])
}

func (t *term) deleteCells(n int) {
	x, row := t.cur.x, t.scr.lines[t.cur.y]
	if x >= len(row) {
		return
	}
	n = min(n, len(row)-x)
	split(row, x)
	split(row, x+n)
	t.scr.lines[t.cur.y] = slices.Delete(row, x, x+n)
}

// ---- 스크롤 ----

// scrollUp은 영역을 위로 민다. 일반 화면 맨 위에서 밀려난 줄은 history에 남긴다.
func (t *term) scrollUp(top, bot, n int) {
	if top == 0 && t.scr == &t.main && t.histMax > 0 {
		for _, row := range t.scr.lines[:min(n, bot+1)] {
			t.history = append(t.history, t.text(row))
		}
		if len(t.history) >= 2*t.histMax {
			t.history = slices.Delete(t.history, 0, len(t.history)-t.histMax)
		}
	}
	t.deleteLines(top, bot, n)
}

// deleteLines는 [top, bot]의 앞 n줄을 없애고 아래를 당긴다(DL은 history에 남기지 않는다).
func (t *term) deleteLines(top, bot, n int) {
	n = min(n, bot-top+1)
	part := t.scr.lines[top : bot+1]
	clearLines(part[:n])
	rotate(part, n)
}

func (t *term) scrollDown(top, bot, n int) {
	n = min(n, bot-top+1)
	part := t.scr.lines[top : bot+1]
	clearLines(part[len(part)-n:])
	rotate(part, len(part)-n)
}

// rotate는 앞 n줄을 뒤로 보낸다(줄 버퍼를 새로 만들지 않고 돌려 씀).
func rotate(lines [][]cell, n int) {
	if n == 1 { // 줄바꿈마다 오는 경로
		first := lines[0]
		copy(lines, lines[1:])
		lines[len(lines)-1] = first
		return
	}
	slices.Reverse(lines[:n])
	slices.Reverse(lines[n:])
	slices.Reverse(lines)
}

// index는 한 줄 아래로(IND·LF), 영역 끝이면 스크롤.
func (t *term) index() {
	t.cur.pend = false
	if t.cur.y == t.scr.bot {
		t.scrollUp(t.scr.top, t.scr.bot, 1)
	} else if t.cur.y < t.rows-1 {
		t.cur.y++
	}
}

func (t *term) reverseIndex() {
	t.cur.pend = false
	if t.cur.y == t.scr.top {
		t.scrollDown(t.scr.top, t.scr.bot, 1)
	} else if t.cur.y > 0 {
		t.cur.y--
	}
}

// ---- 커서 ----

func (t *term) moveX(x int) {
	t.cur.x, t.cur.pend = min(max(x, 0), t.cols-1), false
}

// moveY는 절대 줄 이동이다. origin 모드면 스크롤 영역 기준.
func (t *term) moveY(y int) {
	lo, hi := 0, t.rows-1
	if t.cur.origin {
		lo, hi = t.scr.top, t.scr.bot
	}
	t.cur.y, t.cur.pend = min(max(y+lo, lo), hi), false
}

// up·down은 상대 이동이다. 스크롤 영역 안에서 시작하면 영역 끝에서 멈춘다.
func (t *term) up(n int) {
	lo := 0
	if t.cur.y >= t.scr.top {
		lo = t.scr.top
	}
	t.cur.y, t.cur.pend = max(t.cur.y-n, lo), false
}

func (t *term) down(n int) {
	hi := t.rows - 1
	if t.cur.y <= t.scr.bot {
		hi = t.scr.bot
	}
	t.cur.y, t.cur.pend = min(t.cur.y+n, hi), false
}

func (t *term) tab(n int) {
	if t.cur.pend {
		return
	}
	for ; n > 0 && t.cur.x < t.cols-1; n-- {
		for t.cur.x++; t.cur.x < t.cols-1 && !t.tabs[t.cur.x]; t.cur.x++ {
		}
	}
}

func (t *term) backTab(n int) {
	t.cur.pend = false
	for ; n > 0 && t.cur.x > 0; n-- {
		for t.cur.x--; t.cur.x > 0 && !t.tabs[t.cur.x]; t.cur.x-- {
		}
	}
}

func (t *term) save()    { t.scr.saved = t.cur }
func (t *term) restore() { t.cur = t.scr.saved }

// ---- alt screen ----

func (t *term) setAlt(on bool, mode int) {
	if on == (t.scr == &t.alt) {
		return
	}
	if on {
		if mode == 1049 {
			t.save() // 일반 화면 쪽에 저장
			clearLines(t.alt.lines)
		}
		t.scr = &t.alt
		return
	}
	if mode == 1047 {
		clearLines(t.alt.lines)
	}
	t.scr = &t.main
	if mode == 1049 {
		t.restore()
	}
}

// ---- 결과 ----

func (t *term) text(row []cell) string {
	var b strings.Builder
	b.Grow(len(row))
	for _, c := range row {
		switch c.r {
		case contRune:
		case 0:
			b.WriteByte(' ')
		default:
			b.WriteRune(c.r)
			b.WriteString(t.marks[c.mark])
		}
	}
	return strings.TrimRight(b.String(), " ")
}

func (t *term) result(maxLines int) Result {
	alt := t.scr == &t.alt
	lines := make([]string, 0, t.rows)
	if !alt {
		lines = append(lines, t.history...)
	}
	row := len(lines) + t.cur.y
	for _, l := range t.scr.lines {
		lines = append(lines, t.text(l))
	}
	for len(lines) > 0 && lines[len(lines)-1] == "" {
		lines = lines[:len(lines)-1]
	}
	if !alt && maxLines > 0 && len(lines) > maxLines {
		cut := len(lines) - maxLines
		lines, row = lines[cut:], row-cut
	}
	return Result{Lines: lines, CursorRow: row, CursorCol: t.cur.x, Alt: alt}
}

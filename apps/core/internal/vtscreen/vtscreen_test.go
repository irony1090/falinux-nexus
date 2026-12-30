package vtscreen

import (
	"bytes"
	"fmt"
	"slices"
	"strings"
	"testing"
	"unicode/utf8"
)

func TestRender(t *testing.T) {
	const e = "\x1b"
	cases := []struct {
		name string
		in   string
		want string // 줄은 |로 구분
		row  int
		col  int
	}{
		// 화면은 10x4
		{"empty", "", "", 0, 0},
		{"crlf", "ab\r\ncd", "ab|cd", 1, 2},
		{"lf only", "ab\ncd", "ab|  cd", 1, 4},
		{"cr overwrite", "50%\r100%", "100%", 0, 4},
		{"bs", "abc\b\bX", "aXc", 0, 2},
		{"tab", "a\tb", "a       b", 0, 9},
		{"tab at end", "a\t\t\tb", "a        b", 0, 9},
		{"trailing spaces", "ab   \r\n   ", "ab", 1, 3},
		{"cursor below trimmed", "a\r\n\r\n", "a", 2, 0},

		{"wrap", "0123456789ab", "0123456789|ab", 1, 2},
		{"pending wrap", "0123456789", "0123456789", 0, 9},
		{"pending then crlf", "0123456789\r\nab", "0123456789|ab", 1, 2},
		{"pending then cr", "0123456789\rX", "X123456789", 0, 1},
		{"pending then EL", "0123456789" + e + "[K", "0123456789", 0, 9},
		{"pending survives SGR", "0123456789" + e + "[0mX", "0123456789|X", 1, 1},
		{"no autowrap", e + "[?7l0123456789ab", "012345678b", 0, 9},
		{"scroll off", "1\r\n2\r\n3\r\n4\r\n5", "2|3|4|5", 3, 1},

		{"hangul", "한글ab", "한글ab", 0, 6},
		{"hangul wrap at odd edge", "123456789한", "123456789|한", 1, 2},
		{"hangul exact edge", "한글한글한글", "한글한글한|글", 1, 2},
		{"overwrite left half", "한글\rX", "X 글", 0, 1},
		{"overwrite right half", "한글\x1b[2GX", " X글", 0, 2},
		{"wide over wide middle", "한글\x1b[2G가", " 가", 0, 3},
		{"erase half", "한글\x1b[3G\x1b[1K", "", 0, 2},
		{"emoji", "😀a", "😀a", 0, 3},
		{"zwj emoji keeps runes", "👨\u200d👩", "👨\u200d👩", 0, 4},
		{"combining", "e\u0301x", "e\u0301x", 0, 2},
		{"combining on wide", "가\u0301x", "가\u0301x", 0, 3},
		{"combining at pending", "012345678e\u0301", "012345678e\u0301", 0, 9},
		{"combining first", "\u0301a", "a", 0, 1},
		{"nfd hangul", "\u1112\u1161\u11abx", "\u1112\u1161\u11abx", 0, 3},
		{"invalid utf8", "a\xffb", "a\ufffdb", 0, 3},
		{"cut tail rune", "a\xed\x95", "a", 0, 1},
		{"cut head rune", "\x95\x9ca", "a", 0, 1},

		{"cup", e + "[2;3Hx", "|  x", 1, 3},
		{"cup default", "abc" + e + "[HX", "Xbc", 0, 1},
		{"cup clamp", e + "[999;999Hx", "|||         x", 3, 9},
		{"huge param", e + "[99999999999999999999Cx", "         x", 0, 9},
		{"cuu cud cuf cub", e + "[2B" + e + "[3Ca" + e + "[A" + e + "[2Db", "|  b|   a", 1, 3},
		{"cnl cpl", "ab" + e + "[2Ec" + e + "[Fd", "ab|d|c", 1, 1},
		{"cha vpa", "abcd" + e + "[2GX" + e + "[3dY", "aXcd||  Y", 2, 3},
		{"save restore", "ab" + e + "7" + e + "[3;3Hc" + e + "8d", "abd||  c", 0, 3},
		{"csi s u", "ab" + e + "[s\r\nc" + e + "[ud", "abd|c", 0, 3},

		{"ed 0", "ab\r\ncd\r\nef" + e + "[2;2H" + e + "[J", "ab|c", 1, 1},
		{"ed 1", "ab\r\ncd\r\nef" + e + "[2;1H" + e + "[1J", "| d|ef", 1, 0},
		{"ed 2", "ab\r\ncd" + e + "[2J", "", 1, 2},
		{"el 0", "abcd" + e + "[2G" + e + "[K", "a", 0, 1},
		{"el 1", "abcd" + e + "[2G" + e + "[1K", "  cd", 0, 1},
		{"el 2", "abcd" + e + "[2K", "", 0, 4},
		{"ech", "abcdef" + e + "[2G" + e + "[3X", "a   ef", 0, 1},
		{"ich", "abcdefghij" + e + "[2G" + e + "[2@", "a  bcdefgh", 0, 1},
		{"ich pushes half", "1234567한" + e + "[1G" + e + "[2@", "  1234567", 0, 0},
		{"dch", "abcdef" + e + "[2G" + e + "[2P", "adef", 0, 1},
		{"dch half", "한글ab" + e + "[2G" + e + "[1P", " 글ab", 0, 1},
		{"insert mode", "abc\r" + e + "[4hXY" + e + "[4lZ", "XYZbc", 0, 3},
		{"il", "1\r\n2\r\n3\r\n4" + e + "[2;2H" + e + "[L", "1||2|3", 1, 0},
		{"dl", "1\r\n2\r\n3\r\n4" + e + "[2H" + e + "[2M", "1|4", 1, 0},
		{"su", "1\r\n2\r\n3\r\n4" + e + "[2S", "3|4", 3, 1},
		{"sd", "1\r\n2\r\n3\r\n4" + e + "[1T", "|1|2|3", 3, 1},

		{"decstbm lf", "1\r\n2\r\n3\r\n4" + e + "[2;3r" + e + "[3;1H\nX", "1|3|X|4", 2, 1},
		{"decstbm ri", "1\r\n2\r\n3\r\n4" + e + "[2;3r" + e + "[2;1H" + e + "MX", "1|X|2|4", 1, 1},
		{"below region no scroll", "1\r\n2\r\n3\r\n4" + e + "[1;2r" + e + "[4;1H\nX", "1|2|3|X", 3, 1},
		{"il outside region", "1\r\n2\r\n3" + e + "[1;2r" + e + "[3;1H" + e + "[L", "1|2|3", 2, 0},
		{"origin mode", e + "[2;3r" + e + "[?6h" + e + "[9;1Hx", "||x", 2, 1},
		{"ind nel", "ab" + e + "Dc" + e + "Ed", "ab|  c|d", 2, 1},

		{"rep", "a" + e + "[3bx", "aaaax", 0, 5},
		{"rep line drawing", e + "(0q" + e + "[2b" + e + "(Bq", "───q", 0, 4},
		{"dec graphics", e + "(0lqkx" + e + "(Bx", "┌─┐│x", 0, 5},
		{"so si", e + ")0\x0eq\x0fq", "─q", 0, 2},

		{"sgr", e + "[1;38;5;12mA" + e + "[38:2::1:2:3mB" + e + "[m", "AB", 0, 2},
		{"osc bel", e + "]0;title한\x07A", "A", 0, 1},
		{"osc st", e + "]8;;http://x" + e + "\\L" + e + "]8;;" + e + "\\", "L", 0, 1},
		{"dcs", e + "Pq#0\x07zz" + e + "\\A", "A", 0, 1},
		{"apc pm sos", e + "_a" + e + "\\" + e + "^b" + e + "\\" + e + "Xc" + e + "\\A", "A", 0, 1},
		{"osc broken by csi", e + "]0;t" + e + "[2CA", "  A", 0, 3},
		{"can aborts", e + "[12\x18A", "A", 0, 1},
		{"c0 inside csi", "a" + e + "[2\nCb", "a|   b", 1, 4},
		{"unknown csi", e + "[>4;2m" + e + "[?2026h" + e + "[>1u" + e + "[5 qA", "A", 0, 1},
		{"ris", "abc" + e + "[2;3r" + e + "cX", "X", 0, 1},
		{"unterminated", "A" + e + "[1;", "A", 0, 1},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := Render([]byte(tc.in), 10, 4, false, 0)
			if got := strings.Join(r.Lines, "|"); got != tc.want || r.CursorRow != tc.row || r.CursorCol != tc.col {
				t.Fatalf("got %q (%d,%d), want %q (%d,%d)", got, r.CursorRow, r.CursorCol, tc.want, tc.row, tc.col)
			}
		})
	}
}

func TestAlt(t *testing.T) {
	big := strings.Repeat("\x1b[m", ringCap/3+1) // 버퍼가 찬(앞이 잘린) 상황
	cases := []struct {
		name string
		in   string
		alt  bool
		want string
		out  bool
	}{
		{"enter", "sh$ vi\x1b[?1049h\x1b[HVI", true, "VI", true},
		{"leave restores", "sh$ vi\x1b[?1049h\x1b[3;3HVI\x1b[?1049l\r\nsh$", false, "sh$ vi|sh$", false},
		{"47", "a\x1b[?47hB\x1b[?47lc", false, "a c", false},
		{"1047", "a\x1b[?1047hB\x1b[?1047lc", false, "a c", false},
		{"combined params", "a\x1b[?1049;25hB", true, " B", true},
		{"entry cut off", "\x1b[Htop", true, "top", true},
		{"entry cut mid sequence", "?1049h\x1b[Htop", true, "top", true},
		{"stray leave keeps text", "abc\x1b[?1049ld", false, "abcd", false},
		{"cut, leave first", big + "\x1b[2;1HVI~\x1b[?1049l$ ls", false, "$ ls", false},
		{"cut, never alt", "8;5;12mtail\r\nok" + big, false, "|ok", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := Render([]byte(tc.in), 10, 4, tc.alt, 100)
			if got := strings.Join(r.Lines, "|"); got != tc.want || r.Alt != tc.out {
				t.Fatalf("got %q alt=%v, want %q alt=%v", got, r.Alt, tc.want, tc.out)
			}
		})
	}
}

func TestMaxLines(t *testing.T) {
	const five = "1\r\n2\r\n3\r\n4\r\n5"
	cases := []struct {
		name string
		in   string
		max  int
		want string
		row  int
	}{
		{"screen only", five, 0, "4|5", 1},
		{"negative", five, -3, "4|5", 1},
		{"some history", five, 3, "3|4|5", 2},
		{"all history", five, 100, "1|2|3|4|5", 4},
		{"less than screen", five, 1, "5", 0},
		{"cursor above cut", five + "\x1b[H", 1, "5", -1},
		{"clear with 3J", five + "\x1b[H\x1b[2J\x1b[3Jx", 100, "x", 0},
		{"alt ignores history", five + "\x1b[?1049h\x1b[Hv", 100, "v", 0},
		{"DL keeps history clean", "1\r\n2\x1b[H\x1b[M", 100, "2", 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := Render([]byte(tc.in), 10, 2, false, tc.max)
			if got := strings.Join(r.Lines, "|"); got != tc.want || r.CursorRow != tc.row {
				t.Fatalf("got %q row=%d, want %q row=%d", got, r.CursorRow, tc.want, tc.row)
			}
		})
	}
	// 줄이 많아 history를 줄여 가는 경우
	var b strings.Builder
	for i := range 5000 {
		fmt.Fprintf(&b, "%d\r\n", i)
	}
	r := Render([]byte(b.String()), 80, 24, false, 100)
	if len(r.Lines) != 100 || r.Lines[0] != "4900" || r.Lines[99] != "4999" {
		t.Fatalf("len=%d %q", len(r.Lines), r.Lines)
	}
}

func TestSize(t *testing.T) {
	for _, s := range [][2]int{{0, 0}, {-1, 5}, {1, 1}, {1 << 30, 1 << 30}} {
		r := Render([]byte("한a\x1b[999;999Hb\x1b[999@\x1b[999P\x1b[999L"), s[0], s[1], false, 1<<30)
		if r.Lines == nil || r.CursorCol >= maxCols || len(r.Lines) > maxHistory {
			t.Fatalf("size %v: %+v", s, r)
		}
	}
	if r := Render([]byte("\x1b[999;999Hx"), 0, 0, false, 0); r.CursorRow != 23 || r.CursorCol != 79 {
		t.Fatalf("default size: %d,%d", r.CursorRow, r.CursorCol)
	}
}

func FuzzRender(f *testing.F) {
	for _, s := range []string{
		"한글\x1b[2GX\x1b[3@\x1b[2P\x1b[4h가\x1b[4l", "\x1b[2;3r\x1b[?6h\x1b[5S\x1b[5T\x1bM\x1bD\x1b[L\x1b[M",
		"\x1b[?1049h\x1b[?1047l\x1b7\x1b8", "e\u0301\x1b[99999b", "\x1b(0qqq\x1b]0;x\x07\x1bPq\x1b\\", "\x1b[?7l0123456789한한",
	} {
		f.Add([]byte(s), 10, 4, false, 5)
		f.Add([]byte(s), 3, 2, true, 0)
	}
	f.Fuzz(func(t *testing.T, data []byte, cols, rows int, alt bool, maxLines int) {
		r := Render(data, cols, rows, alt, maxLines)
		w, h := cols, rows
		if w <= 0 || h <= 0 {
			w, h = 80, 24
		}
		w, h = min(w, maxCols), min(h, maxRows)
		if r.CursorCol < 0 || r.CursorCol >= w {
			t.Fatalf("CursorCol = %d", r.CursorCol)
		}
		limit := h
		if !r.Alt && maxLines > 0 {
			limit = min(maxLines, maxHistory)
		}
		if len(r.Lines) > limit {
			t.Fatalf("%d lines > %d", len(r.Lines), limit)
		}
		if n := len(r.Lines); n > 0 && r.Lines[n-1] == "" {
			t.Fatal("trailing blank line")
		}
		for _, l := range r.Lines {
			sum := 0
			for _, c := range l {
				sum += runeWidth(c)
			}
			if w > 1 && sum > w || strings.HasSuffix(l, " ") || !utf8.ValidString(l) || strings.ContainsAny(l, "\x1b\r\n\t") {
				t.Fatalf("bad line %q (width %d of %d)", l, sum, w)
			}
		}
	})
}

func fill(unit string) []byte {
	return bytes.Repeat([]byte(unit), ringCap/len(unit)+1)[:ringCap]
}

func BenchmarkRender(b *testing.B) {
	cases := []struct {
		name       string
		data       []byte
		cols, rows int
		max        int
	}{
		{"log", fill("\x1b[32mINFO\x1b[0m 2026-12-30 12:00:00 request done path=/api/x 12ms\r\n"), 80, 24, 200},
		{"hangul", fill("한글 출력 줄입니다. 가나다라마바사 1234\r\n"), 80, 24, 200},
		{"tui", fill("\x1b[5;10H\x1b[1;31m 12.3 \x1b[K\x1b[20;1H\x1b[7mfoo bar\x1b[m\x1b[3L\x1b[2M"), 200, 50, 0},
		// 아래는 일부러 비싸게 만든 입력, 크기 상한에서
		{"worst newline", fill("\n"), maxCols, maxRows, maxHistory},
		{"worst rep lines", fill("─\x1b[999b\n"), maxCols, maxRows, maxHistory},
		{"worst scroll", fill("\x1b[500S"), maxCols, maxRows, maxHistory},
		{"worst insert", append(fill("─\x1b[999b\r")[:ringCap/2], fill("\x1b[@")[:ringCap/2]...), maxCols, maxRows, 0},
		{"worst clear", fill("\x1b[J"), maxCols, maxRows, 0},
		{"worst reset", fill("\x1bc"), maxCols, maxRows, 0},
	}
	for _, c := range cases {
		b.Run(c.name, func(b *testing.B) {
			b.SetBytes(int64(len(c.data)))
			b.ReportAllocs()
			for b.Loop() {
				Render(c.data, c.cols, c.rows, false, c.max)
			}
		})
	}
}

func TestDecGraphicsTable(t *testing.T) {
	if len(decGraphics) != 0x7e-0x60+1 || slices.Contains(decGraphics[:], 0) {
		t.Fatal("0x60~0x7e와 개수가 다름")
	}
}

func TestAround(t *testing.T) {
	for _, c := range []struct{ in, before, row string }{
		{"$ 가나x\x1b[D", "$ 가나", "$ 가나x"},
		{"abc", "abc", "abc"},
		{"abc\r\n", "abc", "abc"},
		{"ab   ", "ab", "ab"},
		{"\x1b[5;9H", "", ""},
	} {
		if b, r := Render([]byte(c.in), 20, 6, false, 0).Around(); b != c.before || r != c.row {
			t.Errorf("%q: %q %q", c.in, b, r)
		}
	}
}

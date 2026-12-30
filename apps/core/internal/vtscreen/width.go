package vtscreen

import (
	"unicode"

	"golang.org/x/text/width"
)

// runeWidth는 글자가 차지하는 칸 수(0 = 앞 글자에 붙는 결합 문자, 1, 2)를 반환한다.
func runeWidth(r rune) int {
	switch {
	case r < 0x300:
		return 1
	case r >= 0xac00 && r <= 0xd7a3: // 한글 음절
		return 2
	case r >= 0x1160 && r <= 0x11ff, r >= 0xd7b0 && r <= 0xd7ff: // 한글 중성·종성 자모(NFD)
		return 0
	case r >= 0x2190 && r <= 0x2bff: // 화살표·선·도형: 결합 문자가 없어 아래의 느린 조회를 건너뜀
	case unicode.In(r, unicode.Mn, unicode.Me, unicode.Cf): // 결합 기호, ZWJ, variation selector
		return 0
	}
	switch width.LookupRune(r).Kind() {
	case width.EastAsianWide, width.EastAsianFullwidth:
		return 2
	}
	return 1
}

// decGraphics는 DEC 선 그리기 문자 집합의 0x60~0x7e다.
var decGraphics = [...]rune{
	'◆', '▒', '␉', '␌', '␍', '␊', '°', '±', '␤', '␋', '┘', '┐', '┌', '└', '┼', '⎺',
	'⎻', '─', '⎼', '⎽', '├', '┤', '┴', '┬', '│', '≤', '≥', 'π', '≠', '£', '·',
}

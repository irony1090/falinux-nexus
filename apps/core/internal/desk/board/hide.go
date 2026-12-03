package board

import "slices"

// 각자 닫음(서버-4(프로세스 카드 자리)) — process를 담는 카드는 닫기가 "내 화면에서만 치움"이다. REF-react-rework-s2.md
// audience = 그 카드를 볼 수 있는 사람, hidden = 치운 사람

// AllHidden: 볼 수 있는 사람이 모두 치웠는지 = 카드 행을 지울 때. 볼 사람이 없으면 true
func AllHidden(audience, hidden []int64) bool {
	for _, u := range audience {
		if !slices.Contains(hidden, u) {
			return false
		}
	}
	return true
}

// Watchers: me를 뺀 사람 중 아직 안 치운 수 — 주인 자리 표시 "N명이 아직 봄"
func Watchers(audience, hidden []int64, me int64) int {
	n := 0
	for _, u := range audience {
		if u != me && !slices.Contains(hidden, u) {
			n++
		}
	}
	return n
}

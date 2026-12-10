package board

import "encoding/json"

// 카드 안 이동 기록 — 카드에 하나, 서버가 관리(약속-Q3(이동 기록도 함께)). 항목 = 폴더는 노드 id 글자("" = 루트 목록), 장비는 경로

// HistMax: 뒤로·앞으로 합친 수
const HistMax = 20

// History: cards.state에 저장하는 모양. Back·Fwd 모두 맨 끝이 지금 자리에서 가장 가까운 곳
type History struct {
	Back []string `json:"back"`
	Fwd  []string `json:"fwd"`
}

// MarshalJSON: 빈 기록도 키를 빼지 않고 []로 낸다(약속 "카드 JSON" — 프론트가 키가 있다고 믿고 읽음)
func (h History) MarshalJSON() ([]byte, error) {
	type plain History // 메서드 없는 같은 모양(재귀 방지)
	p := plain(h)
	if p.Back == nil {
		p.Back = []string{}
	}
	if p.Fwd == nil {
		p.Fwd = []string{}
	}
	return json.Marshal(p)
}

// Push: cur에서 새 곳으로 이동 — cur을 뒤로 기록에 쌓고 앞으로 기록은 비운다
func (h History) Push(cur string) History {
	back := append(append([]string{}, h.Back...), cur)
	if len(back) > HistMax {
		back = back[len(back)-HistMax:]
	}
	return History{Back: back}
}

// StepBack: 뒤로 한 번. 갈 곳과 새 기록, 갈 곳이 없으면 false
func (h History) StepBack(cur string) (History, string, bool) {
	if len(h.Back) == 0 {
		return h, "", false
	}
	n := len(h.Back) - 1
	next := History{Back: append([]string{}, h.Back[:n]...), Fwd: append(append([]string{}, h.Fwd...), cur)}
	return next.trim(), h.Back[n], true
}

// StepFwd: 앞으로 한 번
func (h History) StepFwd(cur string) (History, string, bool) {
	if len(h.Fwd) == 0 {
		return h, "", false
	}
	n := len(h.Fwd) - 1
	next := History{Back: append(append([]string{}, h.Back...), cur), Fwd: append([]string{}, h.Fwd[:n]...)}
	return next.trim(), h.Fwd[n], true
}

// trim: 합이 HistMax를 넘으면 가장 오래된 뒤로 기록부터 버린다
func (h History) trim() History {
	if over := len(h.Back) + len(h.Fwd) - HistMax; over > 0 {
		h.Back = h.Back[min(over, len(h.Back)):]
	}
	return h
}

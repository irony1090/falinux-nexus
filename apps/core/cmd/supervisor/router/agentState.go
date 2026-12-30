package router

import (
	"log"
	"sync"
	"time"
)

// 에이전트가 터미널을 만진 기록과 질문 상태 — 메모리만(재시작하면 비워짐). REF-agent-mcp.md "약속"

const (
	agentLogKeep   = 20
	agentLogText   = agentReportMax + 10 // 글자 수(보고 전문 + 앞에 붙는 "질문: ")
	agentReadEvery = time.Second
)

type agentLogItem struct {
	At         int64  `json:"at"`
	Kind       string `json:"kind"` // open·read·write·place·report
	FromUID    string `json:"fromUid"`
	FromCardID *int64 `json:"fromCardId"`
	FromTitle  string `json:"fromTitle"`
	Text       string `json:"text"`
}

type agentTerm struct {
	log      []agentLogItem // 오래된 것부터
	ask      bool
	report   *agentReportItem // 마지막 보고(agentReport.go)
	lastRead time.Time        // 마지막 읽기 신호
	redrawAt int64            // 마지막으로 다시 그리게 한 때의 출력 위치
	did      [2]bool          // DB에 이미 적음(once)
}

const (
	onceTaint = iota
	onceJoin
)

// once: 터미널마다 한 번만 적으면 되는 것. write가 적었으면(true) 다음부터 안 부른다. 적혀 있으면 true
func (a *agentStates) once(uid string, what int, write func() (bool, error)) bool {
	a.mu.Lock()
	done := a.m[uid] != nil && a.m[uid].did[what]
	a.mu.Unlock()
	if done {
		return true
	}
	ok, err := write()
	if err != nil {
		log.Printf("[agent] 터미널 상태 저장 실패 uid=%s: %v", uid, err)
		return false
	}
	if ok {
		a.mu.Lock()
		a.term(uid).did[what] = true
		a.mu.Unlock()
	}
	return ok
}

type agentStates struct {
	mu sync.Mutex
	m  map[string]*agentTerm // uid
}

// 카드 응답(cardViews)이 router 없이 불려서 패키지 값 하나로 둔다
var agents = newAgentStates()

func newAgentStates() *agentStates { return &agentStates{m: map[string]*agentTerm{}} }

func (a *agentStates) term(uid string) *agentTerm {
	t := a.m[uid]
	if t == nil {
		t = &agentTerm{}
		a.m[uid] = t
	}
	return t
}

func (a *agentStates) drop(uid string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	delete(a.m, uid)
}

func (a *agentStates) asking(uid string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	t := a.m[uid]
	return t != nil && t.ask
}

// readSignal: 읽기 신호를 지금 보낼지(1초에 한 번까지)
func (a *agentStates) readSignal(uid string, now time.Time) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	t := a.term(uid)
	if now.Sub(t.lastRead) < agentReadEvery {
		return false
	}
	t.lastRead = now
	return true
}

// needRedraw: 앞이 밀려났고, 지난번 다시 그린 출력도 버퍼에서 밀려났을 때만(읽을 때마다 사용자의 화면이 흔들리지 않게)
func (a *agentStates) needRedraw(uid string, off int64, size int) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	t, start := a.term(uid), off-int64(size)
	if start <= 0 || (t.redrawAt > 0 && t.redrawAt >= start) {
		return false
	}
	t.redrawAt = off
	return true
}

// note: 이어진 읽기는 한 줄로 합친다(기다리기가 기록을 읽기로 채우지 않게)
func (a *agentStates) note(uid string, it agentLogItem) {
	if rs := []rune(it.Text); len(rs) > agentLogText {
		it.Text = string(rs[:agentLogText]) + "…"
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	t := a.term(uid)
	if n := len(t.log); n > 0 && it.Kind == agentRead && t.log[n-1].Kind == agentRead && t.log[n-1].FromUID == it.FromUID {
		t.log[n-1] = it
		return
	}
	t.log = append(t.log, it)
	if len(t.log) > agentLogKeep {
		t.log = append(t.log[:0], t.log[len(t.log)-agentLogKeep:]...)
	}
}

// items: 새것부터
func (a *agentStates) items(uid string) []agentLogItem {
	a.mu.Lock()
	defer a.mu.Unlock()
	out := []agentLogItem{}
	if t := a.m[uid]; t != nil {
		for i := len(t.log) - 1; i >= 0; i-- {
			out = append(out, t.log[i])
		}
	}
	return out
}

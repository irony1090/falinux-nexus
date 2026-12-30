package router

import (
	"sort"
	"sync"
	"time"

	"nexus/internal/transport"
	"nexus/internal/util"
)

// 탭 등록부: 브라우저 소켓 연결 하나 = 탭 하나. 탭 id는 서버가 발급한다 — REF-process-sync.md "탭 id 수명"

// 두 시간은 sizeHandoffGrace <= tabGrace 를 지켜야 한다 — K3(여유 시간).
// 반대면 탭 id는 폐기됐는데 크기 우선권은 그 탭에 묶여, 넘김 대기가 끝날 때까지 아무 탭도 resize 못 한다.
// 넘김 타이머(sizeOwnerOnDisconnect)와 탭 id 보관 타이머(detach)는 별개로 돈다.
const (
	tabGrace         = 60 * time.Second // 끊긴 탭 id를 보관하는 시간(새로고침·재연결 때 같은 id 재사용, presence "보관 중", REST belongsTo)
	sizeHandoffGrace = 15 * time.Second // 끊긴 소유 탭의 크기 우선권을 다음 후보로 넘기기 전 대기
)

type browserTab struct {
	sid         string
	login       string // 로그인 세션 id(쿠키 _nonce) — 세션을 끊을 때·접속 중 표시(loginSessions.go)
	userID      int64
	tabID       string
	connectedAt time.Time // 처음 연결된 시각(같은 id로 다시 붙어도 유지) — 크기 우선권 다음 후보 순서
	viewing     string    // 보는 탁자 hash(TAB:VIEW로 받음), "" = 아직 안 보냄 — 카드 신호 구독·크기 주인 후보·보는 중 표시
	camera      tabCamera // 비추는 영역(TAB:CAMERA로 받음) — agentPlace.go
	userAgent   string    // 소켓 연결 때 User-Agent 원문 — SH7(브라우저 이름). 다시 붙으면 새 값
	nickname    string    // 소켓 연결 때 세션의 닉네임
}

type releasedTab struct {
	tab   browserTab
	timer *time.Timer
}

type tabRegistry struct {
	mu       sync.Mutex
	conns    map[*transport.Conn]*browserTab
	byTab    map[string]*transport.Conn
	released map[string]*releasedTab // 끊긴 뒤 tabGrace 안의 탭 id
	lastSeen map[int64]time.Time     // 계정의 마지막 연결 해제 시각(그 계정의 연결된 탭이 0이 된 때) — O4. 서버 재시작하면 비어 있음
}

func newTabRegistry() *tabRegistry {
	return &tabRegistry{
		conns:    map[*transport.Conn]*browserTab{},
		byTab:    map[string]*transport.Conn{},
		released: map[string]*releasedTab{},
		lastSeen: map[int64]time.Time{},
	}
}

// attach는 conn을 탭으로 등록한다. want가 같은 sid의 끊긴 탭 id면 재사용, 아니면 새로 발급한다
// (탭 복제·세션 복원으로 sessionStorage가 복사돼 같은 id가 동시에 오는 경우 = 지금 쓰는 소켓이 있으니 새로 발급).
func (t *tabRegistry) attach(conn *transport.Conn, sid, login string, userID int64, want, userAgent, nickname string) (browserTab, error) {
	t.mu.Lock()
	defer t.mu.Unlock()

	if rel, ok := t.released[want]; ok && rel.tab.sid == sid {
		rel.timer.Stop()
		delete(t.released, want)
		tab := rel.tab
		tab.userAgent = userAgent
		tab.nickname = nickname
		t.conns[conn] = &tab
		t.byTab[want] = conn
		return tab, nil
	}

	id, err := t.newIDLocked()
	if err != nil {
		return browserTab{}, err
	}
	tab := browserTab{sid: sid, login: login, userID: userID, tabID: id, connectedAt: time.Now(), userAgent: userAgent, nickname: nickname}
	t.conns[conn] = &tab
	t.byTab[id] = conn
	return tab, nil
}

func (t *tabRegistry) newIDLocked() (string, error) {
	for {
		id, err := util.RandomKey(16, "", "")
		if err != nil {
			return "", err
		}
		if _, used := t.byTab[id]; used {
			continue
		}
		if _, used := t.released[id]; used {
			continue
		}
		return id, nil
	}
}

// detach는 conn을 빼고 그 탭 id를 tabGrace 동안 보관한다.
func (t *tabRegistry) detach(conn *transport.Conn) (browserTab, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()

	tab, ok := t.conns[conn]
	if !ok {
		return browserTab{}, false
	}
	delete(t.conns, conn)
	delete(t.byTab, tab.tabID)
	if !t.userConnectedLocked(tab.userID) {
		t.lastSeen[tab.userID] = time.Now()
	}

	rel := &releasedTab{tab: *tab}
	rel.timer = time.AfterFunc(tabGrace, func() {
		t.mu.Lock()
		defer t.mu.Unlock()
		if t.released[tab.tabID] == rel {
			delete(t.released, tab.tabID)
		}
	})
	t.released[tab.tabID] = rel
	return *tab, true
}

// tabOf는 탭 id의 탭을 반환한다(연결된 것·보관 중인 것).
func (t *tabRegistry) tabOf(tabID string) (browserTab, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if conn, ok := t.byTab[tabID]; ok {
		return *t.conns[conn], true
	}
	if rel, ok := t.released[tabID]; ok {
		return rel.tab, true
	}
	return browserTab{}, false
}

// connOf는 탭 id의 연결된 소켓을 반환한다(끊겨 있으면 nil).
func (t *tabRegistry) connOf(tabID string) *transport.Conn {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.byTab[tabID]
}

// belongsTo는 탭 id가 sid의 것인지 반환한다(끊긴 지 tabGrace 안이면 포함 — REST가 소켓 재연결 중에 올 수 있어서).
func (t *tabRegistry) belongsTo(tabID, sid string) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	if conn, ok := t.byTab[tabID]; ok {
		return t.conns[conn].sid == sid
	}
	if rel, ok := t.released[tabID]; ok {
		return rel.tab.sid == sid
	}
	return false
}

// tabIDsOfSid는 sid의 탭 id를 연결된 것·보관 중인 것 모두 반환한다.
func (t *tabRegistry) tabIDsOfSid(sid string) []string {
	t.mu.Lock()
	defer t.mu.Unlock()
	var ids []string
	for _, tab := range t.conns {
		if tab.sid == sid {
			ids = append(ids, tab.tabID)
		}
	}
	for id, rel := range t.released {
		if rel.tab.sid == sid {
			ids = append(ids, id)
		}
	}
	return ids
}

// connsOfUser는 계정의 연결된 소켓 전부를 반환한다.
func (t *tabRegistry) connsOfUser(userID int64) []*transport.Conn {
	t.mu.Lock()
	defer t.mu.Unlock()
	var conns []*transport.Conn
	for conn, tab := range t.conns {
		if tab.userID == userID {
			conns = append(conns, conn)
		}
	}
	return conns
}

// connsOfLogins는 그 로그인 세션들의 연결된 소켓을 반환한다.
func (t *tabRegistry) connsOfLogins(ids []string) []*transport.Conn {
	set := make(map[string]bool, len(ids))
	for _, id := range ids {
		set[id] = true
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	var conns []*transport.Conn
	for conn, tab := range t.conns {
		if set[tab.login] {
			conns = append(conns, conn)
		}
	}
	return conns
}

// onlineLogins는 계정의 연결된 탭이 있는 로그인 세션 id 모음이다.
func (t *tabRegistry) onlineLogins(userID int64) map[string]bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	out := map[string]bool{}
	for _, tab := range t.conns {
		if tab.userID == userID {
			out[tab.login] = true
		}
	}
	return out
}

// tabsOfUser는 계정의 연결된 탭을 먼저 연결된 순서로 반환한다.
func (t *tabRegistry) tabsOfUser(userID int64) []browserTab {
	t.mu.Lock()
	defer t.mu.Unlock()
	var tabs []browserTab
	for _, tab := range t.conns {
		if tab.userID == userID {
			tabs = append(tabs, *tab)
		}
	}
	sort.Slice(tabs, func(i, j int) bool { return tabs[i].connectedAt.Before(tabs[j].connectedAt) })
	return tabs
}

// tabViewer: 어떤 탁자를 보고 있는 탭의 소켓과 계정
type tabViewer struct {
	conn   *transport.Conn
	userID int64
}

// viewersOf는 그 탁자를 보고 있는(TAB:VIEW) 연결된 탭을 반환한다.
func (t *tabRegistry) viewersOf(hash string) []tabViewer {
	t.mu.Lock()
	defer t.mu.Unlock()
	var out []tabViewer
	for conn, tab := range t.conns {
		if tab.viewing == hash {
			out = append(out, tabViewer{conn: conn, userID: tab.userID})
		}
	}
	return out
}

// userViewCount는 그 계정의 연결된 탭 중 그 탁자를 보고 있는 수를 반환한다(누가 와 있나, invite.go).
func (t *tabRegistry) userViewCount(hash string, userID int64) int {
	t.mu.Lock()
	defer t.mu.Unlock()
	n := 0
	for _, tab := range t.conns {
		if tab.userID == userID && tab.viewing == hash {
			n++
		}
	}
	return n
}

// userOfConn은 그 소켓의 계정을 반환한다(끊긴 소켓이면 false).
func (t *tabRegistry) userOfConn(conn *transport.Conn) (int64, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	tab, ok := t.conns[conn]
	if !ok {
		return 0, false
	}
	return tab.userID, true
}

// setView는 conn 탭이 보는 탁자를 기록하고 앞 값을 돌려준다. 같은 id로 다시 붙은 탭은 이전 값을 이어받고 연결 직후 TAB:VIEW로 갱신된다
func (t *tabRegistry) setView(conn *transport.Conn, hash string) (prev string, ok bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	tab, ok := t.conns[conn]
	if !ok {
		return "", false
	}
	prev, tab.viewing = tab.viewing, hash
	return prev, true
}

// setCamera는 conn 탭이 비추는 영역을 기록한다.
func (t *tabRegistry) setCamera(conn *transport.Conn, cam tabCamera) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if tab, ok := t.conns[conn]; ok {
		tab.camera = cam
	}
}

// onlineUsers는 연결된 탭이 하나라도 있는 계정 id를 반환한다.
func (t *tabRegistry) onlineUsers() []int64 {
	t.mu.Lock()
	defer t.mu.Unlock()
	seen := map[int64]bool{}
	var users []int64
	for _, tab := range t.conns {
		if !seen[tab.userID] {
			seen[tab.userID] = true
			users = append(users, tab.userID)
		}
	}
	return users
}

func (t *tabRegistry) userConnectedLocked(userID int64) bool {
	for _, tab := range t.conns {
		if tab.userID == userID {
			return true
		}
	}
	return false
}

// tabStatus: presence 한 탭 — 연결됨 / 끊긴 뒤 tabGrace 안(보관 중)
type tabStatus struct {
	tab       browserTab
	connected bool
}

// tabStatusesOfUser는 계정의 연결된 탭과 보관 중인 탭을 먼저 연결된 순서로 반환한다 — SH6(presence 범위·전달)
func (t *tabRegistry) tabStatusesOfUser(userID int64) []tabStatus {
	t.mu.Lock()
	defer t.mu.Unlock()
	var out []tabStatus
	for _, tab := range t.conns {
		if tab.userID == userID {
			out = append(out, tabStatus{tab: *tab, connected: true})
		}
	}
	for _, rel := range t.released {
		if rel.tab.userID == userID {
			out = append(out, tabStatus{tab: rel.tab})
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].tab.connectedAt.Before(out[j].tab.connectedAt) })
	return out
}

// userPresence는 계정이 지금 접속 중인지와, 아니면 마지막 연결 해제 시각을 반환한다(기록 없으면 zero). O4(접속 표시)
func (t *tabRegistry) userPresence(userID int64) (online bool, lastSeen time.Time) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.userConnectedLocked(userID) {
		return true, time.Time{}
	}
	return false, t.lastSeen[userID]
}

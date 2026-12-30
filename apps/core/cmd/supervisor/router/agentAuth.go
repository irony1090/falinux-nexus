package router

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"

	"nexus/cmd/supervisor/constants"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/supervisor/store"

	"github.com/jackc/pgx/v5"
)

// 터미널 간 통신의 신원과 권한 — REF-agent-mcp.md. 에이전트 도구의 판정은 이 파일에만 둔다.
// 막는 것은 Nexus 도구를 통한 접근뿐: 같은 OS 계정의 프로그램은 서로의 환경 변수(토큰)를 읽을 수 있다

const (
	agentTokenEnv = "NEXUS_AGENT_TOKEN"
	agentURLEnv   = "NEXUS_MCP_URL"
	agentMCPPath  = "/mcp"
	agentPrefix   = "nxt_"

	agentBlock = "block"
	agentRead  = "read"
	agentWrite = "write"
)

// agentMAC: 저장하지 않고 uid로 계산한다 — supervisor를 다시 켜도 살아 있는 터미널의 토큰이 그대로 맞게
func agentMAC(uid string) string {
	h := hmac.New(sha256.New, []byte(constants.GetEnv().KeySecret))
	h.Write([]byte("agent-token\x00" + uid))
	return base64.RawURLEncoding.EncodeToString(h.Sum(nil))
}

func agentToken(uid string) string { return agentPrefix + uid + "." + agentMAC(uid) }

func agentTokenUID(token string) (string, bool) {
	rest, ok := strings.CutPrefix(token, agentPrefix)
	i := strings.LastIndexByte(rest, '.')
	if !ok || i <= 0 {
		return "", false
	}
	uid := rest[:i]
	return uid, hmac.Equal([]byte(rest[i+1:]), []byte(agentMAC(uid)))
}

// withAgentToken: 맨 앞에 둔다(셸 env는 앞의 것이 이김). own = 주인이 직접 실행함 — 방문자가 연 셸에는 안 넣는다(주인의 다른 터미널에 닿게 되므로)
func withAgentToken(env []string, hash, uid string, own bool) []string {
	if hash == "" || !own {
		return env
	}
	return append([]string{agentTokenEnv + "=" + agentToken(uid)}, env...)
}

// agentDenied: 에이전트에게 그대로 보여 줄 거절 이유
type agentDenied string

func (e agentDenied) Error() string { return string(e) }

const (
	errAgentGone   = agentDenied("그 터미널이 없거나 이미 끝났습니다")
	errAgentCaller = agentDenied("이 터미널에서는 다른 터미널을 만질 수 없습니다(끝났거나, 다른 사람이 조작할 수 있게 공유된 터미널입니다)")
	errAgentTaint  = agentDenied("다른 사람이 이 터미널에 입력한 적이 있어 도구를 꺼 두었습니다(공유를 끊어도 다시 켜지지 않습니다). 쓰려면 사용자가 새 터미널을 열어야 합니다")
	errAgentBlock  = agentDenied("그 터미널의 주인이 다른 터미널의 접근을 막아 두었습니다")
	errAgentRead   = agentDenied("그 터미널은 읽기만 허용되어 있습니다. 카드의 로봇 단추에서 읽기+쓰기로 바꿔야 입력할 수 있습니다")
	errAgentSelf   = agentDenied("자기 자신에게는 쓸 수 없습니다")
)

func agentLive(t supervisordb.GetAgentTermRow) bool { return processLive(t.Process) }

// agentCaller: 도구를 부른 터미널. 살아 있고, 내 탁자의 내 터미널이고, 남이 조작할 수 있게 공유되지 않았어야 한다
func (r *supervisorRouter) agentCaller(ctx context.Context, q *supervisordb.Queries, uid string) (supervisordb.GetAgentTermRow, error) {
	me, err := q.GetAgentTerm(ctx, uid)
	if errors.Is(err, pgx.ErrNoRows) {
		return me, errAgentCaller
	}
	if err != nil {
		return me, err
	}
	if !agentLive(me) || me.Shared || me.BoardOwner != me.Process.OwnerUserID || r.blocked.has(me.Process.OwnerUserID) {
		return me, errAgentCaller
	}
	if me.Process.AgentTainted {
		return me, errAgentTaint
	}
	return me, nil
}

// agentCanReport: 그 터미널의 AI가 도구를 쓸 수 있는 상태인가(agentCaller가 거절하는 두 경우)
func agentCanReport(t supervisordb.GetAgentTermRow) bool { return !t.Shared && !t.Process.AgentTainted }

// taintAgent: 주인 아닌 사람이 입력한 터미널로 적는다 — 셸에서 토큰을 읽어 뒀을 수 있어, 공유를 끊어도 그 토큰을 다시 받지 않는다
func taintAgent(uid string) bool {
	return agents.once(uid, onceTaint, func() (bool, error) {
		ctx, cancel := context.WithTimeout(context.Background(), procCardTimeout)
		defer cancel()
		return true, store.GetStorePool().Queries().TaintAgentTerm(ctx, uid)
	})
}

// joinAgent: 그 터미널의 AI가 도구에 붙었다고 적는다(ask_report를 셸에 보내지 않는 판정)
func joinAgent(uid string) {
	agents.once(uid, onceJoin, func() (bool, error) {
		ctx, cancel := context.WithTimeout(context.Background(), procCardTimeout)
		defer cancel()
		n, err := store.GetStorePool().Queries().JoinAgentTerm(ctx, uid)
		return n > 0, err
	})
}

// agentTarget: me가 uid를 need(read·write)만큼 만질 수 있나. 다른 탁자·남의 터미널은 있는지도 알려 주지 않는다
func agentTarget(ctx context.Context, q *supervisordb.Queries, me supervisordb.GetAgentTermRow, uid, need string) (supervisordb.GetAgentTermRow, error) {
	t, err := q.GetAgentTerm(ctx, uid)
	if errors.Is(err, pgx.ErrNoRows) {
		return t, errAgentGone
	}
	if err != nil {
		return t, err
	}
	return t, agentJudge(me, t, need)
}

func agentJudge(me, t supervisordb.GetAgentTermRow, need string) error {
	switch {
	case !agentLive(t) || t.Card.BoardID != me.Card.BoardID || t.Process.OwnerUserID != me.Process.OwnerUserID:
		return errAgentGone
	case t.Process.Uid == me.Process.Uid:
		if need == agentWrite {
			return errAgentSelf
		}
		return nil
	case t.Card.AgentAccess == agentWrite || (t.Card.AgentAccess == agentRead && need == agentRead):
		return nil
	case t.Card.AgentAccess == agentRead:
		return errAgentRead
	}
	return errAgentBlock // 모르는 값도 막음
}

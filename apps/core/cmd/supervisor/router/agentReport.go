package router

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	supervisordb "nexus/internal/supervisor/db/gen"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// 에이전트 보고: 일을 맡은 쪽이 끝남·질문·실패를 알리고, 맡긴 쪽은 wait_terminal로 받는다 — REF-agent-mcp.md "보고"

const (
	reportDone     = "done"
	reportQuestion = "question"
	reportFailed   = "failed"
	agentReportMax = 4000 // 글자 수
)

var reportNames = map[string]string{reportDone: "끝남", reportQuestion: "질문", reportFailed: "실패"}

// agentReportAsk: send_input의 ask_report가 글 뒤에 붙이는 안내
const agentReportAsk = "\n\n(이 일은 다른 터미널의 AI가 맡겼습니다. 끝나면 nexus MCP의 report 도구로 status done, 실패하면 failed, 물어볼 것이 있으면 question으로 알려 주세요. 도구가 없으면 화면에 결과만 적으면 됩니다.)"

type agentReportIn struct {
	Status string `json:"status" jsonschema:"done(끝남), question(물어볼 것이 있어 멈춤), failed(실패) 중 하나"`
	Text   string `json:"text" jsonschema:"결과 요약이나 질문. 4000자까지, 길면 파일로 남기고 경로를 적음"`
}

func (r *supervisorRouter) addAgentReportTool(s *mcp.Server) {
	mcp.AddTool(s, &mcp.Tool{Name: "report", Description: "이 터미널에 일을 맡긴 쪽에 끝남·질문·실패를 알린다. question이면 사용자의 카드에도 질문 표시가 뜨고, 이 터미널에 답이 입력되면 꺼진다"}, agentTool(r, r.agentReport))
}

func (r *supervisorRouter) agentReport(_ context.Context, _ *supervisordb.Queries, me supervisordb.GetAgentTermRow, in agentReportIn) (string, error) {
	name, ok := reportNames[in.Status]
	if !ok {
		return "", agentDenied("status는 done, question, failed 중 하나여야 합니다")
	}
	text := strings.TrimSpace(in.Text)
	if text == "" || utf8.RuneCountInString(text) > agentReportMax {
		return "", agentDenied(fmt.Sprintf("text는 1~%d자여야 합니다", agentReportMax))
	}
	uid := me.Process.Uid
	if agents.report(uid, in.Status, text) {
		state := ""
		if in.Status == reportQuestion {
			state = "ask"
		}
		r.publishAgent(uid, state)
	}
	r.noteAgent(me, me, "report", name+": "+text)
	if in.Status == reportQuestion {
		return "질문을 알렸습니다. 답은 이 터미널에 입력으로 들어오니, 더 진행하지 말고 차례를 마치고 기다리세요.", nil
	}
	return "보고했습니다.", nil
}

type agentReportItem struct {
	status, text string
	at           time.Time
	seen         map[string]bool // 이미 받은 터미널(uid)
}

func (p agentReportItem) String() string {
	return fmt.Sprintf("[보고 · %s · %d초 전]\n%s", reportNames[p.status], int(time.Since(p.at)/time.Second), p.text)
}

// report: 마지막 보고 하나만 둔다. 질문 상태가 바뀌었으면 true
func (a *agentStates) report(uid, status, text string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	t := a.term(uid)
	t.report = &agentReportItem{status: status, text: text, at: time.Now(), seen: map[string]bool{}}
	changed := t.ask != (status == reportQuestion)
	t.ask = status == reportQuestion
	return changed
}

func (a *agentStates) hasReport(uid, reader string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	t := a.m[uid]
	return t != nil && t.report != nil && !t.report.seen[reader]
}

// takeReport: reader가 아직 안 받은 보고를 꺼낸다(한 번만). 다른 터미널은 그대로 받을 수 있다
func (a *agentStates) takeReport(uid, reader string) string {
	a.mu.Lock()
	defer a.mu.Unlock()
	t := a.m[uid]
	if t == nil || t.report == nil || t.report.seen[reader] {
		return ""
	}
	t.report.seen[reader] = true
	return t.report.String()
}

// answered: 그 터미널에 답이 들어감 -> 질문을 끈다. fresh = 새 일을 맡김(에이전트 입력)이라 지난 보고도 버린다. 질문 상태가 바뀌었으면 true
func (a *agentStates) answered(uid string, fresh bool) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	t := a.m[uid]
	if t == nil {
		return false
	}
	if t.report != nil && (fresh || t.report.status == reportQuestion) {
		t.report = nil
	}
	changed := t.ask
	t.ask = false
	return changed
}

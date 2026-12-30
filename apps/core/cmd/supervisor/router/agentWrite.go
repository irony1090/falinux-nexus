package router

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"
	"unicode/utf8"

	"nexus/internal/execute"
	"nexus/internal/protocol"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/supervisor/store"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// 에이전트 쓰기 도구: 입력·열기·종료 — REF-agent-mcp.md "쓰기 도구"

const (
	agentOpenMax  = 5 // 한 터미널이 열어 둘 수 있는 터미널 수
	agentNameMax  = 40
	agentColsDef  = 120
	agentRowsDef  = 32
	agentOpenWait = 15 * time.Second
)

const (
	errAgentTyping  = agentDenied("사용자가 그 터미널에 입력하는 중이라 보내지 않았습니다. 잠시 뒤 다시 시도하세요")
	errAgentDraft   = agentDenied("사용자가 그 터미널에 치다 만 글이 있어 보내지 않았습니다(보내면 그 글 뒤에 붙습니다). 사용자에게 Enter로 보내거나 Ctrl+C로 지워 달라고 말하세요")
	errAgentNoAI    = agentDenied("그 터미널에는 이 도구에 연결된 AI가 없어 ask_report로 맡길 수 없습니다. read_terminal로 AI가 켜져 있는지 먼저 확인하세요. 셸이면 ask_report 없이 명령만 보내고, 이 도구가 없는 AI면 ask_report 없이 맡긴 뒤 화면으로 확인하세요")
	errAgentOffline = agentDenied("그 터미널의 장비 연결이 끊겼거나 아직 시작하는 중입니다")
	errAgentNested  = agentDenied("AI가 연 터미널에서는 새 터미널을 열 수 없습니다")
	errAgentNotMine = agentDenied("이 터미널이 연 터미널만 종료할 수 있습니다. 사용자의 터미널은 사용자가 닫습니다")
	errAgentDevice  = agentDenied("이 장비에서 새 터미널을 열 수 없습니다(장비 연결이 끊겼거나 권한이 바뀌었습니다)")
)

type agentSendIn struct {
	Terminal int64    `json:"terminal" jsonschema:"list_terminals가 준 터미널 번호"`
	Text     string   `json:"text,omitempty" jsonschema:"입력할 글. 여러 줄이면 한 번의 붙여넣기로 들어감"`
	Enter    *bool    `json:"enter,omitempty" jsonschema:"text 뒤에 Enter를 누를지(기본 true). y/n처럼 키 하나를 기다리는 물음에는 false"`
	Report   bool     `json:"ask_report,omitempty" jsonschema:"그 터미널의 AI에게 일을 맡길 때 true: 끝나면 report로 알려 달라는 안내를 text 뒤에 붙임. 먼저 화면을 읽어 AI가 지금 켜져 있는지 볼 것(꺼져 있으면 셸이 글을 명령으로 실행함). 셸 명령에는 쓰지 않음"`
	Keys     []string `json:"keys,omitempty" jsonschema:"text(와 Enter) 뒤에 차례로 누를 키: enter, esc, tab, shift+tab, backspace, delete, space, up, down, left, right, home, end, pageup, pagedown, ctrl+a~z"`
}

type agentOpenIn struct {
	Folder string `json:"folder,omitempty" jsonschema:"새 셸이 시작할 폴더의 절대 경로. 비우면 이 터미널이 처음 열린 폴더"`
	Name   string `json:"name,omitempty" jsonschema:"카드에 붙일 이름(목록에서 구분하기 쉽게)"`
	agentSpot
}

type agentCloseIn struct {
	Terminal int64 `json:"terminal" jsonschema:"open_terminal로 연 터미널 번호"`
	Force    bool  `json:"force,omitempty" jsonschema:"바로 강제 종료. 먼저 false로 부르고 몇 초 뒤에도 목록에 남아 있을 때만"`
}

func (r *supervisorRouter) addAgentWriteTools(s *mcp.Server) {
	yes := true
	mcp.AddTool(s, &mcp.Tool{Name: "send_input", Description: "터미널에 글과 키를 입력한다(허용 값이 읽기+쓰기인 터미널만). 사용자가 치는 중이면 잠깐 기다렸다 보낸다", Annotations: &mcp.ToolAnnotations{DestructiveHint: &yes}}, agentTool(r, r.agentSend))
	mcp.AddTool(s, &mcp.Tool{Name: "open_terminal", Description: fmt.Sprintf("이 터미널과 같은 장비에 새 셸 터미널을 연다(동시에 %d개까지). 연 터미널에는 바로 입력할 수 있다. 자리를 안 주면 이 터미널 옆 빈자리", agentOpenMax)}, agentTool(r, r.agentOpen))
	mcp.AddTool(s, &mcp.Tool{Name: "place_terminal", Description: "터미널 카드의 자리·크기를 바꾼다(허용 값이 읽기+쓰기인 터미널만, 이 터미널 자신은 안 됨). 자리는 beside / in_view / x·y 중 하나로, 크기만 바꿔도 됨. 구역 안팎으로는 못 옮긴다"}, agentTool(r, r.agentPlace))
	mcp.AddTool(s, &mcp.Tool{Name: "close_terminal", Description: "open_terminal로 연 터미널을 종료한다", Annotations: &mcp.ToolAnnotations{DestructiveHint: &yes}}, agentTool(r, r.agentClose))
}

// agentSend: 차례 잡기 -> 사용자가 조용해질 때까지 기다림 -> 다시 판정 -> 묶음을 차례로 씀 -> 맡아 둔 사용자 입력 내보냄
func (r *supervisorRouter) agentSend(ctx context.Context, q *supervisordb.Queries, me supervisordb.GetAgentTermRow, in agentSendIn) (string, error) {
	t, err := agentPick(ctx, q, me, in.Terminal, agentWrite)
	if err != nil {
		return "", err
	}
	uid := t.Process.Uid
	sc, ok := r.screens.get(uid)
	if !ok {
		return "", errAgentOffline
	}
	text := in.Text
	asked, muted := in.Report && text != "", !agentCanReport(t)
	switch {
	case asked && !muted && !t.Process.AgentJoined:
		return "", errAgentNoAI
	case asked && !muted:
		text += agentReportAsk
	}
	paste, known := sc.Paste()
	chunks, err := agentChunks(text, in.Enter, in.Keys, paste || !known)
	if err != nil {
		return "", err
	}
	unlock, err := r.inputs.lock(ctx, uid)
	if err != nil {
		return "", err
	}
	defer unlock()

	for deadline := time.Now().Add(agentTypeWait); ; {
		// 기다리는 동안 사용자가 막았을 수 있다 — 보내기 직전의 판정이 마지막 판정이어야 함
		if me, err = r.agentCaller(ctx, q, me.Process.Uid); err != nil {
			return "", err
		}
		if t, err = agentTarget(ctx, q, me, uid, agentWrite); err != nil {
			return "", err
		}
		left, ver, err := r.agentDraftLeft(ctx, uid)
		if err != nil {
			return "", err
		}
		wait, why := 2*agentPoll, errAgentDraft
		if !left {
			if wait, why = r.inputs.begin(uid, ver, time.Now()), errAgentTyping; wait == 0 {
				break
			}
		}
		if time.Now().Add(wait).After(deadline) {
			return "", why
		}
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-time.After(wait):
		}
	}
	write := func(d []byte) error {
		entry, ok := r.processManager.Get(uid)
		if !ok || entry.Inter == nil || entry.Record == nil || entry.Record.Status != execute.CommandProcess.String() {
			return errAgentOffline
		}
		return entry.Inter.Write(d)
	}
	defer r.inputs.end(uid, func(d []byte) {
		if err := write(d); err != nil {
			log.Printf("[agent] 미뤄 둔 입력 전달 실패 uid=%s: %v", uid, err)
		}
	})
	// 순서 의존: 지난 보고는 쓰기 전에 버린다 — 쓴 뒤에 버리면 금방 온 새 보고까지 지워진다
	if agents.answered(uid, true) {
		r.publishAgent(uid, "")
	}
	for i, c := range chunks {
		if i > 0 {
			time.Sleep(agentChunkGap) // 요청이 끊겨도 멈추지 않는다 — Enter 없는 글만 남기지 않게(다 해도 몇 초)
		}
		if err := write([]byte(c)); err != nil {
			var denied agentDenied
			if errors.As(err, &denied) {
				return "", err
			}
			return "", fmt.Errorf("입력 전달 uid=%s: %w", uid, err)
		}
	}
	r.publishAgent(uid, agentWrite)
	r.noteAgent(me, t, agentWrite, agentSendNote(in))
	out := fmt.Sprintf("터미널 %d에 보냈습니다. wait_terminal로 결과를 기다리세요.", t.Card.ID)
	if asked && muted {
		out += " 다른 사람이 조작할 수 있거나 조작한 적이 있는 터미널이라 그쪽 AI는 report를 쓸 수 없습니다. 보고 안내를 붙이지 않았으니 화면으로 결과를 확인하세요."
	}
	return out, nil
}

func agentSendNote(in agentSendIn) string {
	note := strings.Join(strings.Fields(in.Text), " ")
	if len(in.Keys) > 0 {
		note = strings.TrimSpace(note + " [" + strings.Join(in.Keys, " ") + "]")
	}
	return note
}

// agentOpen: 부른 터미널과 같은 장비에 셸을 열고 그 옆에 카드를 놓는다. 탭이 없어 처음 크기는 부른 터미널의 크기
func (r *supervisorRouter) agentOpen(ctx context.Context, q *supervisordb.Queries, me supervisordb.GetAgentTermRow, in agentOpenIn) (string, error) {
	if me.Card.AgentOpener.Valid {
		return "", errAgentNested
	}
	name := strings.TrimSpace(in.Name)
	if utf8.RuneCountInString(name) > agentNameMax {
		return "", agentDenied(fmt.Sprintf("name은 %d자까지입니다", agentNameMax))
	}
	if err := in.agentSpot.check(); err != nil {
		return "", err
	}
	cwd := in.Folder
	if cwd == "" {
		cwd = me.Process.Cwd
	}
	if cwd == "" {
		return "", agentDenied("folder를 절대 경로로 주세요(이 터미널은 처음 폴더가 없습니다)")
	}
	mainKey, _, _ := strings.Cut(me.Process.DeviceKey, "#")
	owner, myUID := me.Process.OwnerUserID, me.Process.Uid
	if !agentDeviceOK(ctx, q, owner, me.Process.DirNodeID.Int64, mainKey) {
		return "", errAgentDevice
	}
	if _, ok := r.workers.Get(me.Process.DeviceKey); !ok {
		return "", errAgentDevice
	}
	home, err := q.GetBoard(ctx, me.Card.BoardID)
	if err != nil {
		return "", err
	}
	base, _ := ctx.Value(agentBaseKey{}).(string)
	env, err := shellEnvAt(ctx, q, base, owner, nil)
	if err != nil {
		return "", err
	}
	// 한도를 세는 것부터 카드에 연 쪽을 적는 것까지 한 줄로 — 동시에 부르면 둘 다 한도 안으로 보인다
	unlock, err := r.inputs.lock(ctx, myUID)
	if err != nil {
		return "", err
	}
	defer unlock()
	n, err := q.CountAgentOpened(ctx, myUID)
	if err != nil {
		return "", err
	}
	if n >= agentOpenMax {
		return "", agentDenied(fmt.Sprintf("이 터미널이 연 터미널이 이미 %d개입니다. 끝난 것을 close_terminal로 닫고 다시 여세요", agentOpenMax))
	}

	uid, err := r.ExecFile(owner, owner, me.Process.DeviceKey, protocol.PlaceholderWorkerShell, nil, cwd, "", me.Process.DirNodeID, "", env, home.Hash)
	if errors.Is(err, errExecRejected) || errors.Is(err, errExecOutside) {
		return "", agentDenied("장비가 실행을 거절했습니다(폴더가 없거나 들어갈 수 없습니다): " + cwd)
	}
	if err != nil {
		return "", err
	}
	r.agentFirstSize(uid, me.Process.Uid)

	rect, id := cardRect(me.Card), me.Card.ID
	card, b, err := r.placeProcCard(execSpot{board: home, parentID: &id, was: &rect, agent: true, size: in.agentSpot.newSize()}, uid, owner, "")
	if err == nil {
		// 요청 컨텍스트를 안 쓴다 — 끊겨서 연 쪽을 못 적으면 한도에 안 잡히는 터미널이 남는다
		bg, cancel := context.WithTimeout(context.Background(), procCardTimeout)
		card, err = q.MarkCardAgentOpened(bg, supervisordb.MarkCardAgentOpenedParams{ID: card.ID, Opener: myUID, Name: pgtype.Text{String: name, Valid: name != ""}})
		cancel()
	}
	if err != nil {
		if entry, ok := r.processManager.Get(uid); ok && entry.Inter != nil {
			if kErr := entry.Inter.Kill(true); kErr != nil {
				log.Printf("[agent] 카드 저장 실패 후 종료 실패 uid=%s: %v", uid, kErr)
			}
		}
		return "", fmt.Errorf("연 터미널의 카드 저장 uid=%s: %w", uid, err)
	}
	placed := ""
	if in.agentSpot.sizeOnly() {
		placed = " " + agentPlaced{rect: cardRect(card), changed: true}.text(card.ID)
	} else if in.agentSpot.any() { // 자리를 못 잡아도 연 터미널은 남긴다(이유를 같이 알림)
		var denied agentDenied
		if out, err := r.agentPut(ctx, me, uid, in.agentSpot); err == nil {
			placed = " " + out.text(card.ID)
		} else if errors.As(err, &denied) {
			placed = " 자리는 바꾸지 못했습니다: " + err.Error()
		} else {
			log.Printf("[agent] 연 터미널 자리 uid=%s: %v", uid, err)
			placed = " 자리는 바꾸지 못했습니다."
		}
	}
	r.publishCards(b.Hash, "", card.ID)
	r.agentSizeOwner(uid, owner, home.Hash)
	agents.note(uid, agentLogItem{At: time.Now().Unix(), Kind: "open", FromUID: myUID, FromCardID: &id, FromTitle: agentTitle(me.Process, me.Card, me.NodeName)})
	r.agentReady(ctx, uid)
	return fmt.Sprintf("터미널 %d을 열었습니다(셸, 폴더 %s). send_input으로 명령을 보내고 wait_terminal로 기다리세요. 다 쓰면 close_terminal로 닫으세요.%s", card.ID, cwd, placed), nil
}

// agentDeviceOK: 그 장비에서 주인으로 실행할 수 있나(사람이 여는 길과 같은 판정, 방문자 길은 없음)
func agentDeviceOK(ctx context.Context, q *supervisordb.Queries, userID, folderID int64, mainKey string) (ok bool) {
	defer func() {
		if p := recover(); p != nil {
			if _, denied := p.(web.ClientError); !denied {
				panic(p)
			}
			ok = false
		}
	}()
	deviceFolder(ctx, q, userID, folderID, mainKey)
	return true
}

// agentSizeOwner: 에이전트가 연 터미널의 크기 주인 = 마지막으로 만진 화면(PF6). 그런 화면이 없으면 그 탁자를 보는 첫 탭
func (r *supervisorRouter) agentSizeOwner(uid string, owner int64, hash string) {
	for _, t := range r.screensOn(owner, hash) {
		if r.takeSizeOwner(uid, t.tabID, owner, true) == nil {
			return
		}
	}
	r.resyncSizeOwners([]string{uid})
}

// agentFirstSize: 탭 없이 연 터미널의 처음 크기 = 연 터미널의 크기(0이면 화면이 안 그려진다). 나중에 보는 탭이 자기 크기로 바꾼다
func (r *supervisorRouter) agentFirstSize(uid, from string) {
	cols, rows := uint16(agentColsDef), uint16(agentRowsDef)
	if src, ok := r.processManager.Get(from); ok && src.Record != nil && src.Record.Cols > 0 && src.Record.Rows > 0 {
		cols, rows = uint16(src.Record.Cols), uint16(src.Record.Rows)
	}
	entry, ok := r.processManager.Get(uid)
	if !ok || entry.Inter == nil {
		return
	}
	if err := entry.Inter.Layout(cols, rows); err != nil {
		log.Printf("[agent] 처음 크기 uid=%s: %v", uid, err)
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), procCardTimeout)
	defer cancel()
	row, err := store.GetStorePool().Queries().UpdateProcessLayout(ctx, supervisordb.UpdateProcessLayoutParams{Uid: uid, Rows: int16(rows), Cols: int16(cols)})
	if err != nil {
		log.Printf("[agent] 처음 크기 저장 uid=%s: %v", uid, err)
		return
	}
	entry.SetRecord(&row)
	r.publishProcess(row)
}

// agentReady: 셸이 입력을 받을 때까지(실행 중 + 첫 출력) 잠깐 기다린다 — 바로 이어지는 send_input이 거절되지 않게. 못 기다려도 연 것은 성공
func (r *supervisorRouter) agentReady(ctx context.Context, uid string) {
	for deadline := time.Now().Add(agentOpenWait); time.Now().Before(deadline); {
		entry, ok := r.processManager.Get(uid)
		if !ok {
			return
		}
		if sc, has := r.screens.get(uid); has && sc.Off() > 0 && entry.Record != nil && entry.Record.Status == execute.CommandProcess.String() {
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(agentPoll):
		}
	}
}

// agentClose: 자기가 연 터미널만. 종료 요청은 사람이 누른 것과 같은 길(기록 -> worker)
func (r *supervisorRouter) agentClose(ctx context.Context, q *supervisordb.Queries, me supervisordb.GetAgentTermRow, in agentCloseIn) (string, error) {
	t, err := agentPick(ctx, q, me, in.Terminal, agentRead)
	if err != nil {
		return "", err
	}
	if !t.Card.AgentOpener.Valid || t.Card.AgentOpener.String != me.Process.Uid || t.Process.Uid == me.Process.Uid {
		return "", errAgentNotMine
	}
	row, err := q.RequestProcessKill(ctx, supervisordb.RequestProcessKillParams{Uid: t.Process.Uid, Force: in.Force})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errAgentGone
	}
	if err != nil {
		return "", err
	}
	r.markKillPending()
	r.sendKill(row)
	r.noteAgent(me, t, agentWrite, "종료 요청")
	if in.Force {
		return fmt.Sprintf("터미널 %d을 강제 종료했습니다.", t.Card.ID), nil
	}
	return fmt.Sprintf("터미널 %d에 종료를 요청했습니다. 몇 초 뒤에도 list_terminals에 남아 있으면 force: true로 다시 부르세요.", t.Card.ID), nil
}

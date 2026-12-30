package router

import (
	"log"
	"time"

	"nexus/internal/execute"
	"nexus/internal/protocol"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/transport"
)

// onProcessInput은 브라우저 소켓에 키 입력 핸들러를 건다(Serve 전에 호출). userID = 소켓 연결 시점의 계정.
func (r *supervisorRouter) onProcessInput(conn *transport.Conn, userID int64) {
	conn.On(protocol.MsgProcessInput, func(ev protocol.Frame) {
		var body protocol.DataEvent
		if err := ev.Bind(&body); err != nil {
			return
		}
		r.input(userID, body)
	})
}

// input: 버림 조건은 조용히 넘긴다(키마다 로그가 쌓이므로) — REF-process-input.md I2(입력 권한)·I3(PENDING 중 입력). 권한 없음만 로그(프론트가 막아야 하는 경로)
func (r *supervisorRouter) input(userID int64, body protocol.DataEvent) {
	entry, ok := r.processManager.Get(body.UID)
	if !ok || entry.Inter == nil || entry.Record == nil {
		return // 종료됨 / worker 끊김(Detach로 memory에서 빠짐)
	}
	if r.processPerm(body.UID, userID) < supervisordb.PermOperate { // SB2(입력 권한 확인 방식): 소유자면 메모리, 아니면 입력마다 DB
		log.Printf("[process] 조작 권한 없는 입력 버림 uid=%s user=%d", body.UID, userID)
		return
	}
	if entry.Record.Status != execute.CommandProcess.String() {
		return // 실행 직후 RUNNING 전 PENDING 포함
	}
	// 순서 의존: 남의 입력은 적고 나서 보낸다 — 먼저 보내면 토큰을 읽어 갔는데 도구가 켜진 채일 수 있다. 못 적으면 보내지 않음
	if entry.Record.OwnerUserID != userID && !passiveInput(body.Data) && !taintAgent(body.UID) {
		return
	}
	held, entered := r.inputs.user(body.UID, body.Data, time.Now())
	if entered && agents.answered(body.UID, false) {
		r.publishAgent(body.UID, "") // 사람이 답함 -> 질문 표시 끔
	}
	if held {
		return // 에이전트가 보내는 중 — 끝나면 순서대로 나간다(agentInput.go)
	}
	if err := entry.Inter.Write(body.Data); err != nil {
		log.Printf("[process] 입력 전달 실패 uid=%s: %v", body.UID, err)
	}
}

package process

import (
	"sync"

	"nexus/internal/execute"
	"nexus/internal/protocol"
	supervisordb "nexus/internal/supervisor/db/gen"
)

// ProcessEntry는 memory 레지스트리(KeyValManager)의 값이다.
// DB 스냅샷(Record)과 런타임 I/O 핸들(Inter)을 한데 묶는다.
//
//	script EXEC : 실 프로세스 → Inter 有, pool 영속.
//	script EDIT : vi PTY      → Inter 有, pool 영속(출력 sink만 off), 종료 시 read-back.
type ProcessEntry struct {
	Record *supervisordb.Process     // 상태/영속 스냅샷
	Inter  *execute.AgentInteractive // I/O 라우팅 핸들

	recordMu sync.Mutex // SetRecord 동시 교체 직렬화(쓰기만 보호 — 읽기는 entry.Record.X 직접 접근 유지)
}

// SetRecord는 DB round-trip(RETURNING 등)으로 얻은 최신 스냅샷으로 Record를 통째로 교체한다.
// worker 보고·끊김 합성·재접속 등 여러 경로가 겹쳐 들어와도 교체끼리 순서가 뒤섞이지 않도록
// 직렬화한다(REF-process-wiring.md "memory record 동기화"). entry.Record 직접 대입은 이 메서드로
// 통일한다 — 단, 최초 생성 시점(Append 이전, 아직 아무도 못 보는 entry)의 구성은 예외.
func (e *ProcessEntry) SetRecord(rec *supervisordb.Process) {
	e.recordMu.Lock()
	defer e.recordMu.Unlock()
	e.Record = rec
}

// NodeID는 기원 노드 id를 반환한다(EDIT read-back 대상 조회 등). 없으면 0.
func (e *ProcessEntry) NodeID() int64 {
	if e.Record == nil || !e.Record.NodeID.Valid {
		return 0
	}
	return e.Record.NodeID.Int64
}

// Spec은 Record로부터 MsgExec용 ProcessSpec을 복원한다. 매니저가 내부 작성해 영속한 값
// 그대로이며(UID 포함), router가 worker에 MsgExec를 보낼 때 쓴다.
func (e *ProcessEntry) Spec() protocol.ProcessSpec {
	r := e.Record
	return protocol.ProcessSpec{
		UID:  r.Uid,
		Type: protocol.ExecType(r.Type),
		Cmd:  r.Cmd,
		Args: r.Args,
		Cwd:  r.Cwd,
		Env:  r.Env,
		Rows: uint16(r.Rows),
		Cols: uint16(r.Cols),
		// 노드 없는 EXEC = 장비 파일 그대로(폴더-4(실행))
		Direct: !r.NodeID.Valid && protocol.ExecType(r.Type) == protocol.ExecTypeExec,
	}
}

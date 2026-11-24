package router

import (
	"context"
	"log"
	"sync"
	"time"

	"nexus/internal/execute"
	"nexus/internal/protocol"
	"nexus/internal/supervisor/store"
	"nexus/internal/transport"
)

// 내려 둠(DROPPED): worker 미접속 중 강제 종료가 정해지면 이 supervisor의 행만 닫는다. OS 프로세스는 건드리지 않는다
// (worker가 다른 supervisor로 옮겨 가 거기서 쓰고 있을 수 있음) — REF-process-kill.md "내려 둠"
const (
	rejoinKillWindow = 30 * time.Second // 재접속-30: 끊긴 지 이 안에 돌아오면 내려 둔 것에 강제 종료를 이어 보냄
	dropSweepDelay   = 30 * time.Second // 시작 뒤 이만큼 기다려 재접속한 worker가 Rebind된 뒤 훑는다
)

// dropState: mu = "worker 미접속 판정 -> 닫기"와 재접속(목록 조회 -> Rebind)·끊김 처리를 한 줄로 세운다.
// 순서 의존: 판정(memory entry 없음)과 닫기 사이에 Rebind가 끼면 살아 붙은 process를 닫게 되므로,
// dropLocked·reconcileReconnect·reconcileDisconnect는 반드시 이 잠금 안에서만 돈다. 안에서 다른 잠금을 기다리지 않는다
type dropState struct {
	mu   sync.Mutex
	gone map[string]time.Time // InstanceKey -> 끊긴 시각(메모리만, supervisor 재시작이면 없음 = 재접속-30 안 함)
}

func newDropState() *dropState {
	return &dropState{gone: map[string]time.Time{}}
}

// rejoined: 끊긴 지 rejoinKillWindow 안에 돌아왔는가(한 번 쓰면 지움). mu를 쥔 채 부른다
func (d *dropState) rejoined(key string) bool {
	t, ok := d.gone[key]
	delete(d.gone, key)
	return ok && time.Since(t) <= rejoinKillWindow
}

// dropIfOffline: worker가 접속해 있지 않으면 내려 둔다. 반환 = 내렸는가
func (r *supervisorRouter) dropIfOffline(uid string) bool {
	r.drops.mu.Lock()
	defer r.drops.mu.Unlock()
	return r.dropLocked(uid)
}

// dropLocked: memory entry 없음(= worker 미접속)이고 행이 아직 살아 있으면 DROPPED로 닫고 발행한다. drops.mu를 쥔 채 부른다.
// 재발 방지: 끊김 처리와 kill 요청이 같은 순간이면 둘 다 여기로 온다 — 행 상태를 안 보면 두 번째도 내려 STATUS 4가 두 번 감(11-24 경합 시험 1c)
func (r *supervisorRouter) dropLocked(uid string) bool {
	if _, ok := r.processManager.Get(uid); ok {
		return false
	}
	row, err := store.GetStorePool().Queries().GetProcess(context.Background(), uid)
	if err != nil || (row.Status != execute.CommandPending.String() && row.Status != execute.CommandProcess.String()) {
		return false
	}
	r.applyStatus(uid, execute.CommandDropped, 0, 0)
	if row, err := store.GetStorePool().Queries().GetProcess(context.Background(), uid); err == nil {
		r.publishProcess(row)
	}
	r.publishEnded(uid, execute.CommandDropped, 0)
	log.Printf("[process] 내려 둠 uid=%s", uid)
	return true
}

// killDroppedRejoin: 재접속-30 — 미등록으로 보고된 것 중 내려 둔 것에 강제 종료. 미등록 목록에서는 worker의 종료 STATUS로 빠진다
func (r *supervisorRouter) killDroppedRejoin(worker *transport.Conn, unregistered []protocol.SyncEntry) {
	if len(unregistered) == 0 {
		return
	}
	uids := make([]string, 0, len(unregistered))
	for _, e := range unregistered {
		uids = append(uids, e.UID)
	}
	dropped, err := store.GetStorePool().Queries().ListDroppedForced(context.Background(), uids)
	if err != nil {
		log.Printf("[process] ListDroppedForced: %v", err)
		return
	}
	for _, uid := range dropped {
		go func() { // EVENT 배달 고루틴이라 Call 응답을 기다리지 않는다
			if _, err := worker.Call(context.Background(), protocol.MsgKill, protocol.KillRequest{UID: uid, Force: true}); err != nil {
				log.Printf("[process] 재접속-30 종료 전달 실패 uid=%s: %v", uid, err)
			}
		}()
	}
}

// runDropSweep: 시작 뒤 한 번 — 재시작 전부터 남은 강제 종료 행 중 그때까지 worker가 안 붙은 것을 내려 둔다
func (r *supervisorRouter) runDropSweep() {
	time.Sleep(dropSweepDelay)
	uids, err := store.GetStorePool().Queries().ListForcedLive(context.Background())
	if err != nil {
		log.Printf("[process] ListForcedLive: %v", err)
		return
	}
	r.drops.mu.Lock()
	defer r.drops.mu.Unlock()
	for _, uid := range uids {
		r.dropLocked(uid)
	}
}

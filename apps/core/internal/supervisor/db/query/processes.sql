-- name: CreateProcess :one
INSERT INTO processes (
    uid,
    type,
    owner_user_id,
    node_id,
    device_key,
    cmd,
    args,
    env,
    cwd,
    rows,
    cols,
    started_by,
    dir_node_id
) VALUES ( $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13 )
RETURNING *;

-- name: GetProcess :one
SELECT * FROM processes WHERE uid = $1;

-- name: MarkProcessRunning :one
UPDATE processes
SET status     = 'PROCESS',
    pid        = $2,
    started_at = NOW(),
    updated_at = NOW()
WHERE uid = $1
RETURNING *;

-- name: MarkProcessPending :one
UPDATE processes
SET status     = 'PENDING',
    updated_at = NOW()
WHERE uid = $1
RETURNING *;

-- name: MarkProcessDone :one
-- 내려 둔 행은 닫힌 그대로 — 뒤에 온 worker 종료 보고로 덮지 않는다(REF-process-kill.md "내려 둠")
UPDATE processes
SET status      = $2,
    exit_code   = $3,
    finished_at = NOW(),
    updated_at  = NOW()
WHERE uid = $1
  AND status <> 'DROPPED'
RETURNING *;

-- name: UpdateProcessLayout :one
UPDATE processes
SET rows       = $2,
    cols       = $3,
    updated_at = NOW()
WHERE uid = $1
RETURNING *;

-- name: ListProcessesByOwner :many
SELECT * FROM processes
WHERE owner_user_id = $1
ORDER BY created_at DESC;

-- name: ListActiveByDevice :many
SELECT * FROM processes
WHERE device_key = $1
  AND status IN ('PENDING','PROCESS');

-- name: ListOrphanProcesses :many
-- 고아 안전망(카드-바): 내 것인데 살아 있고 카드가 없는 process. 종료 요청된 것은 빼야 닫기가 유지된다 — KP3(자동으로 다시 붙이기).
-- 막 실행한 것(grace_secs 안)은 뺀다 — 실행이 카드를 넣기 전이라 여기서 넣으면 실행한 자리가 아닌 기본 탁자에 놓인다
SELECT p.uid FROM processes p
WHERE p.owner_user_id = sqlc.arg(owner_user_id)
  AND p.status IN ('PENDING','PROCESS')
  AND p.kill_requested_at IS NULL
  AND p.created_at < NOW() - make_interval(secs => sqlc.arg(grace_secs)::int)
  AND NOT EXISTS (SELECT 1 FROM cards c WHERE c.process_uid = p.uid)
ORDER BY p.created_at ASC;

-- name: RequestProcessKill :one
-- 종료 요청 기록. 두 번째 요청 시각은 덮지 않고, force는 한 번 켜지면 유지. 끝난 process면 행 없음
UPDATE processes
SET kill_requested_at = COALESCE(kill_requested_at, NOW()),
    kill_forced       = kill_forced OR sqlc.arg(force)::boolean,
    updated_at        = NOW()
WHERE uid = sqlc.arg(uid)
  AND status IN ('PENDING','PROCESS')
RETURNING *;

-- name: ForceAbandonedKills :many
-- 강제 종료 ①(조작 이상이 모두 닫음): 종료 요청 뒤 grace_secs가 지났고 조작 이상인 사람 중 그 카드를 보는 사람이 없으면 강제로 바꾼다.
-- "보는 사람 없음" = 카드 행이 없거나 그 사람들이 모두 치움(card_hides). all_uids = 주기 검사(uids 무시), 아니면 uids만(닫기 커밋 뒤)
-- 세는 사람 = 탁자 주인 + 그 카드의 구역에서 min_perm(조작) 이상인 사람. 보기 단계는 안 셈. 같은 순간 다시 보기는 못 볼 수 있음 — KP4(동시성 한계)
UPDATE processes p
SET kill_forced = true,
    updated_at  = NOW()
WHERE (sqlc.arg(all_uids)::boolean OR p.uid = ANY(sqlc.arg(uids)::text[]))
  AND p.status IN ('PENDING','PROCESS')
  AND p.kill_requested_at IS NOT NULL
  AND p.kill_requested_at <= NOW() - make_interval(secs => sqlc.arg(grace_secs)::int)
  AND NOT p.kill_forced
  AND NOT EXISTS (
    SELECT 1 FROM cards c
    JOIN boards b ON b.id = c.board_id
    WHERE c.process_uid = p.uid
      AND (
        NOT EXISTS (SELECT 1 FROM card_hides h WHERE h.card_id = c.id AND h.user_id = b.owner_user_id)
        OR EXISTS (
          SELECT 1 FROM zone_members m
          WHERE m.zone_id = c.zone_id AND m.level >= sqlc.arg(min_perm)::smallint
            AND NOT EXISTS (SELECT 1 FROM card_hides h WHERE h.card_id = c.id AND h.user_id = m.user_id)
        )
      )
  )
RETURNING p.*;

-- name: HasPendingKills :one
-- 판정을 기다리는 종료 요청이 남았는가(실행 중 · 요청됨 · 아직 강제 아님) — 주기 검사를 쉴지 정함(REF-board-close.md)
SELECT EXISTS (
  SELECT 1 FROM processes
  WHERE status IN ('PENDING','PROCESS') AND kill_requested_at IS NOT NULL AND NOT kill_forced
);

-- name: ListForcedLive :many
-- 시작 뒤 훑기(내려 둠): 강제 종료가 정해졌는데 아직 닫히지 않은 것 — 호출부가 worker 미접속(memory 없음)만 내린다
SELECT uid FROM processes
WHERE status IN ('PENDING','PROCESS') AND kill_forced;

-- name: ListDroppedForced :many
-- 재접속-30: worker가 살아 있다고 보고한 uid 중 내려 둔 것
SELECT uid FROM processes
WHERE uid = ANY(sqlc.arg(uids)::text[]) AND status = 'DROPPED' AND kill_forced;

-- name: ListExpiredProcesses :many
-- 끝난 지 오래된 process — 카드가 있으면 carded_before, 없으면 bare_before보다 먼저 끝난 것(REF-react-rework-s2.md "종료·정리")
SELECT p.uid, c.id AS card_id, c.board_id, COALESCE(b.hash, '')::text AS hash, c.zone_id
FROM processes p
LEFT JOIN cards c ON c.process_uid = p.uid
LEFT JOIN boards b ON b.id = c.board_id
WHERE p.status IN ('COMPLETED', 'FAILED', 'DROPPED')
  AND COALESCE(p.finished_at, p.updated_at, p.created_at) <
      CASE WHEN c.id IS NULL THEN sqlc.arg(bare_before)::timestamptz ELSE sqlc.arg(carded_before)::timestamptz END;

-- name: DeleteProcesses :exec
DELETE FROM processes WHERE uid = ANY(sqlc.arg(uids)::text[]);

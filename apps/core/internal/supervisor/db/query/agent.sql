-- 에이전트(터미널 간 통신) — REF-agent-mcp.md. 판정은 router/agentAuth.go 한 곳

-- name: SetCardAgentAccess :one
UPDATE cards SET agent_access = sqlc.arg(access), rev = rev + 1, updated_at = NOW()
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: MarkCardAgentOpened :one
-- 에이전트가 연 카드: 일을 시키려고 연 것이라 쓰기로 시작한다
UPDATE cards SET agent_opener = sqlc.arg(opener)::text, agent_access = 'write', name = sqlc.narg(name), rev = rev + 1, updated_at = NOW()
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: GetAgentTerm :one
-- 터미널 하나의 판정 재료. shared = 주인 말고 조작(20) 이상인 사람이 있는 구역 위에 놓임
SELECT sqlc.embed(p), sqlc.embed(c), b.hash AS board_hash, b.owner_user_id AS board_owner, COALESCE(n.name, '')::text AS node_name,
    EXISTS (SELECT 1 FROM zone_members m WHERE m.zone_id = c.zone_id AND m.user_id <> p.owner_user_id AND m.level >= 20)::boolean AS shared
FROM processes p
JOIN cards c ON c.process_uid = p.uid
JOIN boards b ON b.id = c.board_id
LEFT JOIN nodes n ON n.id = p.node_id
WHERE p.uid = sqlc.arg(uid);

-- name: ListAgentTerms :many
-- 같은 탁자의 살아 있는 터미널(그 주인 것만)
SELECT sqlc.embed(p), sqlc.embed(c), COALESCE(n.name, '')::text AS node_name
FROM cards c
JOIN processes p ON p.uid = c.process_uid
LEFT JOIN nodes n ON n.id = p.node_id
WHERE c.board_id = sqlc.arg(board_id) AND p.owner_user_id = sqlc.arg(owner_user_id) AND p.status IN ('PENDING', 'PROCESS')
ORDER BY c.id;

-- name: CountAgentOpened :one
-- 그 터미널이 열어서 아직 살아 있는 터미널 수(한도 판정)
SELECT count(*) FROM cards c JOIN processes p ON p.uid = c.process_uid
WHERE c.agent_opener = sqlc.arg(opener)::text AND p.status IN ('PENDING', 'PROCESS');

-- name: TaintAgentTerm :exec
UPDATE processes SET agent_tainted = TRUE WHERE uid = sqlc.arg(uid);

-- name: JoinAgentTerm :execrows
UPDATE processes SET agent_joined = TRUE WHERE uid = sqlc.arg(uid) AND status IN ('PENDING', 'PROCESS');

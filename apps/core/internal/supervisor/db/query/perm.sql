-- 판정 쿼리. 단계 계산은 node_permission/process_permission 함수만 호출한다(본문 = 00004_zone_share.sql, 카드로 판정).
-- 단계 값: 0 접근 없음 / 10 보기 / 20 조작 / 30 편집 / 40 소유자 → 비교는 항상 >=.

-- name: NodePermission :one
SELECT node_permission(sqlc.arg(user_id), sqlc.arg(node_id))::smallint AS permission;

-- name: ProcessPermission :one
-- process 없음 = NULL → 0으로.
SELECT COALESCE(process_permission(sqlc.arg(user_id), sqlc.arg(uid)), 0)::smallint AS permission;

-- name: ListVisibleLiveProcesses :many
-- 소켓 연결 때 구독 대상 = 내가 볼 수 있는 살아 있는 process.
SELECT sqlc.embed(p), process_permission(sqlc.arg(user_id), p.uid)::smallint AS permission
FROM processes p
WHERE p.status IN ('PENDING','PROCESS')
  AND process_permission(sqlc.arg(user_id), p.uid) > 0
ORDER BY p.created_at ASC;

-- name: ListVisibleProcessesByUids :many
-- 요청한 uid만, 상태 무관. 볼 수 없는 것·없는 uid는 빠짐.
SELECT sqlc.embed(p), process_permission(sqlc.arg(user_id), p.uid)::smallint AS permission
FROM processes p
WHERE p.uid = ANY(sqlc.arg(uids)::text[])
  AND process_permission(sqlc.arg(user_id), p.uid) > 0
ORDER BY p.created_at ASC;

-- name: ListProcessViewers :many
-- 볼 수 있는 계정 전부 = 주인 + 그 process의 터미널 카드가 놓인 구역의 사람(단계 포함)
SELECT p.owner_user_id::bigint AS user_id, 40::smallint AS permission
FROM processes p
WHERE p.uid = sqlc.arg(uid)
UNION
SELECT m.user_id::bigint AS user_id, MAX(m.level)::smallint AS permission
FROM cards c
JOIN zone_members m ON m.zone_id = c.zone_id
JOIN processes p ON p.uid = c.process_uid
WHERE c.process_uid = sqlc.arg(uid) AND m.user_id <> p.owner_user_id
GROUP BY m.user_id;

-- name: ListProcessPermissionMatrix :many
-- 계정 배열 × uid 배열의 단계. 없는 uid = 0.
SELECT u.user_id::bigint AS user_id, p.uid::text AS uid,
       COALESCE(process_permission(u.user_id, p.uid), 0)::smallint AS permission
FROM unnest(sqlc.arg(user_ids)::bigint[]) AS u(user_id)
CROSS JOIN unnest(sqlc.arg(uids)::text[]) AS p(uid);

-- name: ListNodePermissionMatrix :many
-- 계정 배열 × 노드 배열의 단계. 없는 노드 = 0.
SELECT u.user_id::bigint AS user_id, n.node_id::bigint AS node_id,
       COALESCE(node_permission(u.user_id, n.node_id), 0)::smallint AS permission
FROM unnest(sqlc.arg(user_ids)::bigint[]) AS u(user_id)
CROSS JOIN unnest(sqlc.arg(node_ids)::bigint[]) AS n(node_id);

-- name: ListChildrenVisible :many
-- 한 폴더의 자식 + 각 자식의 단계(0이면 제외). 자식 단계는 부모보다 높을 수 있다(그 자식이 뿌리인 카드가 더 높은 단계의 구역에 있을 때)
SELECT sqlc.embed(n), node_permission(sqlc.arg(user_id), n.id)::smallint AS permission
FROM nodes n
WHERE n.parent_id = sqlc.arg(parent_id)::bigint
  AND node_permission(sqlc.arg(user_id), n.id) > 0
ORDER BY n.ord, n.name, n.id;

-- name: ListVisibleRunsInFolder :many
-- 폴더의 직접 자식 스크립트에서 실행된 process 중 내가 볼 수 있는 것: 살아 있거나, 끝났어도 카드가 남은 것.
-- card_id·board_hash = 그 카드가 놓인 곳(없으면 NULL·''), hidden = 내가 치웠나.
SELECT p.uid, p.node_id, p.status, process_permission(sqlc.arg(user_id), p.uid)::smallint AS permission,
       p.started_by, COALESCE(u.nickname, '')::text AS started_by_nickname,
       (p.kill_requested_at IS NOT NULL)::boolean AS terminating, p.kill_forced, n.name, p.cmd, p.cwd, p.args,
       c.id AS card_id, COALESCE(b.hash, '')::text AS board_hash,
       EXISTS (SELECT 1 FROM card_hides h WHERE h.card_id = c.id AND h.user_id = sqlc.arg(user_id))::boolean AS hidden
FROM processes p
JOIN nodes n ON n.id = p.node_id
LEFT JOIN users u ON u.id = p.started_by
LEFT JOIN cards c ON c.process_uid = p.uid
LEFT JOIN boards b ON b.id = c.board_id
WHERE n.parent_id IS NOT DISTINCT FROM sqlc.narg(folder_id)::bigint -- NULL = 루트
  AND n.kind = 'SCRIPT'
  AND (p.status IN ('PENDING','PROCESS') OR c.id IS NOT NULL)
  AND process_permission(sqlc.arg(user_id), p.uid) > 0
ORDER BY p.created_at ASC;

-- name: ListVisibleRunsInSubtree :many
-- 폴더와 그 하위 전체 스크립트의 process(살아 있거나 카드가 남은 것). folder_id NULL = 볼 수 있는 process 전부. 장비 실행(node_id NULL)은 dir_node_id가 하위면.
WITH RECURSIVE sub AS (
    SELECT id FROM nodes WHERE id = sqlc.narg(folder_id)::bigint
    UNION ALL
    SELECT c.id FROM nodes c JOIN sub ON c.parent_id = sub.id
)
SELECT p.uid, p.node_id, p.status, process_permission(sqlc.arg(user_id), p.uid)::smallint AS permission,
       p.started_by, COALESCE(u.nickname, '')::text AS started_by_nickname,
       (p.kill_requested_at IS NOT NULL)::boolean AS terminating, p.kill_forced, COALESCE(n.name, '')::text AS name, p.cmd, p.cwd, p.args,
       c.id AS card_id, COALESCE(b.hash, '')::text AS board_hash,
       EXISTS (SELECT 1 FROM card_hides h WHERE h.card_id = c.id AND h.user_id = sqlc.arg(user_id))::boolean AS hidden
FROM processes p
LEFT JOIN nodes n ON n.id = p.node_id
LEFT JOIN users u ON u.id = p.started_by
LEFT JOIN cards c ON c.process_uid = p.uid
LEFT JOIN boards b ON b.id = c.board_id
WHERE (sqlc.narg(folder_id)::bigint IS NULL OR p.node_id IN (SELECT id FROM sub) OR p.dir_node_id IN (SELECT id FROM sub))
  AND (n.kind = 'SCRIPT' OR p.node_id IS NULL)
  AND (p.status IN ('PENDING','PROCESS') OR c.id IS NOT NULL)
  AND process_permission(sqlc.arg(user_id), p.uid) > 0
ORDER BY p.created_at ASC;

-- name: ListVisibleRunsOnDevice :many
-- 그 장비(main_key, 인스턴스 전부)의 process(살아 있거나 카드가 남은 것). 서브키는 마지막 '#' 뒤(splitInstanceKey와 같게).
SELECT p.uid, p.node_id, p.status, process_permission(sqlc.arg(user_id), p.uid)::smallint AS permission,
       p.started_by, COALESCE(u.nickname, '')::text AS started_by_nickname,
       (p.kill_requested_at IS NOT NULL)::boolean AS terminating, p.kill_forced, COALESCE(n.name, '')::text AS name, p.cmd, p.cwd, p.args,
       c.id AS card_id, COALESCE(b.hash, '')::text AS board_hash,
       EXISTS (SELECT 1 FROM card_hides h WHERE h.card_id = c.id AND h.user_id = sqlc.arg(user_id))::boolean AS hidden
FROM processes p
LEFT JOIN nodes n ON n.id = p.node_id
LEFT JOIN users u ON u.id = p.started_by
LEFT JOIN cards c ON c.process_uid = p.uid
LEFT JOIN boards b ON b.id = c.board_id
WHERE regexp_replace(p.device_key, '#[^#]*$', '') = sqlc.arg(main_key)::text
  AND (n.kind = 'SCRIPT' OR p.node_id IS NULL)
  AND (p.status IN ('PENDING','PROCESS') OR c.id IS NOT NULL)
  AND process_permission(sqlc.arg(user_id), p.uid) > 0
ORDER BY p.created_at ASC;

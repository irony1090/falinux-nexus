-- 탁자(boards) — REF-react-rework-s1.md. 인가(주인 판정)는 핸들러가 한다
-- 잠금 순서: 탁자 행 -> 카드 행 -> 노드 행. 카드 넣기(자리 계산)·닫기·맨 앞으로·카드 안 이동·노드 삭제는 탁자 행을 먼저 잠근다

-- name: ListBoards :many
SELECT * FROM boards
WHERE owner_user_id = $1
ORDER BY ord, id;

-- name: GetBoard :one
SELECT * FROM boards
WHERE id = $1;

-- name: GetBoardByHash :one
SELECT * FROM boards
WHERE hash = $1;

-- name: LockBoard :one
-- 그 탁자의 카드 넣기·닫기·맨 앞으로를 한 줄로 세운다
SELECT * FROM boards
WHERE id = $1
FOR UPDATE;

-- name: LockBoardsOfOwner :many
-- 그 계정의 탁자 행을 전부 잠근다(노드 삭제 = 여러 탁자의 카드가 같이 사라짐). 늘 id 순서라 둘이 동시에 잠가도 안 엉킨다
SELECT id FROM boards
WHERE owner_user_id = $1
ORDER BY id
FOR UPDATE;

-- name: LockBoards :many
-- 탁자 여럿을 잠근다(탁자 지우기 = 그 탁자 + 기본 탁자, 끝난 process 삭제). 둘 이상을 잠글 때는 늘 이 쿼리로(id 순서)
SELECT id FROM boards
WHERE id = ANY(sqlc.arg(ids)::bigint[])
ORDER BY id
FOR UPDATE;

-- name: GetDefaultBoard :one
SELECT * FROM boards
WHERE owner_user_id = $1 AND is_default;

-- name: CreateBoard :one
INSERT INTO boards (owner_user_id, hash, name, ord, is_default)
VALUES ($1, $2, $3, $4, false)
RETURNING *;

-- name: CreateDefaultBoard :one
-- 동시에 두 요청이 와도 하나만 만들어진다(못 만든 쪽 = 행 없음 -> 다시 읽음)
INSERT INTO boards (owner_user_id, hash, name, ord, is_default)
VALUES ($1, $2, '', 0, true)
ON CONFLICT (owner_user_id) WHERE is_default DO NOTHING
RETURNING *;

-- name: MaxBoardOrd :one
SELECT COALESCE(MAX(ord), 0)::int FROM boards
WHERE owner_user_id = $1;

-- name: RenameBoard :one
UPDATE boards SET name = $2, updated_at = NOW()
WHERE id = $1
RETURNING *;

-- name: SetBoardOrd :exec
UPDATE boards SET ord = $3, updated_at = NOW()
WHERE owner_user_id = $1 AND hash = $2;

-- name: DeleteBoard :exec
DELETE FROM boards
WHERE id = $1;

-- name: ListZones :many
SELECT * FROM zones
WHERE board_id = $1
ORDER BY id;

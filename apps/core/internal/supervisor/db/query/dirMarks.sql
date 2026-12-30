-- 장비 디렉토리 경로 북마크 — REF-dir-marks.md. 판정 = 주인(user_id)만, 남의 id는 행 없음 = 404

-- name: ListDirMarks :many
SELECT * FROM dir_marks WHERE user_id = $1 AND main_key = $2 ORDER BY id;

-- name: LockDirMarks :exec
-- 같은 계정의 추가를 한 건씩(커밋까지) — 개수 한도를 동시에 넘지 않게
SELECT pg_advisory_xact_lock(hashtext('dir_marks'), (sqlc.arg(user_id)::bigint % 2147483647)::int);

-- name: CountDirMarks :one
SELECT COUNT(*) FROM dir_marks WHERE user_id = $1 AND main_key = $2;

-- name: AddDirMark :exec
-- 이미 있으면 그대로(이름도 유지)
INSERT INTO dir_marks (user_id, main_key, path) VALUES ($1, $2, $3)
ON CONFLICT DO NOTHING;

-- name: RenameDirMark :one
UPDATE dir_marks SET name = $3 WHERE id = $1 AND user_id = $2 RETURNING *;

-- name: DeleteDirMark :one
DELETE FROM dir_marks WHERE id = $1 AND user_id = $2 RETURNING *;

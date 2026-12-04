-- name: LockUserCreate :exec
-- 가입 직렬화(트랜잭션 끝에 풀림) — 첫 회원 = 관리자 판정이 동시 가입에 두 번 걸리지 않게(회원-Q5(관리자 판정))
SELECT pg_advisory_xact_lock(hashtext('users_create'));

-- name: CountUsers :one
-- 손님은 안 셈(초대-1(손님 = users 행))
SELECT COUNT(*) FROM users WHERE NOT is_guest;

-- name: UpdateUserPassword :exec
-- 옛 sha256 -> bcrypt 다시 저장(회원-Q9(bcrypt 전환)) · 비밀번호 변경·재설정(세션-4(비밀번호 API))
UPDATE users SET password = $2 WHERE id = $1;

-- name: UpdateUserIdentification :exec
UPDATE users SET identification = $2, updated_at = NOW() WHERE id = $1;

-- name: UpdateUserNickname :exec
UPDATE users SET nickname = $2, updated_at = NOW() WHERE id = $1;

-- name: IdentificationTaken :one
-- 대소문자 무시(uq_users_identification과 같은 기준)
SELECT EXISTS (SELECT 1 FROM users WHERE identification <> '' AND lower(identification) = lower(@identification::text));

-- name: NicknameTaken :one
SELECT EXISTS (SELECT 1 FROM users WHERE lower(nickname) = lower(@nickname::text));

-- name: ListUsersWithDevices :many
-- 관리자 페이지 — 회원과 등록한 장비 이름 수
SELECT u.id, u.identification, u.nickname, u.perms, u.worker_limit, u.created_at, u.suspended_at,
       (SELECT COUNT(*) FROM devices d WHERE d.owner_user_id = u.id)::int AS device_count
FROM users u
WHERE NOT u.is_guest
ORDER BY u.id;

-- name: UpdateUserMember :one
-- 관리자 페이지 — 상한·권한
UPDATE users SET worker_limit = $2, perms = @perms::text[], updated_at = NOW()
WHERE id = $1
RETURNING *;

-- name: GetUser :one
SELECT * FROM users WHERE id = $1;

-- name: GetUserByIdentification :one
-- 대소문자 무시, '' = 아이디 없음은 찾지 않음
SELECT * FROM users WHERE identification <> '' AND lower(identification) = lower(@identification::text);

-- name: ListUserNicknames :many
SELECT id, nickname FROM users WHERE id = ANY(@ids::bigint[]);

-- name: ListSuspendedUserIDs :many
SELECT id FROM users WHERE suspended_at IS NOT NULL;

-- name: SetUserSuspended :one
UPDATE users SET suspended_at = CASE WHEN @suspend::bool THEN NOW() ELSE NULL END, updated_at = NOW()
WHERE id = $1
RETURNING *;

-- name: CountActiveProcessesOfUser :one
-- 회원 삭제 전 — 소유했거나 실행한 process 중 살아 있는 것
SELECT COUNT(*) FROM processes
WHERE (owner_user_id = $1 OR started_by = $1) AND status IN ('PENDING', 'PROCESS');

-- name: DeleteProcessesOfUser :exec
DELETE FROM processes WHERE owner_user_id = $1 OR started_by = $1;

-- name: ReassignNodeCreatedBy :exec
-- 남의 폴더에 이 회원이 만든 노드는 남기고 만든 사람을 노드 주인으로(created_by NOT NULL)
UPDATE nodes SET created_by = owner_user_id WHERE created_by = $1 AND owner_user_id <> $1;

-- name: DeleteNodesOfUser :exec
DELETE FROM nodes WHERE owner_user_id = $1;

-- name: DeleteUser :execrows
-- devices·공유·타일 트리는 CASCADE
DELETE FROM users WHERE id = $1;

-- name: GetUserByNickname :one
-- 구역에 넣을 사람을 닉네임으로 찾음(대소문자 무시, 정확히 일치 — 앞부분 검색은 계정 목록이 드러나 안 함)
-- 손님은 안 찾음(초대 링크로만 듦, 초대-5)
SELECT id, nickname FROM users
WHERE lower(nickname) = lower(sqlc.arg(nickname)::text) AND NOT is_guest;

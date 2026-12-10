-- 이메일 인증·비밀번호 찾기 — REF-email.md 메일-1(DB)

-- name: CreateUserWithEmail :one
INSERT INTO users (identification, password, nickname, perms, email, signup_expires_at)
VALUES ($1, $2, $3, @perms::text[], @email::text, sqlc.narg(signup_expires_at)::timestamptz)
RETURNING *;

-- name: EmailTaken :one
-- 대소문자 무시(uq_users_email과 같은 기준), except_id = 자기 계정 제외(없으면 0)
SELECT EXISTS (SELECT 1 FROM users WHERE email <> '' AND lower(email) = lower(@email::text) AND id <> @except_id::bigint);

-- name: GetUserByVerifiedEmail :one
-- 찾기 메일 대상 — 인증된 주소만
SELECT * FROM users
WHERE email <> '' AND lower(email) = lower(@email::text) AND email_verified_at IS NOT NULL AND signup_expires_at IS NULL;

-- name: SetUserEmailVerified :one
-- 인증 완료 — 주소 확정 + 새 가입 대기 해제
UPDATE users SET email = @email::text, email_verified_at = NOW(), signup_expires_at = NULL, updated_at = NOW()
WHERE id = $1
RETURNING *;

-- name: PutEmailToken :exec
-- 새 번호 — 같은 종류의 옛 번호를 덮는다(틀린 횟수도 0부터)
INSERT INTO email_tokens (user_id, kind, code_hash, email, expires_at) VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (user_id, kind) DO UPDATE
SET code_hash = EXCLUDED.code_hash, email = EXCLUDED.email, expires_at = EXCLUDED.expires_at, attempts = 0, created_at = NOW();

-- name: LockUserForCode :one
-- 번호 시도 직렬화 — 같은 회원의 동시 시도가 횟수 제한을 넘지 못하게
SELECT id FROM users WHERE id = $1 FOR NO KEY UPDATE;

-- name: CountEmailAttempts :one
SELECT COUNT(*) FROM email_attempts WHERE user_id = $1 AND created_at > NOW() - INTERVAL '24 hours';

-- name: BumpEmailToken :one
-- 시도 +1. 없음·만료·횟수를 다 씀 = 행 없음
UPDATE email_tokens SET attempts = attempts + 1
WHERE user_id = $1 AND kind = $2 AND attempts < @max_tries::int AND expires_at > NOW()
RETURNING *;

-- name: AddEmailAttempt :one
INSERT INTO email_attempts (user_id) VALUES ($1) RETURNING id;

-- name: DeleteEmailAttempt :exec
DELETE FROM email_attempts WHERE id = $1;

-- name: DeleteOldEmailAttempts :exec
DELETE FROM email_attempts WHERE created_at < NOW() - INTERVAL '24 hours';

-- name: TakeEmailToken :execrows
-- 1회용 — 맞은 번호를 지운다. 0 = 그 사이 다른 요청이 썼거나 새 번호로 바뀜
DELETE FROM email_tokens WHERE user_id = $1 AND kind = $2 AND code_hash = $3;

-- name: DeleteEmailTokensOfUser :exec
DELETE FROM email_tokens WHERE user_id = $1 AND kind = $2;

-- name: DeleteExpiredEmailTokens :exec
DELETE FROM email_tokens WHERE expires_at < NOW();

-- name: DeleteExpiredSignups :many
-- 24시간 안에 인증 안 한 새 가입(메일-Q6). 로그인한 적이 없어 노드·process가 없다
DELETE FROM users WHERE signup_expires_at IS NOT NULL AND signup_expires_at < NOW() RETURNING id;

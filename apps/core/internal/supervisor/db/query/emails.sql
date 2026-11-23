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

-- name: CreateEmailToken :exec
INSERT INTO email_tokens (token_hash, user_id, kind, email, expires_at) VALUES ($1, $2, $3, $4, $5);

-- name: TakeEmailToken :one
-- 1회용 — 찾으면서 지운다. 만료된 건 안 돌려줌(지우는 건 sweep)
DELETE FROM email_tokens WHERE token_hash = $1 AND kind = $2 AND expires_at > NOW() RETURNING *;

-- name: DeleteEmailTokensOfUser :exec
DELETE FROM email_tokens WHERE user_id = $1 AND kind = $2;

-- name: DeleteExpiredEmailTokens :exec
DELETE FROM email_tokens WHERE expires_at < NOW();

-- name: DeleteExpiredSignups :many
-- 24시간 안에 인증 안 한 새 가입(메일-Q6). 로그인한 적이 없어 노드·process가 없다
DELETE FROM users WHERE signup_expires_at IS NOT NULL AND signup_expires_at < NOW() RETURNING id;

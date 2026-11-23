-- supervisor(PostgreSQL) — 이메일 인증·비밀번호 찾기 → REF-email.md 메일-1(DB)

-- +goose Up
-- email = 인증된 주소, 또는 새 가입 미인증(signup_expires_at 있음)의 주소. '' = 없음. 바꾸는 중인 새 주소는 email_tokens.email에만
ALTER TABLE users ADD COLUMN email VARCHAR(254) NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN email_verified_at TIMESTAMPTZ NULL;
-- 값 있음 = 새 가입 미인증: 로그인 거절, 지나면 계정 삭제(메일-Q1·Q6). 기존 회원·첫 관리자 = NULL
ALTER TABLE users ADD COLUMN signup_expires_at TIMESTAMPTZ NULL;
CREATE UNIQUE INDEX uq_users_email ON users (lower(email)) WHERE email <> '';

-- 메일 링크 토큰 — 원문은 메일에만, DB엔 sha256 hex. 쓰면 지운다(1회용)
CREATE TABLE email_tokens (
    token_hash  TEXT         PRIMARY KEY,
    user_id     BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind        TEXT         NOT NULL CHECK (kind IN ('verify', 'reset')),
    email       VARCHAR(254) NOT NULL, -- verify = 인증할 주소(가입·변경), reset = 보낸 주소
    expires_at  TIMESTAMPTZ  NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_email_tokens_user ON email_tokens(user_id, kind);

-- +goose Down
DROP TABLE email_tokens;
DROP INDEX uq_users_email;
ALTER TABLE users DROP COLUMN signup_expires_at;
ALTER TABLE users DROP COLUMN email_verified_at;
ALTER TABLE users DROP COLUMN email;

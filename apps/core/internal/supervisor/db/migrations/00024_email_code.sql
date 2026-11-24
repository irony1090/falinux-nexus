-- supervisor(PostgreSQL) — 메일 링크 토큰 -> 6자리 인증번호 → REF-email-pin.md 핀-2(DB·서버)

-- +goose Up
-- 옛 행 = 보낸 링크 — 버린다(새 번호를 받으면 됨). 6자리는 회원끼리 겹치므로 기본 키 = 회원 + 종류(마지막에 보낸 번호 하나만 유효)
DROP TABLE email_tokens;
CREATE TABLE email_tokens (
    user_id     BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind        TEXT         NOT NULL CHECK (kind IN ('verify', 'reset')),
    code_hash   TEXT         NOT NULL, -- HMAC-SHA256 hex(KEY_SECRET) — 6자리는 그냥 해시면 금방 대조된다
    email       VARCHAR(254) NOT NULL, -- verify = 인증할 주소(가입·변경), reset = 보낸 주소
    attempts    INT          NOT NULL DEFAULT 0,
    expires_at  TIMESTAMPTZ  NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, kind)
);

-- 번호 시도 하나 = 한 행(맞으면 지움). 계정당 24시간 수 제한, 인증·재설정 합쳐서(서버-Q1(세는 범위)·서버-Q2(보관 위치))
CREATE TABLE email_attempts (
    id          BIGSERIAL    PRIMARY KEY,
    user_id     BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_email_attempts_user ON email_attempts(user_id, created_at);

-- +goose Down
DROP TABLE email_attempts;
DROP TABLE email_tokens;
CREATE TABLE email_tokens (
    token_hash  TEXT         PRIMARY KEY,
    user_id     BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind        TEXT         NOT NULL CHECK (kind IN ('verify', 'reset')),
    email       VARCHAR(254) NOT NULL,
    expires_at  TIMESTAMPTZ  NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_email_tokens_user ON email_tokens(user_id, kind);

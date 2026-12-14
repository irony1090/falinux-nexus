-- GE(전역 환경 변수) — 관리자가 정하는 모든 회원 셸의 환경 변수 + 서버 값(NEXUS_PUSH_URL·_GUIDE) 직접 값. REF-global-env.md
-- 서버 값 이름의 행 = 직접 값(없으면 자동). 그 밖의 행 = 관리자 변수(프리셋보다 약함, GE-4)

-- +goose Up
CREATE TABLE global_env (
    id         BIGSERIAL   PRIMARY KEY,
    name       TEXT        NOT NULL CHECK (name ~ '^[A-Za-z_][A-Za-z0-9_]{0,127}$'),
    value      TEXT        NOT NULL CHECK (octet_length(value) <= 4096),
    enabled    BOOLEAN     NOT NULL DEFAULT TRUE,
    updated_by BIGINT      NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- 대소문자만 다른 이름 금지(Windows env는 대소문자 무시, env_vars와 같음)
CREATE UNIQUE INDEX uq_global_env_name ON global_env (upper(name));

-- +goose Down
DROP TABLE global_env;

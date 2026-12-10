-- shell 환경 변수 프리셋 — 실행한 사람의 기본(또는 고른) 프리셋을 새 shell에 넣음. REF-user-env.md
-- 값은 process 행(processes.env)에 옮기지 않는다: 그 행은 터미널을 보는 방문자에게도 응답으로 나감

-- +goose Up
CREATE TABLE env_presets (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
    is_default BOOLEAN     NOT NULL DEFAULT FALSE,
    sort       INT         NOT NULL, -- 작을수록 위 = 이김(E6(이름 겹침))
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, name)
);
CREATE INDEX idx_env_presets_user ON env_presets (user_id, sort);

CREATE TABLE env_vars (
    id         BIGSERIAL PRIMARY KEY,
    preset_id  BIGINT      NOT NULL REFERENCES env_presets(id) ON DELETE CASCADE,
    name       TEXT        NOT NULL CHECK (name ~ '^[A-Za-z_][A-Za-z0-9_]{0,127}$'),
    value      TEXT        NOT NULL CHECK (octet_length(value) <= 4096),
    enabled    BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- 같은 프리셋 안에서 대소문자만 다른 이름 금지(Windows env는 대소문자 무시)
CREATE UNIQUE INDEX uq_env_vars_name ON env_vars (preset_id, upper(name));

-- +goose Down
DROP TABLE env_vars;
DROP TABLE env_presets;

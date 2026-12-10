-- 웹 푸시 알림 — 송신 키 + 수신 공개키로 보내고 서버가 구역 관계를 판정. REF-web-push.md · 약속 = REF-web-push-api.md

-- +goose Up
-- 수신 공개키(사람마다 하나, 공개해도 되는 식별자)와 전체 수신 여부. 기본값이 volatile이라 기존 행도 행마다 다른 값으로 채워진다
ALTER TABLE users
    ADD COLUMN push_key TEXT    NOT NULL DEFAULT ('nxp_' || replace(gen_random_uuid()::text, '-', '')),
    ADD COLUMN push_on  BOOLEAN NOT NULL DEFAULT true;
CREATE UNIQUE INDEX uq_users_push_key ON users(push_key);

-- 송신 키: 해시만 보관(만들 때 한 번 보임)
CREATE TABLE push_send_keys (
    id           BIGSERIAL   PRIMARY KEY,
    user_id      BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
    key_hash     TEXT        NOT NULL UNIQUE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ NULL
);
CREATE INDEX idx_push_send_keys_user ON push_send_keys(user_id, id);

-- 구독 = 기기 하나의 브라우저 프로필 하나.
-- 재발 방지(N5(구독 주인)): session_id가 세션 행에 CASCADE로 묶여 있어 로그아웃·만료·다른 기기에서 끊기 중 무엇으로 세션이 지워져도 구독이 같이 지워진다.
-- 이 참조를 풀면 로그아웃한 브라우저에 앞 사람의 알림이 계속 간다
CREATE TABLE push_subscriptions (
    id         BIGSERIAL   PRIMARY KEY,
    user_id    BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    session_id TEXT        NOT NULL REFERENCES user_sessions(id) ON DELETE CASCADE,
    endpoint   TEXT        NOT NULL UNIQUE CHECK (char_length(endpoint) <= 2048),
    p256dh     TEXT        NOT NULL,
    auth       TEXT        NOT NULL,
    user_agent TEXT        NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_push_subscriptions_user ON push_subscriptions(user_id);
CREATE INDEX idx_push_subscriptions_session ON push_subscriptions(session_id);

-- 구역마다 수신 끔(행이 있으면 끔)
CREATE TABLE push_zone_mutes (
    user_id    BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    zone_id    BIGINT      NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, zone_id)
);

-- 받은 알림: 받는 사람마다 1행(내용 복사, W5). 7일 뒤 서버가 지운다
CREATE TABLE push_inbox (
    id          BIGSERIAL   PRIMARY KEY,
    user_id     BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sender_id   BIGINT      NULL REFERENCES users(id) ON DELETE SET NULL,
    sender_name TEXT        NOT NULL,
    title       TEXT        NOT NULL,
    body        TEXT        NOT NULL DEFAULT '',
    link        TEXT        NOT NULL DEFAULT '',
    read_at     TIMESTAMPTZ NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_push_inbox_user ON push_inbox(user_id, id DESC);
CREATE INDEX idx_push_inbox_created ON push_inbox(created_at);

-- push_reach: 그 사람이 닿는 구역(주인의 탁자 구역 전부 + 구역 사람으로 든 구역)
-- +goose StatementBegin
CREATE FUNCTION push_reach(p_user bigint) RETURNS SETOF bigint
    LANGUAGE sql STABLE
    AS $$
    SELECT z.id FROM zones z JOIN boards b ON b.id = z.board_id WHERE b.owner_user_id = p_user
    UNION
    SELECT m.zone_id FROM zone_members m WHERE m.user_id = p_user
$$;
-- +goose StatementEnd

-- push_allowed: 보내도 되는지 판정 한 곳(W1). 받는 사람이 전체 수신을 껐으면 거절(본인 것도) / 본인 = 허용 /
-- 둘 다 닿는 구역 중 받는 사람이 끄지 않은 구역이 있으면 허용. 단계(보기·조작·편집)는 안 본다
-- +goose StatementBegin
CREATE FUNCTION push_allowed(p_sender bigint, p_target bigint) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT COALESCE((SELECT u.push_on FROM users u WHERE u.id = p_target), false)
       AND (p_sender = p_target OR EXISTS (
            SELECT 1 FROM push_reach(p_sender) s(zone_id)
            JOIN push_reach(p_target) t(zone_id) ON t.zone_id = s.zone_id
            WHERE NOT EXISTS (SELECT 1 FROM push_zone_mutes pm WHERE pm.user_id = p_target AND pm.zone_id = s.zone_id)
       ))
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION push_allowed(bigint, bigint);
DROP FUNCTION push_reach(bigint);
DROP TABLE push_inbox;
DROP TABLE push_zone_mutes;
DROP TABLE push_subscriptions;
DROP TABLE push_send_keys;
DROP INDEX uq_users_push_key;
ALTER TABLE users DROP COLUMN push_on, DROP COLUMN push_key;

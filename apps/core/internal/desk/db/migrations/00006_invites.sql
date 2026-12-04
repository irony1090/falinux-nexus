-- 초대 링크·손님 — S4(구역·방문자), REF-react-rework-s4.md
-- 손님 = users 행(초대-1(손님 = users 행)). 손님의 구역 행은 invite_id로 링크에 묶여 링크가 지워지면 같이 지워진다(초대-3)

-- +goose Up
ALTER TABLE users ADD COLUMN is_guest BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE zone_invites (
    id          BIGSERIAL   PRIMARY KEY,
    zone_id     BIGINT      NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
    level       SMALLINT    NOT NULL CHECK (level IN (10, 20, 30)),
    allow_guest BOOLEAN     NOT NULL DEFAULT false, -- S4-Q1(회원 전용 링크): 기본 = 회원만
    token_hash  TEXT        NOT NULL UNIQUE,        -- sha256 hex(찾기용)
    token_enc   BYTEA       NOT NULL,               -- 주인이 다시 볼 때(S4-Q3(링크 다시 보기)), 장비 키와 같은 암호화
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_zone_invites_zone ON zone_invites(zone_id);
CREATE INDEX idx_zone_invites_expires ON zone_invites(expires_at);

-- 손님 행만 invite_id가 있음(링크로 들어온 회원은 NULL = 링크가 끝나도 남음, 구역-Q20-3). 손님은 DB에서도 보기(10)를 못 넘는다
ALTER TABLE zone_members
    ADD COLUMN invite_id BIGINT NULL REFERENCES zone_invites(id) ON DELETE CASCADE,
    ADD CONSTRAINT zone_members_guest_view CHECK (invite_id IS NULL OR level = 10);
CREATE INDEX idx_zone_members_invite ON zone_members(invite_id) WHERE invite_id IS NOT NULL;

-- +goose Down
DELETE FROM users WHERE is_guest;
DROP INDEX IF EXISTS idx_zone_members_invite;
ALTER TABLE zone_members DROP CONSTRAINT zone_members_guest_view, DROP COLUMN invite_id;
DROP TABLE zone_invites;
ALTER TABLE users DROP COLUMN is_guest;

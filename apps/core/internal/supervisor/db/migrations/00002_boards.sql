-- 탁자·카드·공유 구역 — S1(탁자 저장), REF-react-rework-s1.md
-- 카드마다 행(서버-1(저장 단위)) + 참조는 열·화면 상태는 state JSONB(서버-2(카드 종류 표)). 종류 검사는 Go(board.Kinds)가 한다

-- +goose Up

CREATE TABLE boards (
    id            BIGSERIAL   PRIMARY KEY,
    owner_user_id BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    hash          TEXT        NOT NULL UNIQUE,         -- 주소용
    name          TEXT        NOT NULL DEFAULT '',
    ord           INT         NOT NULL DEFAULT 0,
    is_default    BOOLEAN     NOT NULL DEFAULT false,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NULL
);
CREATE UNIQUE INDEX uq_boards_default ON boards(owner_user_id) WHERE is_default;
CREATE INDEX idx_boards_owner ON boards(owner_user_id, ord);

-- 공유 구역: S1은 표만(사람·단계·API = S4(구역·방문자))
CREATE TABLE zones (
    id         BIGSERIAL   PRIMARY KEY,
    board_id   BIGINT      NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    name       TEXT        NOT NULL DEFAULT '',
    x          INT         NOT NULL,
    y          INT         NOT NULL,
    w          INT         NOT NULL,
    h          INT         NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NULL,
    CHECK (w > 0 AND h > 0)
);
CREATE INDEX idx_zones_board ON zones(board_id);

CREATE TABLE cards (
    id          BIGSERIAL   PRIMARY KEY,
    board_id    BIGINT      NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    kind        TEXT        NOT NULL,                  -- board.Kinds의 키(DB는 목록을 모름 = 종류 추가에 마이그레이션 불필요)
    parent_id   BIGINT      NULL REFERENCES cards(id) ON DELETE SET NULL,  -- 연 카드. 닫기 API가 부모를 올리고 지움, SET NULL은 안전망
    x           INT         NOT NULL,
    y           INT         NOT NULL,
    w           INT         NOT NULL,
    h           INT         NOT NULL,
    z           BIGINT      NOT NULL,                  -- 앞뒤 순서(탁자에 하나, 약속-Q2(앞뒤 순서도 함께))
    rev         BIGINT      NOT NULL DEFAULT 1,        -- 바뀔 때마다 +1(프론트가 늦게 온 응답을 버림)
    zone_id     BIGINT      NULL REFERENCES zones(id) ON DELETE SET NULL,  -- S3(카드로 판정)에서 채움
    node_id     BIGINT      NULL REFERENCES nodes(id) ON DELETE CASCADE,   -- 노드를 지우면 그 카드도 닫힘
    process_uid TEXT        NULL UNIQUE REFERENCES processes(uid) ON DELETE CASCADE,  -- process 1 : 카드 1
    instance    TEXT        NULL,
    path        TEXT        NULL,
    state       JSONB       NOT NULL DEFAULT '{}',
    created_by  BIGINT      NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (w > 0 AND h > 0)
);
-- 모음-1(탁자마다 하나·못 닫음)
CREATE UNIQUE INDEX uq_cards_root ON cards(board_id) WHERE kind = 'root';
CREATE INDEX idx_cards_board ON cards(board_id);
CREATE INDEX idx_cards_parent ON cards(parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX idx_cards_node ON cards(node_id) WHERE node_id IS NOT NULL;

-- +goose Down
DROP TABLE cards;
DROP TABLE zones;
DROP TABLE boards;

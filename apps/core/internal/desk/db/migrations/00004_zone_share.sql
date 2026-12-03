-- 구역의 사람·단계 + 카드의 공유 뿌리 + 판정 함수 — S3(카드로 판정), REF-react-rework-s3.md
-- 판정 = "그 사람이 닿을 수 있는 카드 중 가장 높은 단계"(S3-Q1(카드 번호 없이 판정)). 한 카드에서의 단계 = 카드가 놓인 구역에서 그 사람의 단계

-- +goose Up
CREATE TABLE zone_members (
    zone_id    BIGINT      NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
    user_id    BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    level      SMALLINT    NOT NULL CHECK (level IN (10, 20, 30)), -- 보기·조작·편집. 주인은 넣지 않는다(늘 40)
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (zone_id, user_id)
);
CREATE INDEX idx_zone_members_user ON zone_members(user_id);

-- 공유 뿌리(구역-14(공유 뿌리는 주인 기준)): 폴더 카드 = root_node_id(NULL = 루트 목록 = 공유 안 함), 장비·이미지·영상 카드 = root_path
ALTER TABLE cards
    ADD COLUMN root_node_id BIGINT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    ADD COLUMN root_path    TEXT   NULL;
UPDATE cards SET root_node_id = node_id WHERE instance IS NULL AND process_uid IS NULL;
UPDATE cards SET root_path = path WHERE instance IS NOT NULL;
CREATE INDEX idx_cards_root_node ON cards(root_node_id) WHERE root_node_id IS NOT NULL;
CREATE INDEX idx_cards_zone ON cards(zone_id) WHERE zone_id IS NOT NULL;

-- node_under: p_node가 p_root이거나 그 아래인지
-- +goose StatementBegin
CREATE FUNCTION node_under(p_node bigint, p_root bigint) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    WITH RECURSIVE up(id, parent_id, depth) AS (
        SELECT n.id, n.parent_id, 0 FROM nodes n WHERE n.id = p_node
      UNION ALL
        SELECT n.id, n.parent_id, up.depth + 1 FROM nodes n JOIN up ON n.id = up.parent_id
        WHERE up.depth < 64
    )
    SELECT EXISTS (SELECT 1 FROM up WHERE up.id = p_root)
$$;
-- +goose StatementEnd

-- node_permission: 주인 40 / 그 노드나 조상이 뿌리인 폴더 카드가 내가 든 구역 위에 있으면 그 구역 단계 중 가장 높은 것 / 그 밖 0
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION node_permission(p_user bigint, p_node bigint) RETURNS smallint
    LANGUAGE sql STABLE
    AS $$
    SELECT (CASE
        WHEN (SELECT n.owner_user_id FROM nodes n WHERE n.id = p_node) = p_user THEN 40
        ELSE COALESCE((
            WITH RECURSIVE up(id, parent_id, depth) AS (
                SELECT n.id, n.parent_id, 0 FROM nodes n WHERE n.id = p_node
              UNION ALL
                SELECT n.id, n.parent_id, up.depth + 1 FROM nodes n JOIN up ON n.id = up.parent_id
                WHERE up.depth < 64
            )
            SELECT MAX(m.level)
            FROM up
            JOIN cards c ON c.root_node_id = up.id
            JOIN zone_members m ON m.zone_id = c.zone_id AND m.user_id = p_user
        ), 0)
    END)::smallint
$$;
-- +goose StatementEnd

-- process_permission: 주인 40 / 그 process의 터미널 카드가 내가 든 구역 위에 있으면 그 구역 단계 / 그 밖 0.
-- 노드로는 안 본다 — 구역 밖에서 실행한 process는 방문자에게 안 보인다(서버-5(공유 판정))
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION process_permission(p_user bigint, p_uid text) RETURNS smallint
    LANGUAGE sql STABLE
    AS $$
    SELECT (CASE
        WHEN p.owner_user_id = p_user THEN 40
        ELSE COALESCE((
            SELECT MAX(m.level)
            FROM cards c
            JOIN zone_members m ON m.zone_id = c.zone_id AND m.user_id = p_user
            WHERE c.process_uid = p.uid
        ), 0)
    END)::smallint
    FROM processes p
    WHERE p.uid = p_uid
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION process_permission(p_user bigint, p_uid text) RETURNS smallint
    LANGUAGE sql STABLE
    AS $$
    SELECT (CASE
        WHEN p.owner_user_id = p_user THEN 40
        WHEN p.node_id IS NOT NULL THEN node_permission(p_user, p.node_id)
        ELSE 0
    END)::smallint
    FROM processes p
    WHERE p.uid = p_uid
$$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION node_permission(p_user bigint, p_node bigint) RETURNS smallint
    LANGUAGE sql STABLE
    AS $$
    SELECT (CASE
        WHEN (SELECT n.owner_user_id FROM nodes n WHERE n.id = p_node) = p_user THEN 40
        ELSE 0
    END)::smallint
$$;
-- +goose StatementEnd
DROP FUNCTION IF EXISTS node_under(bigint, bigint);
DROP INDEX IF EXISTS idx_cards_zone;
DROP INDEX IF EXISTS idx_cards_root_node;
ALTER TABLE cards DROP COLUMN root_path, DROP COLUMN root_node_id;
DROP TABLE zone_members;

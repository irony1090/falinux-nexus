-- 에이전트(다른 터미널의 AI)가 이 터미널 카드를 어디까지 만질 수 있나 — 카드마다 값 하나. REF-agent-mcp.md

-- +goose Up
ALTER TABLE cards
    ADD COLUMN agent_access TEXT    NOT NULL DEFAULT 'read' CHECK (agent_access IN ('block', 'read', 'write')),
    ADD COLUMN agent_opener TEXT; -- 이 카드를 연 터미널(process uid). NULL = 사람이 엶

-- 한 번 켜지면 안 꺼진다: agent_tainted = 주인 아닌 사람이 입력함(토큰을 봤을 수 있음 -> 도구 끔), agent_joined = 그 안의 AI가 도구에 붙은 적 있음
ALTER TABLE processes
    ADD COLUMN agent_tainted BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN agent_joined  BOOLEAN NOT NULL DEFAULT FALSE;

-- +goose Down
ALTER TABLE processes DROP COLUMN agent_joined, DROP COLUMN agent_tainted;
ALTER TABLE cards DROP COLUMN agent_opener, DROP COLUMN agent_access;

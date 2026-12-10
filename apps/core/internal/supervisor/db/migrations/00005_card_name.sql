-- 카드 이름(별칭) — 탁자 주인이 붙임, NULL = 종류의 자동 제목. REF-react-rework-s1.md "카드 이름"

-- +goose Up
ALTER TABLE cards ADD COLUMN name TEXT NULL;

-- +goose Down
ALTER TABLE cards DROP COLUMN name;

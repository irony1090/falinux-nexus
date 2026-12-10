-- 각자 닫음 — S2(프로세스 카드), REF-react-rework-s2.md
-- process를 담는 카드만 씀: 닫기 = 내 화면에서만 치움. 볼 수 있는 사람이 모두 치우면 카드 행을 지운다(판정은 Go)

-- +goose Up
CREATE TABLE card_hides (
    card_id   BIGINT      NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    user_id   BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    hidden_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (card_id, user_id)
);
CREATE INDEX idx_card_hides_user ON card_hides(user_id);

-- +goose Down
DROP TABLE card_hides;

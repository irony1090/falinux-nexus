-- 구역을 위아래로도 나눔 — FL(던져 맞추기) FL-1(칸 구조 확장), REF-fling.md
-- split_dir = 먼저 나누는 방향. col = 좌우 먼저(split_x + 열마다 split_yl·split_yr, 지금까지의 방식),
-- row = 위아래 먼저(split_y = 가로 경계선 + 행마다 세로 경계선 split_xt(위)·split_xb(아래))
-- 반 칸 l·r는 col에서만, t·b는 row에서만 쓴다(구역의 맞춘 카드는 늘 그 구역 방향의 칸 — 서버가 지킴). 네 귀·꽉은 둘 다

-- +goose Up
ALTER TABLE zones
    ADD COLUMN split_dir TEXT NOT NULL DEFAULT 'col' CHECK (split_dir IN ('col', 'row')),
    ADD COLUMN split_y  DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (split_y  > 0 AND split_y  < 1),
    ADD COLUMN split_xt DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (split_xt > 0 AND split_xt < 1),
    ADD COLUMN split_xb DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (split_xb > 0 AND split_xb < 1);

ALTER TABLE cards DROP CONSTRAINT cards_snap_slot_check;
ALTER TABLE cards ADD CONSTRAINT cards_snap_slot_check CHECK (snap_slot IN ('l', 'r', 't', 'b', 'full', 'tl', 'tr', 'bl', 'br'));

-- +goose Down
-- 위·아래 반 칸은 옛 구조에 없다 -> 맞춤을 풀고 맞추기 전 크기로. row 구역의 네 귀는 col 식으로 다시 계산되지 않아 자리는 그대로 남는다(다음 구역 변경 때 맞춰짐)
UPDATE cards SET w = pre_w, h = pre_h, snap_slot = NULL, pre_w = NULL, pre_h = NULL WHERE snap_slot IN ('t', 'b');
ALTER TABLE cards DROP CONSTRAINT cards_snap_slot_check;
ALTER TABLE cards ADD CONSTRAINT cards_snap_slot_check CHECK (snap_slot IN ('l', 'r', 'full', 'tl', 'tr', 'bl', 'br'));
ALTER TABLE zones DROP COLUMN split_xb, DROP COLUMN split_xt, DROP COLUMN split_y, DROP COLUMN split_dir;

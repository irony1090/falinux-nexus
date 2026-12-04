-- 구역 안 맞춤(가장자리 스냅)·경계선 비율 — S5(서버 보강), REF-react-rework-f5.md
-- 맞춘 카드의 자리·크기 = 구역 자리 + 비율 + 칸(snap_slot)에서 계산(board.SlotRect). 맞춘 카드는 늘 그 구역 위(zone_id)

-- +goose Up
-- 비율 = 구역 폭·높이에서 경계선이 놓인 곳(0 ~ 1). split_x = 세로 경계선, split_yl·split_yr = 왼쪽·오른쪽 열의 가로 경계선
ALTER TABLE zones
    ADD COLUMN split_x  DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (split_x  > 0 AND split_x  < 1),
    ADD COLUMN split_yl DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (split_yl > 0 AND split_yl < 1),
    ADD COLUMN split_yr DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (split_yr > 0 AND split_yr < 1);

-- pre_w·pre_h = 맞추기 전 크기(맞춤을 풀면 이 크기로, 분할-2(빼면 원래 크기)). snap_slot과 같이 차고 같이 빈다
-- zone_id와 묶는 CHECK는 두지 않는다: 탁자를 지울 때 zones의 FK(SET NULL)가 cards 삭제보다 먼저 돌면 걸린다
ALTER TABLE cards
    ADD COLUMN snap_slot TEXT NULL CHECK (snap_slot IN ('l', 'r', 'full', 'tl', 'tr', 'bl', 'br')),
    ADD COLUMN pre_w     INT  NULL,
    ADD COLUMN pre_h     INT  NULL,
    ADD CONSTRAINT cards_snap_pre CHECK ((snap_slot IS NULL) = (pre_w IS NULL) AND (snap_slot IS NULL) = (pre_h IS NULL));

-- +goose Down
ALTER TABLE cards DROP CONSTRAINT cards_snap_pre, DROP COLUMN pre_h, DROP COLUMN pre_w, DROP COLUMN snap_slot;
ALTER TABLE zones DROP COLUMN split_yr, DROP COLUMN split_yl, DROP COLUMN split_x;

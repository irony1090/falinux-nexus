-- 위치 영역 맞춤의 기억 — FL-6(위치 영역을 구역처럼) FL-6a(카드의 영역 기억), REF-fling.md
-- 위치 영역(이동 모드에서 등록한 위치)은 브라우저에만 있어 서버는 영역을 모른다. 카드에 "어느 영역(area_key = 브라우저가 위치마다 만든 값)의
-- 어느 칸(area_slot)에 놓였고 놓기 전 크기(area_pre_w·area_pre_h)가 얼마였는지"만 기억한다. 자리·크기는 x·y·w·h 그대로(서버가 계산하지 않음)
-- 구역 맞춤(snap_slot)과 같이 찰 수 없다 = "맞춘 카드는 늘 그 구역 위" 약속은 그대로

-- +goose Up
ALTER TABLE cards
    ADD COLUMN area_key   TEXT NULL CHECK (area_key ~ '^[A-Za-z0-9_-]{1,64}$'),
    ADD COLUMN area_slot  TEXT NULL CHECK (area_slot IN ('l', 'r', 't', 'b', 'full', 'tl', 'tr', 'bl', 'br')),
    ADD COLUMN area_pre_w INT  NULL,
    ADD COLUMN area_pre_h INT  NULL,
    ADD CONSTRAINT cards_area_all CHECK ((area_key IS NULL) = (area_slot IS NULL) AND (area_key IS NULL) = (area_pre_w IS NULL) AND (area_key IS NULL) = (area_pre_h IS NULL)),
    ADD CONSTRAINT cards_area_or_snap CHECK (area_key IS NULL OR snap_slot IS NULL);

-- +goose Down
-- 기억만 지운다(카드는 칸 크기 그대로 남음 — 크기를 되돌리면 덮는 구역이 바뀔 수 있어 건드리지 않음)
ALTER TABLE cards DROP CONSTRAINT cards_area_or_snap, DROP CONSTRAINT cards_area_all,
    DROP COLUMN area_pre_h, DROP COLUMN area_pre_w, DROP COLUMN area_slot, DROP COLUMN area_key;

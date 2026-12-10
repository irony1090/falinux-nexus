-- 공유 구역(zones)·구역의 사람(zone_members) — S3(카드로 판정), REF-react-rework-s3.md
-- 구역을 바꾸는 요청은 탁자 행을 먼저 잠근다(카드 넣기·자리와 같은 줄). 겹침 검사(구역-7)와 카드 구역 계산은 Go(board.ZoneOf)

-- name: GetZone :one
SELECT * FROM zones
WHERE id = $1;

-- name: CreateZone :one
INSERT INTO zones (board_id, name, x, y, w, h)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING *;

-- name: UpdateZone :one
UPDATE zones
SET name = $2, x = $3, y = $4, w = $5, h = $6, updated_at = NOW()
WHERE id = $1
RETURNING *;

-- name: SetZoneSplit :one
-- 나누는 방향·경계선 비율(맞춘 카드의 자리·크기는 호출자가 다시 계산해 적는다)
UPDATE zones
SET split_dir = sqlc.arg(split_dir), split_x = sqlc.arg(split_x), split_yl = sqlc.arg(split_yl), split_yr = sqlc.arg(split_yr),
    split_y = sqlc.arg(split_y), split_xt = sqlc.arg(split_xt), split_xb = sqlc.arg(split_xb), updated_at = NOW()
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: DeleteZone :exec
DELETE FROM zones
WHERE id = $1;

-- name: ListZoneMembers :many
-- 구역들의 사람(닉네임 포함) — 주인의 구역 설정·각자 닫음의 "볼 수 있는 사람"
-- invite_id가 있으면 손님(초대-3) — "모두 치웠나"·사람 목록 바꾸기는 손님을 빼고 본다
SELECT m.zone_id, m.user_id, m.level, u.nickname, m.invite_id, u.is_guest, u.push_key
FROM zone_members m
JOIN users u ON u.id = m.user_id
WHERE m.zone_id = ANY(sqlc.arg(zone_ids)::bigint[])
ORDER BY m.zone_id, u.nickname, m.user_id;

-- name: DeleteZoneMembers :exec
-- 회원 행만(손님 행은 링크에 묶여 있어 사람 목록 바꾸기가 건드리지 않음, 초대-5)
DELETE FROM zone_members
WHERE zone_id = $1 AND invite_id IS NULL;

-- name: AddZoneMember :exec
INSERT INTO zone_members (zone_id, user_id, level)
VALUES ($1, $2, $3);

-- name: ListMyZoneLevels :many
-- 그 탁자에서 내가 든 구역과 단계 — 방문자의 탁자 인가·카드 단계
SELECT z.id AS zone_id, m.level
FROM zones z
JOIN zone_members m ON m.zone_id = z.id
WHERE z.board_id = sqlc.arg(board_id) AND m.user_id = sqlc.arg(user_id);

-- name: ListSharedBoards :many
-- 나를 넣은 탁자(구역-2(상대방이 내 탁자로 옴))
SELECT DISTINCT b.id, b.hash, b.name, b.is_default, b.owner_user_id, u.nickname AS owner_nickname
FROM boards b
JOIN zones z ON z.board_id = b.id
JOIN zone_members m ON m.zone_id = z.id
JOIN users u ON u.id = b.owner_user_id
WHERE m.user_id = $1
ORDER BY u.nickname, b.id;

-- name: ListBoardMemberIDs :many
-- 그 탁자의 구역에 든 사람 전부(중복 없이) — 탁자가 지워질 때 "나를 넣은 탁자" 목록이 바뀐 사람
SELECT DISTINCT m.user_id
FROM zones z
JOIN zone_members m ON m.zone_id = z.id
WHERE z.board_id = $1;

-- name: ListZoneTargets :many
-- 내 탁자의 구역에 넣은 계정 전부 — 접속 표시(/users/presence)를 물을 수 있는 대상
SELECT DISTINCT m.user_id
FROM boards b
JOIN zones z ON z.board_id = b.id
JOIN zone_members m ON m.zone_id = z.id
WHERE b.owner_user_id = $1;

-- 초대 링크·손님 — S4(구역·방문자), REF-react-rework-s4.md
-- 링크로 들어오기·끊기·손님 정리는 탁자 행을 먼저 잠근다(구역 사람 바꾸기와 같은 줄, 잠금 순서 = 탁자 -> 링크)

-- name: CreateInvite :one
INSERT INTO zone_invites (zone_id, level, allow_guest, token_hash, token_enc, expires_at)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING *;

-- name: CountLiveInvites :one
SELECT COUNT(*) FROM zone_invites WHERE zone_id = $1 AND expires_at > NOW();

-- name: ListLiveInvites :many
-- 주인의 링크 목록 + 링크마다 손님 수
SELECT i.*, (SELECT COUNT(*) FROM zone_members m WHERE m.invite_id = i.id)::int AS guests
FROM zone_invites i
WHERE i.zone_id = $1 AND i.expires_at > NOW()
ORDER BY i.created_at, i.id;

-- name: GetInvite :one
SELECT * FROM zone_invites WHERE id = $1;

-- name: FindLiveInvite :one
-- 토큰으로(기간 지남 = 없음과 같게) + 구역·탁자·주인
SELECT i.id, i.zone_id, i.level, i.allow_guest, i.expires_at,
       z.name AS zone_name, b.id AS board_id, b.hash AS board_hash, b.owner_user_id, u.nickname AS owner_nickname
FROM zone_invites i
JOIN zones z ON z.id = i.zone_id
JOIN boards b ON b.id = z.board_id
JOIN users u ON u.id = b.owner_user_id
WHERE i.token_hash = $1 AND i.expires_at > NOW();

-- name: LockLiveInvite :one
-- 들어오기: 탁자 잠금 뒤 링크 행을 잠가 끊기와 한 줄로(초대-4)
SELECT id, zone_id, level, allow_guest FROM zone_invites
WHERE id = $1 AND expires_at > NOW()
FOR SHARE;

-- name: DeleteInvite :exec
DELETE FROM zone_invites WHERE id = $1;

-- name: ListExpiredInvites :many
-- 정리할 링크와 그 구역·탁자(초대-6(끝나는 때))
SELECT i.id, i.zone_id, z.board_id, b.hash FROM zone_invites i
JOIN zones z ON z.id = i.zone_id
JOIN boards b ON b.id = z.board_id
WHERE i.expires_at <= NOW();

-- name: DeleteExpiredInvites :exec
-- supervisor 시작 때(세션을 메모리로 읽기 전, 소켓 없음)
DELETE FROM zone_invites WHERE expires_at <= NOW();

-- name: NextInviteExpiry :one
SELECT MIN(expires_at)::timestamptz AS at FROM zone_invites;

-- name: ListInviteGuests :many
SELECT user_id FROM zone_members WHERE invite_id = sqlc.arg(invite_id)::bigint;

-- name: ListZoneGuests :many
SELECT user_id FROM zone_members WHERE zone_id = $1 AND invite_id IS NOT NULL;

-- name: CountZoneMembers :one
-- all = 손님 포함 사람 수, guests = 손님 수
SELECT COUNT(*)::int AS all, COUNT(*) FILTER (WHERE invite_id IS NOT NULL)::int AS guests
FROM zone_members WHERE zone_id = $1;

-- name: UpsertInvitedMember :one
-- 링크로 들어온 회원: 없으면 넣고, 있으면 높은 쪽 단계(S4-Q4(이미 든 회원)). inserted = 새로 듦
INSERT INTO zone_members (zone_id, user_id, level)
VALUES ($1, $2, $3)
ON CONFLICT (zone_id, user_id) DO UPDATE SET level = GREATEST(zone_members.level, EXCLUDED.level)
RETURNING (xmax = 0)::boolean AS inserted;

-- name: AddGuestMember :one
-- 손님 행(보기 고정). 같은 구역에 이미 들어 있으면 더 늦게 끝나는 링크로 옮겨 묶음(시험-S4-3(손님의 같은 구역 둘째 링크)),
-- 아니면 그대로(행 없음 = ErrNoRows). inserted = 새로 듦
INSERT INTO zone_members (zone_id, user_id, level, invite_id)
VALUES (sqlc.arg(zone_id), sqlc.arg(user_id), 10, sqlc.arg(invite_id)::bigint)
ON CONFLICT (zone_id, user_id) DO UPDATE SET invite_id = EXCLUDED.invite_id
WHERE zone_members.invite_id IS NOT NULL
  AND (SELECT expires_at FROM zone_invites WHERE id = EXCLUDED.invite_id)
    > (SELECT expires_at FROM zone_invites WHERE id = zone_members.invite_id)
RETURNING (xmax = 0)::boolean AS inserted;

-- name: CreateGuestUser :one
-- 손님 계정. 닉네임이 겹치면 0행 -> Go가 다시 뽑음(ON CONFLICT = uq_users_nickname)
INSERT INTO users (identification, password, nickname, perms, worker_limit, is_guest)
VALUES ('', '', $1, '{}', 0, true)
ON CONFLICT DO NOTHING
RETURNING *;

-- name: DeleteGuestMember :execrows
DELETE FROM zone_members WHERE zone_id = $1 AND user_id = $2 AND invite_id IS NOT NULL;

-- name: ListGuestZones :many
-- 손님이 든 구역과 그 탁자(나갈 때 신호)
SELECT m.zone_id, b.id AS board_id, b.hash
FROM zone_members m
JOIN zones z ON z.id = m.zone_id
JOIN boards b ON b.id = z.board_id
WHERE m.user_id = $1 AND m.invite_id IS NOT NULL;

-- name: DeleteGuestMemberships :exec
DELETE FROM zone_members WHERE user_id = $1 AND invite_id IS NOT NULL;

-- name: ListOrphanGuests :many
-- 구역에 하나도 안 든 손님. ids가 비면 전부(주기 정리)
SELECT u.id FROM users u
WHERE u.is_guest
  AND (cardinality(sqlc.arg(ids)::bigint[]) = 0 OR u.id = ANY(sqlc.arg(ids)::bigint[]))
  AND NOT EXISTS (SELECT 1 FROM zone_members m WHERE m.user_id = u.id)
FOR UPDATE OF u;

-- name: DeleteSessionsOfUsers :many
DELETE FROM user_sessions WHERE user_id = ANY(sqlc.arg(ids)::bigint[]) RETURNING id;

-- name: DeleteGuestUsers :exec
DELETE FROM users WHERE id = ANY(sqlc.arg(ids)::bigint[]) AND is_guest;

-- name: ListUsersBrief :many
-- 누가 와 있나(초대-7)
SELECT id, nickname, is_guest, push_key FROM users WHERE id = ANY(sqlc.arg(ids)::bigint[]);

-- name: ListBoardZoneMembers :many
-- 그 탁자의 (구역, 사람) 전부 — "누가 와 있나"의 범위와 사람별 구역(zoneIds)을 계산
SELECT m.zone_id, m.user_id
FROM zones z
JOIN zone_members m ON m.zone_id = z.id
WHERE z.board_id = $1
ORDER BY m.zone_id;

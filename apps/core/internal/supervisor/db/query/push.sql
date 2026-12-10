-- 웹 푸시 알림 — 약속 = REF-web-push-api.md. 보내도 되는지 판정은 DB 함수 push_allowed 한 곳(쿼리는 호출만)

-- ===== 송신 키 =====

-- name: ListPushSendKeys :many
SELECT * FROM push_send_keys WHERE user_id = $1 ORDER BY id;

-- name: CountPushSendKeys :one
SELECT COUNT(*) FROM push_send_keys WHERE user_id = $1;

-- name: CreatePushSendKey :one
INSERT INTO push_send_keys (user_id, name, key_hash) VALUES ($1, $2, $3) RETURNING *;

-- name: RenamePushSendKey :one
UPDATE push_send_keys SET name = $3 WHERE id = $1 AND user_id = $2 RETURNING *;

-- name: DeletePushSendKey :execrows
DELETE FROM push_send_keys WHERE id = $1 AND user_id = $2;

-- name: FindPushSender :one
-- 송신 키 해시 -> 보내는 사람. 정지된 회원·손님은 호출 쪽이 거른다
SELECT k.id AS key_id, u.id AS user_id, u.nickname, u.push_key, u.is_guest
FROM push_send_keys k
JOIN users u ON u.id = k.user_id
WHERE k.key_hash = $1;

-- name: TouchPushSendKey :exec
UPDATE push_send_keys SET last_used_at = NOW() WHERE id = $1;

-- ===== 보내기 =====

-- name: ListPushAllowed :many
-- 수신 공개키들 중 보내도 되는 사람만(없는 키·관계 없음·꺼 둠은 구분 없이 빠진다)
SELECT u.id, u.push_key
FROM users u
WHERE u.push_key = ANY(sqlc.arg(keys)::text[])
  AND u.suspended_at IS NULL
  AND push_allowed(sqlc.arg(sender)::bigint, u.id);

-- name: CreatePushInbox :one
INSERT INTO push_inbox (user_id, sender_id, sender_name, title, body, link)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING id;

-- name: ListPushTargets :many
-- 내가 닿는 구역의 주인·구역 사람(나 빼고) — (사람, 구역) 한 줄씩, 호출 쪽이 사람으로 묶는다
SELECT u.id, u.push_key, u.nickname, z.id AS zone_id, z.name AS zone_name
FROM zones z
JOIN boards b ON b.id = z.board_id
JOIN users u ON u.id = b.owner_user_id OR EXISTS (SELECT 1 FROM zone_members m WHERE m.zone_id = z.id AND m.user_id = u.id)
WHERE z.id IN (SELECT push_reach(sqlc.arg(user_id)::bigint))
  AND u.id <> sqlc.arg(user_id)::bigint
ORDER BY u.nickname, u.id, z.id;

-- ===== 구독 =====

-- name: UpsertPushSubscription :exec
-- 같은 endpoint = 같은 브라우저 프로필 -> 주인·세션을 지금 로그인으로 바꾼다(N5(구독 주인): 앞 사람의 알림이 다음 사람에게 보이지 않게)
INSERT INTO push_subscriptions (user_id, session_id, endpoint, p256dh, auth, user_agent)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (endpoint) DO UPDATE
SET user_id = EXCLUDED.user_id, session_id = EXCLUDED.session_id, p256dh = EXCLUDED.p256dh,
    auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent, created_at = NOW();

-- name: DeletePushSubscription :exec
DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2;

-- name: DeletePushSubscriptionByID :exec
-- 푸시 서비스가 404·410을 준 구독. endpoint도 같이 봐서 그 사이 다른 사람이 다시 등록한 행은 남긴다
DELETE FROM push_subscriptions WHERE id = $1 AND endpoint = $2;

-- name: ListPushSubscriptionsOfUsers :many
SELECT id, user_id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ANY(sqlc.arg(user_ids)::bigint[]) ORDER BY id;

-- ===== 수신 설정 =====

-- name: SetPushOn :exec
UPDATE users SET push_on = $2 WHERE id = $1;

-- name: PushZoneReachable :one
SELECT EXISTS (SELECT 1 FROM (SELECT push_reach(sqlc.arg(user_id)::bigint) AS zone_id) r WHERE r.zone_id = sqlc.arg(zone_id)::bigint);

-- name: MutePushZone :exec
INSERT INTO push_zone_mutes (user_id, zone_id) VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: UnmutePushZone :exec
DELETE FROM push_zone_mutes WHERE user_id = $1 AND zone_id = $2;

-- name: ListPushMutedZones :many
SELECT zone_id FROM push_zone_mutes WHERE user_id = $1 ORDER BY zone_id;

-- ===== 받은 알림 =====

-- name: ListPushInbox :many
-- before = 0이면 맨 위부터
SELECT * FROM push_inbox
WHERE user_id = $1 AND (sqlc.arg(before)::bigint = 0 OR id < sqlc.arg(before)::bigint)
ORDER BY id DESC
LIMIT sqlc.arg(size)::int;

-- name: CountPushUnread :one
SELECT COUNT(*) FROM push_inbox WHERE user_id = $1 AND read_at IS NULL;

-- name: MarkPushRead :exec
UPDATE push_inbox SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL AND id = ANY(sqlc.arg(ids)::bigint[]);

-- name: MarkAllPushRead :exec
UPDATE push_inbox SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL;

-- name: DeletePushInboxItem :execrows
DELETE FROM push_inbox WHERE id = $1 AND user_id = $2;

-- name: ClearPushInbox :exec
DELETE FROM push_inbox WHERE user_id = $1;

-- name: DeleteOldPushInbox :execrows
-- 7일 보관(W5) — 주기 정리
DELETE FROM push_inbox WHERE created_at < sqlc.arg(before)::timestamptz;

-- name: CountPushSubscriptions :one
-- 그 사람의 다른 구독 수(지금 등록하려는 endpoint 빼고) — 구독 수 한계
SELECT COUNT(*) FROM push_subscriptions WHERE user_id = $1 AND endpoint <> $2;

-- name: ListPushZones :many
-- 내가 닿는 구역(설정 탭의 구역마다 끄기) — 내 탁자 먼저, 사람 수 = 구역 사람(주인 빼고)
SELECT z.id, z.name, b.name AS board_name, b.is_default AS board_default, o.nickname AS owner_nickname,
       (b.owner_user_id = sqlc.arg(user_id)::bigint)::boolean AS own,
       (SELECT COUNT(*) FROM zone_members m WHERE m.zone_id = z.id) AS members,
       EXISTS (SELECT 1 FROM push_zone_mutes pm WHERE pm.user_id = sqlc.arg(user_id)::bigint AND pm.zone_id = z.id) AS muted
FROM zones z
JOIN boards b ON b.id = z.board_id
JOIN users o ON o.id = b.owner_user_id
WHERE z.id IN (SELECT push_reach(sqlc.arg(user_id)::bigint))
ORDER BY (b.owner_user_id = sqlc.arg(user_id)::bigint) DESC, o.nickname, b.ord, z.id;

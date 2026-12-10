-- 영상 이어보기 S1(이어보기) — REF-video-view.md

-- name: GetVideoPosition :one
SELECT pos FROM video_positions
WHERE user_id = $1 AND instance = $2 AND path = $3;

-- name: SaveVideoPosition :execrows
-- 그 파일을 보여 주는 카드가 내가 볼 수 있는 탁자에 있을 때만 — 닫힌 뒤 늦게 온 저장이 행을 되살리지 않게(P1(위치 지우는 시점))
INSERT INTO video_positions (user_id, instance, path, pos)
SELECT sqlc.arg(user_id), sqlc.arg(instance)::text, sqlc.arg(path)::text, sqlc.arg(pos)
WHERE EXISTS (
    SELECT 1 FROM cards c
    JOIN boards b ON b.id = c.board_id
    WHERE c.kind = ANY(sqlc.arg(kinds)::text[]) AND c.instance = sqlc.arg(instance)::text AND c.path = sqlc.arg(path)::text
      AND (b.owner_user_id = sqlc.arg(user_id)
           -- 폴더 없는 카드(node_id NULL = 주인 전용)는 구역 사람에게 안 보임
           OR (c.node_id IS NOT NULL AND EXISTS (SELECT 1 FROM zone_members m WHERE m.zone_id = c.zone_id AND m.user_id = sqlc.arg(user_id))))
)
ON CONFLICT (user_id, instance, path) DO UPDATE SET pos = EXCLUDED.pos, updated_at = NOW();

-- name: DeleteVideoPosition :exec
DELETE FROM video_positions
WHERE user_id = $1 AND instance = $2 AND path = $3;

-- name: DeleteOrphanVideoPositions :execrows
-- 주기 정리 — 그 계정이 볼 수 있는 탁자(내 탁자·내가 든 구역)에 그 파일을 보여 주는 카드가 없는 위치(종류 목록은 Go의 종류 표가 줌)
DELETE FROM video_positions v
WHERE NOT EXISTS (
    SELECT 1 FROM cards c
    JOIN boards b ON b.id = c.board_id
    WHERE c.kind = ANY(sqlc.arg(kinds)::text[]) AND c.instance = v.instance AND c.path = v.path
      AND (b.owner_user_id = v.user_id
           OR (c.node_id IS NOT NULL AND EXISTS (SELECT 1 FROM zone_members m WHERE m.zone_id = c.zone_id AND m.user_id = v.user_id)))
);

-- 카드(cards) — REF-react-rework-s1.md. 인가는 핸들러, 종류·참조 검사는 board.Kinds
-- 바꾸는 쿼리는 전부 rev + 1(프론트가 늦게 온 응답을 버리는 기준)

-- name: ListCards :many
SELECT * FROM cards
WHERE board_id = $1
ORDER BY id;

-- name: GetCard :one
SELECT * FROM cards
WHERE id = $1;

-- name: LockCard :one
SELECT * FROM cards
WHERE id = $1
FOR UPDATE;

-- name: CreateCard :one
-- 탁자 행을 잠근 뒤에 부를 것(z = 그 탁자 최대 + 1)
INSERT INTO cards (board_id, kind, parent_id, x, y, w, h, z, zone_id, node_id, process_uid, instance, path, root_node_id, root_path, state, created_by)
VALUES (
    sqlc.arg(board_id), sqlc.arg(kind), sqlc.narg(parent_id),
    sqlc.arg(x), sqlc.arg(y), sqlc.arg(w), sqlc.arg(h),
    (SELECT COALESCE(MAX(c.z), 0) + 1 FROM cards c WHERE c.board_id = sqlc.arg(board_id)),
    sqlc.narg(zone_id),
    sqlc.narg(node_id), sqlc.narg(process_uid), sqlc.narg(instance), sqlc.narg(path),
    sqlc.narg(root_node_id), sqlc.narg(root_path),
    sqlc.arg(state), sqlc.narg(created_by)
)
RETURNING *;

-- name: UpdateCardPlace :one
-- 자리·크기를 그 값으로 덮어씀(나중에 놓은 쪽이 이김, 구역-Q15(동시에 옮기기)). zone_id = 새 자리가 덮는 구역(호출자가 계산)
-- 맞춤(snap_slot·pre_w·pre_h)·영역 기억(area_*)도 통째로 덮어쓴다: 안 주면 풀림(S5(서버 보강) · FL-6a(카드의 영역 기억))
UPDATE cards
SET x = sqlc.arg(x), y = sqlc.arg(y), w = sqlc.arg(w), h = sqlc.arg(h), zone_id = sqlc.narg(zone_id),
    snap_slot = sqlc.narg(snap_slot), pre_w = sqlc.narg(pre_w), pre_h = sqlc.narg(pre_h),
    area_key = sqlc.narg(area_key), area_slot = sqlc.narg(area_slot), area_pre_w = sqlc.narg(area_pre_w), area_pre_h = sqlc.narg(area_pre_h),
    rev = rev + 1, updated_at = NOW()
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: SetCardZone :one
-- 구역이 움직여 카드가 덮는 구역이 바뀜(카드 자리는 그대로). 맞춘 카드는 늘 그 구역 위라, 구역이 바뀌면 맞춤도 풀린다
UPDATE cards
SET zone_id = sqlc.narg(zone_id), snap_slot = NULL, pre_w = NULL, pre_h = NULL, rev = rev + 1, updated_at = NOW()
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: ShiftZoneCards :many
-- 구역을 옮길 때 그 위 카드를 같은 양만큼 같이 옮긴다(F5-Q3(구역을 옮길 때 카드)). 탁자 행을 잠근 뒤에 부를 것
UPDATE cards
SET x = x + sqlc.arg(dx)::int, y = y + sqlc.arg(dy)::int, rev = rev + 1, updated_at = NOW()
WHERE zone_id = sqlc.arg(zone_id)::bigint
RETURNING *;

-- name: RaiseCard :one
-- 맨 앞으로. 탁자 행을 잠근 뒤에 부를 것
UPDATE cards
SET z = (SELECT COALESCE(MAX(c.z), 0) + 1 FROM cards c WHERE c.board_id = cards.board_id),
    rev = rev + 1, updated_at = NOW()
WHERE cards.id = $1
RETURNING *;

-- name: MaxCardZ :one
SELECT COALESCE(MAX(z), 0)::bigint FROM cards
WHERE board_id = $1;

-- name: UpdateCardNav :one
-- 카드 안 이동: 지금 자리(node_id·path)·공유 뿌리(root_*)·이동 기록(state). 뿌리는 주인이 이동할 때만 바뀐다(호출자가 정함)
UPDATE cards
SET node_id = sqlc.narg(node_id), path = sqlc.narg(path), root_node_id = sqlc.narg(root_node_id), root_path = sqlc.narg(root_path),
    state = sqlc.arg(state), rev = rev + 1, updated_at = NOW()
WHERE id = sqlc.arg(id)
RETURNING *;

-- name: RaiseChildren :many
-- 닫는 카드의 자식을 그 카드의 부모로 올린다
UPDATE cards
SET parent_id = sqlc.narg(new_parent), rev = rev + 1, updated_at = NOW()
WHERE parent_id = sqlc.arg(closing)
RETURNING id;

-- name: OrphanChildren :many
-- 사라질 카드(gone)의 자식 중 남는 카드의 부모를 비운다(노드 삭제). FK SET NULL에 맡기면 rev가 안 올라 다른 탭이 모른다
UPDATE cards c
SET parent_id = NULL, rev = c.rev + 1, updated_at = NOW()
FROM boards b
WHERE b.id = c.board_id
  AND c.parent_id = ANY(sqlc.arg(gone)::bigint[])
  AND c.id <> ALL(sqlc.arg(gone)::bigint[])
RETURNING c.id, b.hash, c.zone_id;

-- name: SetCardDevInfo :one
-- 장비 등록 카드 -> 장비 상세 카드(자리·크기·부모·구역 그대로). 탁자 행·카드 행을 잠근 뒤에 부를 것
UPDATE cards
SET kind = 'devinfo', instance = sqlc.arg(main_key)::text, state = '{}', rev = rev + 1, updated_at = NOW()
WHERE id = sqlc.arg(id) AND kind = 'devnew'
RETURNING *;

-- name: DeleteCard :exec
DELETE FROM cards
WHERE id = $1;

-- name: ListCardsUnderNode :many
-- 노드(와 그 하위)를 보여 주는 카드 — 노드를 지우기 전에(주인의 탁자 행을 잠근 뒤) 불러 커밋 뒤 신호를 보낸다(카드 행은 FK CASCADE로 지워짐)
WITH RECURSIVE sub(id, depth) AS (
    SELECT n.id, 0 FROM nodes n WHERE n.id = sqlc.arg(node_id)
  UNION ALL
    SELECT n.id, s.depth + 1 FROM nodes n JOIN sub s ON n.parent_id = s.id
    WHERE s.depth < 64
)
SELECT c.id, b.hash, c.zone_id
FROM cards c
JOIN boards b ON b.id = c.board_id
WHERE c.node_id IN (SELECT id FROM sub);

-- ===== 프로세스 카드 — S2(프로세스 카드), REF-react-rework-s2.md =====

-- name: CreateProcCard :one
-- 터미널 카드(process 1 : 카드 1). 탁자 행을 잠근 뒤에 부를 것. 이미 있으면 행 없음(고아 안전망과 실행이 겹침) -> GetCardByProcess
INSERT INTO cards (board_id, kind, parent_id, x, y, w, h, z, zone_id, process_uid, state, created_by)
VALUES (
    sqlc.arg(board_id), sqlc.arg(kind), sqlc.narg(parent_id),
    sqlc.arg(x), sqlc.arg(y), sqlc.arg(w), sqlc.arg(h),
    (SELECT COALESCE(MAX(c.z), 0) + 1 FROM cards c WHERE c.board_id = sqlc.arg(board_id)),
    sqlc.narg(zone_id),
    sqlc.arg(process_uid)::text, sqlc.arg(state), sqlc.narg(created_by)
)
ON CONFLICT (process_uid) DO NOTHING
RETURNING *;

-- name: GetCardByProcess :one
SELECT * FROM cards
WHERE process_uid = sqlc.arg(process_uid)::text;

-- name: GetProcCardPlace :one
-- 그 process의 카드가 놓인 탁자 — 크기 주인 후보·보는 중 표시("그 탁자를 보는 탭")
SELECT c.id, b.hash, b.owner_user_id
FROM cards c
JOIN boards b ON b.id = c.board_id
WHERE c.process_uid = sqlc.arg(process_uid)::text;

-- name: ListCardHides :many
SELECT card_id, user_id FROM card_hides
WHERE card_id = ANY(sqlc.arg(card_ids)::bigint[]);

-- name: HideCard :exec
INSERT INTO card_hides (card_id, user_id)
VALUES ($1, $2)
ON CONFLICT DO NOTHING;

-- name: ShowCard :execrows
DELETE FROM card_hides
WHERE card_id = $1 AND user_id = $2;

-- name: DeleteCardHides :exec
DELETE FROM card_hides
WHERE card_id = $1;

-- name: ListLiveProcCards :many
-- 그 탁자의 살아 있는 process 카드 — 탁자를 지울 때 기본 탁자로 옮길 것
SELECT c.* FROM cards c
JOIN processes p ON p.uid = c.process_uid
WHERE c.board_id = $1 AND p.status IN ('PENDING','PROCESS')
ORDER BY c.id;

-- name: MoveCardToBoard :one
-- 카드를 다른 탁자로(부모·구역 없이, 맨 앞). 두 탁자 행을 잠근 뒤에 부를 것
UPDATE cards
SET board_id = sqlc.arg(board_id), parent_id = NULL, zone_id = sqlc.narg(zone_id), x = sqlc.arg(x), y = sqlc.arg(y),
    w = COALESCE(pre_w, area_pre_w, w), h = COALESCE(pre_h, area_pre_h, h), snap_slot = NULL, pre_w = NULL, pre_h = NULL, -- 맞춤을 풀고 맞추기 전 크기로
    area_key = NULL, area_slot = NULL, area_pre_w = NULL, area_pre_h = NULL,
    z = (SELECT COALESCE(MAX(c.z), 0) + 1 FROM cards c WHERE c.board_id = sqlc.arg(board_id)),
    rev = rev + 1, updated_at = NOW()
WHERE cards.id = sqlc.arg(id)
RETURNING *;

-- name: ListViewerCards :many
-- 파일을 보여 주는 카드(종류 목록은 Go의 종류 표가 줌)와 그것을 볼 수 있는 사람(주인 + 카드 구역의 사람) — 보기 사본 정리
-- 폴더 없는 카드(node_id NULL = 주인 전용)는 구역 사람이 못 보므로 주인 쪽에만 센다
SELECT b.owner_user_id AS user_id, COALESCE(c.instance, '')::text AS instance, COALESCE(c.path, '')::text AS path
FROM cards c
JOIN boards b ON b.id = c.board_id
WHERE c.kind = ANY(sqlc.arg(kinds)::text[])
UNION
SELECT m.user_id, COALESCE(c.instance, '')::text AS instance, COALESCE(c.path, '')::text AS path
FROM cards c
JOIN zone_members m ON m.zone_id = c.zone_id
WHERE c.kind = ANY(sqlc.arg(kinds)::text[]) AND c.node_id IS NOT NULL;

-- ===== 판정에 쓰는 카드 조회 — S3(카드로 판정), REF-react-rework-s3.md =====

-- name: ListDeviceCardRoots :many
-- 그 사람이 든 구역 위의, 그 폴더에 묶인 장비를 보여 주는 카드들(장비·이미지·영상)의 뿌리 경로와 단계.
-- 경로가 뿌리 아래인지는 Go(board.PathUnder)가 본다 — 장비 판정은 requireDeviceAccess 한 곳.
-- 폴더 없는 카드(node_id NULL = 주인 전용)는 node_id 비교에서 빠진다 = 방문자 판정의 근거가 되지 않는다
SELECT c.kind, COALESCE(c.instance, '')::text AS instance, COALESCE(c.root_path, '')::text AS root_path, m.level
FROM cards c
JOIN zone_members m ON m.zone_id = c.zone_id AND m.user_id = sqlc.arg(user_id)
WHERE c.node_id = sqlc.arg(node_id)::bigint AND c.instance IS NOT NULL AND c.root_path IS NOT NULL;

-- name: NodeUnder :one
SELECT node_under(sqlc.arg(node_id)::bigint, sqlc.arg(root_id)::bigint)::boolean AS under;

-- name: ListProcUidsInZones :many
-- 그 구역들 위의 터미널 카드 process — 구역의 사람이 바뀐 뒤 구독·크기 주인·강제 종료를 다시 맞출 대상
SELECT c.id, COALESCE(c.process_uid, '')::text AS process_uid FROM cards c
WHERE c.zone_id = ANY(sqlc.arg(zone_ids)::bigint[]) AND c.process_uid IS NOT NULL;

-- name: ListCardZones :many
-- 그 카드들이 지금 놓인 구역(신호를 받을 구역 토픽)
SELECT DISTINCT zone_id::bigint AS zone_id FROM cards
WHERE id = ANY(sqlc.arg(card_ids)::bigint[]) AND zone_id IS NOT NULL;

-- name: SetCardName :one
-- 카드 이름(별칭). NULL = 자동 제목으로 되돌림
UPDATE cards SET name = sqlc.narg(name), rev = rev + 1, updated_at = NOW()
WHERE id = sqlc.arg(id)
RETURNING *;

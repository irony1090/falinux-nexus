-- shell 환경 변수 프리셋 — REF-user-env.md. 판정 = 주인(user_id)만, 남의 id는 행 없음 = 404

-- name: ListEnvPresets :many
SELECT * FROM env_presets WHERE user_id = $1 ORDER BY sort, id;

-- name: ListEnvVarsOfUser :many
-- 목록 순서(프리셋 위쪽부터, 변수는 만든 순서) — 합치기는 앞에 온 것이 이김
SELECT v.* FROM env_vars v JOIN env_presets p ON p.id = v.preset_id
WHERE p.user_id = $1
ORDER BY p.sort, p.id, v.id;

-- name: GetEnvPreset :one
SELECT * FROM env_presets WHERE id = $1 AND user_id = $2;

-- name: CountEnvPresets :one
SELECT COUNT(*) FROM env_presets WHERE user_id = $1;

-- name: EnvPresetNameTaken :one
-- 대소문자만 다른 이름도 겹침(변수 이름 규칙과 같게)
SELECT EXISTS (SELECT 1 FROM env_presets WHERE user_id = $1 AND lower(name) = lower(sqlc.arg(name)::text) AND id <> $2);

-- name: CreateEnvPreset :one
INSERT INTO env_presets (user_id, name, sort)
VALUES ($1, $2, (SELECT COALESCE(MAX(sort), 0) + 1 FROM env_presets WHERE user_id = $1))
RETURNING *;

-- name: InsertEnvPresetAt :one
INSERT INTO env_presets (user_id, name, sort) VALUES ($1, $2, $3) RETURNING *;

-- name: ShiftEnvPresetsBelow :exec
UPDATE env_presets SET sort = sort + 1 WHERE user_id = $1 AND sort > $2;

-- name: SetEnvPresetSort :exec
UPDATE env_presets SET sort = $3 WHERE id = $1 AND user_id = $2;

-- name: UpdateEnvPreset :one
UPDATE env_presets SET name = $3, is_default = $4 WHERE id = $1 AND user_id = $2 RETURNING *;

-- name: DeleteEnvPreset :execrows
DELETE FROM env_presets WHERE id = $1 AND user_id = $2;

-- name: ListEnvVars :many
SELECT * FROM env_vars WHERE preset_id = $1 ORDER BY id;

-- name: CountEnvVars :one
SELECT COUNT(*) FROM env_vars WHERE preset_id = $1;

-- name: EnvVarNameTaken :one
SELECT EXISTS (SELECT 1 FROM env_vars WHERE preset_id = $1 AND upper(name) = upper(sqlc.arg(name)::text) AND id <> $2);

-- name: CreateEnvVar :one
INSERT INTO env_vars (preset_id, name, value, enabled) VALUES ($1, $2, $3, $4) RETURNING *;

-- name: CopyEnvVars :exec
INSERT INTO env_vars (preset_id, name, value, enabled)
SELECT sqlc.arg(to_id)::bigint, name, value, enabled FROM env_vars WHERE preset_id = sqlc.arg(from_id)::bigint ORDER BY id;

-- name: GetEnvVarOfUser :one
SELECT v.* FROM env_vars v JOIN env_presets p ON p.id = v.preset_id
WHERE v.id = $1 AND p.user_id = $2;

-- name: UpdateEnvVar :one
UPDATE env_vars SET name = $2, value = $3, enabled = $4 WHERE id = $1 RETURNING *;

-- name: DeleteEnvVar :exec
DELETE FROM env_vars WHERE id = $1;

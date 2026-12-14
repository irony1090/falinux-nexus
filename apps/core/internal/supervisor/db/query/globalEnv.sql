-- GE(전역 환경 변수) — REF-global-env.md

-- name: ListGlobalEnv :many
SELECT * FROM global_env ORDER BY upper(name);

-- name: GetGlobalEnv :one
SELECT * FROM global_env WHERE id = $1;

-- name: GlobalEnvNameTaken :one
SELECT EXISTS(SELECT 1 FROM global_env WHERE upper(name) = upper(@name::text) AND id <> @id);

-- name: CreateGlobalEnv :one
INSERT INTO global_env (name, value, enabled, updated_by) VALUES ($1, $2, $3, $4) RETURNING *;

-- name: UpdateGlobalEnv :one
UPDATE global_env SET name = $2, value = $3, enabled = $4, updated_by = $5, updated_at = NOW()
WHERE id = $1 RETURNING *;

-- name: DeleteGlobalEnv :execrows
DELETE FROM global_env WHERE id = $1;

-- name: SetServerEnv :one
INSERT INTO global_env (name, value, updated_by) VALUES (@name::text, @value::text, @updated_by)
ON CONFLICT ((upper(name))) DO UPDATE SET name = EXCLUDED.name, value = EXCLUDED.value, enabled = TRUE, updated_by = EXCLUDED.updated_by, updated_at = NOW()
RETURNING *;

-- name: ClearServerEnv :exec
DELETE FROM global_env WHERE upper(name) = upper(@name::text);

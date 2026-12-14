-- PP(공개 페이지) — REF-public-page.md

-- name: ListSitePages :many
SELECT id, slug, title, public, octet_length(body)::int AS size, updated_at FROM site_pages ORDER BY slug;

-- name: GetSitePage :one
SELECT * FROM site_pages WHERE id = $1;

-- name: GetSitePageBySlug :one
SELECT * FROM site_pages WHERE slug = $1;

-- name: SitePageSlugTaken :one
SELECT EXISTS(SELECT 1 FROM site_pages WHERE slug = $1 AND id <> $2);

-- name: CreateSitePage :one
INSERT INTO site_pages (slug, title, body, updated_by) VALUES ($1, $2, $3, $4) RETURNING *;

-- name: UpdateSitePage :one
UPDATE site_pages SET slug = $2, title = $3, body = $4, public = $5, updated_by = $6, updated_at = NOW()
WHERE id = $1 RETURNING *;

-- name: DeleteSitePage :execrows
DELETE FROM site_pages WHERE id = $1;

-- name: SitePagePublic :one
SELECT EXISTS(SELECT 1 FROM site_pages WHERE slug = $1 AND public);

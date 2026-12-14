-- PP(공개 페이지) — 관리자가 쓰는 md 문서, /page/{slug}. 판 없음(저장 = 바로 바뀜). REF-public-page.md

-- +goose Up
CREATE TABLE site_pages (
    id         BIGSERIAL   PRIMARY KEY,
    slug       TEXT        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$'),
    title      TEXT        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
    body       TEXT        NOT NULL DEFAULT '' CHECK (octet_length(body) <= 262144),
    public     BOOLEAN     NOT NULL DEFAULT false, -- PP-5: 새 페이지는 비공개로 시작
    updated_by BIGINT      NULL REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- +goose Down
DROP TABLE site_pages;

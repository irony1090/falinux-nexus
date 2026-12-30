-- 장비 디렉토리 경로 북마크 — 계정마다, 장비(메인키)마다. REF-dir-marks.md

-- +goose Up
CREATE TABLE dir_marks (
    id         BIGSERIAL   PRIMARY KEY,
    user_id    BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    main_key   TEXT        NOT NULL REFERENCES devices(main_key) ON DELETE CASCADE,
    path       TEXT        NOT NULL CHECK (octet_length(path) BETWEEN 1 AND 4096),
    name       TEXT        NOT NULL DEFAULT '' CHECK (char_length(name) <= 40), -- '' = 폴더 이름 자동
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- 경로는 4096바이트까지라 btree 한 줄 한도(약 2700)를 넘음 -> 해시로
CREATE UNIQUE INDEX uq_dir_marks_path ON dir_marks (user_id, main_key, md5(path));

-- +goose Down
DROP TABLE dir_marks;

-- desk(PostgreSQL) 최종 스키마 한 장 — 옛 supervisor 마이그레이션 00001~00024를 합친 뒤 보드·공유·타일 표를 뺌(REF-react-rework.md RR7(옛 것 지우기))
-- 뺀 것: tile_trees · node_shares · process_shares · nearest_node_share · nodes.position_x/position_y
-- 남긴 것: 나머지 전부(nodes.created_by · processes.started_by 포함)

-- +goose Up

-- devices
CREATE TABLE devices (
    main_key text NOT NULL,
    owner_user_id bigint NOT NULL,
    api_key_hash text NOT NULL,
    api_key_enc bytea NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    key_issued_at timestamp with time zone DEFAULT now() NOT NULL
);

-- email_attempts
CREATE TABLE email_attempts (
    id BIGSERIAL NOT NULL,
    user_id bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

-- email_tokens
CREATE TABLE email_tokens (
    user_id bigint NOT NULL,
    kind text NOT NULL,
    code_hash text NOT NULL,
    email character varying(254) NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT email_tokens_kind_check CHECK ((kind = ANY (ARRAY['verify'::text, 'reset'::text])))
);

-- nodes
CREATE TABLE nodes (
    id BIGSERIAL NOT NULL,
    owner_user_id bigint NOT NULL,
    parent_id bigint,
    kind character varying(16) NOT NULL,
    name text NOT NULL,
    ord bigint NOT NULL,
    device_key text,
    content text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    created_by bigint NOT NULL,
    CONSTRAINT nodes_check CHECK ((((kind)::text = 'SCRIPT'::text) OR (content IS NULL))),
    CONSTRAINT nodes_check1 CHECK ((((kind)::text = 'FOLDER'::text) OR (device_key IS NULL))),
    CONSTRAINT nodes_kind_check CHECK (kind IN ('FOLDER','SCRIPT'))
);

-- processes
CREATE TABLE processes (
    uid text NOT NULL,
    type character varying(16) NOT NULL,
    owner_user_id bigint NOT NULL,
    node_id bigint,
    device_key text NOT NULL,
    cmd text NOT NULL,
    args text[] DEFAULT '{}'::text[] NOT NULL,
    env text[] DEFAULT '{}'::text[] NOT NULL,
    cwd text DEFAULT ''::text NOT NULL,
    rows smallint DEFAULT 0 NOT NULL,
    cols smallint DEFAULT 0 NOT NULL,
    status character varying(16) DEFAULT 'PENDING'::character varying NOT NULL,
    pid integer,
    exit_code integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    started_at timestamp with time zone,
    finished_at timestamp with time zone,
    updated_at timestamp with time zone,
    started_by bigint NOT NULL,
    kill_requested_at timestamp with time zone,
    kill_forced boolean DEFAULT false NOT NULL,
    dir_node_id bigint,
    CONSTRAINT processes_status_check CHECK (status IN ('PENDING','PROCESS','COMPLETED','FAILED','DROPPED')),
    CONSTRAINT processes_type_check CHECK (type IN ('EXEC','EDIT'))
);

-- update_bundles
CREATE TABLE update_bundles (
    id BIGSERIAL NOT NULL,
    kind text NOT NULL,
    owner text NOT NULL,
    version text NOT NULL,
    note text DEFAULT ''::text NOT NULL,
    sha text DEFAULT ''::text NOT NULL,
    created_by bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT update_bundles_kind_check CHECK ((kind = ANY (ARRAY['build'::text, 'common'::text])))
);

-- update_deployments
CREATE TABLE update_deployments (
    id BIGSERIAL NOT NULL,
    bundle_id bigint,
    main_key text NOT NULL,
    sub_key text NOT NULL,
    version text NOT NULL,
    sha text NOT NULL,
    result text DEFAULT 'running'::text NOT NULL,
    started_by bigint,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    ended_at timestamp with time zone,
    rollback_result text DEFAULT ''::text NOT NULL,
    auto_rollback boolean DEFAULT false NOT NULL,
    uses_sig text DEFAULT ''::text NOT NULL,
    msg text DEFAULT ''::text NOT NULL,
    CONSTRAINT update_deployments_result_check CHECK ((result = ANY (ARRAY['running'::text, 'ok'::text, 'fail'::text, 'cancel'::text]))),
    CONSTRAINT update_deployments_rollback_result_check CHECK ((rollback_result = ANY (ARRAY[''::text, 'running'::text, 'ok'::text, 'fail'::text, 'cancel'::text])))
);

-- update_devices
CREATE TABLE update_devices (
    main_key text NOT NULL,
    memo text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    api_key_hash text DEFAULT ''::text NOT NULL,
    api_key_enc bytea,
    key_issued_at timestamp with time zone
);

-- update_files
CREATE TABLE update_files (
    bundle_id bigint NOT NULL,
    scope text NOT NULL,
    sub_key text DEFAULT ''::text NOT NULL,
    path text NOT NULL,
    size bigint NOT NULL,
    sha text NOT NULL,
    updated_by bigint,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    mode integer DEFAULT 420 NOT NULL,
    CONSTRAINT update_files_check CHECK (((scope = 'sub'::text) = (sub_key <> ''::text))),
    CONSTRAINT update_files_scope_check CHECK ((scope = ANY (ARRAY['main'::text, 'sub'::text])))
);

-- update_locks
CREATE TABLE update_locks (
    id BIGSERIAL NOT NULL,
    bundle_id bigint NOT NULL,
    via_build_id bigint,
    sha text NOT NULL,
    locked_by bigint,
    locked_at timestamp with time zone DEFAULT now() NOT NULL
);

-- update_step_runs
CREATE TABLE update_step_runs (
    id BIGSERIAL NOT NULL,
    deployment_id bigint,
    bundle_id bigint,
    main_key text NOT NULL,
    sub_key text NOT NULL,
    version text NOT NULL,
    list text NOT NULL,
    step_id text NOT NULL,
    step_kind text NOT NULL,
    result text DEFAULT 'running'::text NOT NULL,
    exit_code integer,
    log_tail text DEFAULT ''::text NOT NULL,
    log_file text DEFAULT ''::text NOT NULL,
    started_by bigint,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    ended_at timestamp with time zone,
    CONSTRAINT update_step_runs_list_check CHECK ((list = ANY (ARRAY['deploy'::text, 'rollback'::text]))),
    CONSTRAINT update_step_runs_result_check CHECK ((result = ANY (ARRAY['wait'::text, 'running'::text, 'ok'::text, 'fail'::text, 'timeout'::text, 'cancel'::text, 'skip'::text]))),
    CONSTRAINT update_step_runs_step_kind_check CHECK ((step_kind = ANY (ARRAY['script'::text, 'builtin'::text])))
);

-- update_uses
CREATE TABLE update_uses (
    bundle_id bigint NOT NULL,
    common_id bigint NOT NULL,
    ord integer DEFAULT 0 NOT NULL
);

-- updaters
CREATE TABLE updaters (
    main_key text NOT NULL,
    sub_key text NOT NULL,
    label text DEFAULT ''::text NOT NULL,
    memo text DEFAULT ''::text NOT NULL,
    os text DEFAULT ''::text NOT NULL,
    arch text DEFAULT ''::text NOT NULL,
    install_dir text DEFAULT ''::text NOT NULL,
    installed_version text DEFAULT ''::text NOT NULL,
    last_seen_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

-- user_sessions
CREATE TABLE user_sessions (
    id text NOT NULL,
    user_id bigint NOT NULL,
    user_agent text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL
);

-- user_settings
CREATE TABLE user_settings (
    user_id bigint NOT NULL,
    key text NOT NULL,
    value jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

-- users
CREATE TABLE users (
    id BIGSERIAL NOT NULL,
    identification character varying(256) NOT NULL,
    password character varying(256) NOT NULL,
    nickname character varying(64) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone,
    perms text[] DEFAULT '{}'::text[] NOT NULL,
    worker_limit integer DEFAULT 3 NOT NULL,
    suspended_at timestamp with time zone,
    email character varying(254) DEFAULT ''::character varying NOT NULL,
    email_verified_at timestamp with time zone,
    signup_expires_at timestamp with time zone
);

-- video_positions
CREATE TABLE video_positions (
    user_id bigint NOT NULL,
    instance text NOT NULL,
    path text NOT NULL,
    pos double precision NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

-- worker_instances
CREATE TABLE worker_instances (
    main_key text NOT NULL,
    sub_key text NOT NULL,
    first_seen timestamp with time zone DEFAULT now() NOT NULL,
    last_seen timestamp with time zone DEFAULT now() NOT NULL,
    os text DEFAULT ''::text NOT NULL,
    label text DEFAULT ''::text NOT NULL
);
-- 키·제약
ALTER TABLE devices
    ADD CONSTRAINT devices_pkey PRIMARY KEY (main_key);
ALTER TABLE email_attempts
    ADD CONSTRAINT email_attempts_pkey PRIMARY KEY (id);
ALTER TABLE email_tokens
    ADD CONSTRAINT email_tokens_pkey PRIMARY KEY (user_id, kind);
ALTER TABLE nodes
    ADD CONSTRAINT nodes_pkey PRIMARY KEY (id);
ALTER TABLE processes
    ADD CONSTRAINT processes_pkey PRIMARY KEY (uid);
ALTER TABLE update_bundles
    ADD CONSTRAINT update_bundles_kind_owner_version_key UNIQUE (kind, owner, version);
ALTER TABLE update_bundles
    ADD CONSTRAINT update_bundles_pkey PRIMARY KEY (id);
ALTER TABLE update_deployments
    ADD CONSTRAINT update_deployments_pkey PRIMARY KEY (id);
ALTER TABLE update_devices
    ADD CONSTRAINT update_devices_pkey PRIMARY KEY (main_key);
ALTER TABLE update_files
    ADD CONSTRAINT update_files_pkey PRIMARY KEY (bundle_id, scope, sub_key, path);
ALTER TABLE update_locks
    ADD CONSTRAINT update_locks_pkey PRIMARY KEY (id);
ALTER TABLE update_step_runs
    ADD CONSTRAINT update_step_runs_pkey PRIMARY KEY (id);
ALTER TABLE update_uses
    ADD CONSTRAINT update_uses_pkey PRIMARY KEY (bundle_id, common_id);
ALTER TABLE updaters
    ADD CONSTRAINT updaters_pkey PRIMARY KEY (main_key, sub_key);
ALTER TABLE user_sessions
    ADD CONSTRAINT user_sessions_pkey PRIMARY KEY (id);
ALTER TABLE user_settings
    ADD CONSTRAINT user_settings_pkey PRIMARY KEY (user_id, key);
ALTER TABLE users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);
ALTER TABLE video_positions
    ADD CONSTRAINT video_positions_pkey PRIMARY KEY (user_id, instance, path);
ALTER TABLE worker_instances
    ADD CONSTRAINT worker_instances_pkey PRIMARY KEY (main_key, sub_key);

-- 인덱스
CREATE INDEX idx_devices_owner ON devices USING btree (owner_user_id);
CREATE INDEX idx_email_attempts_user ON email_attempts USING btree (user_id, created_at);
CREATE INDEX idx_nodes_children ON nodes USING btree (parent_id, ord);
CREATE INDEX idx_nodes_device ON nodes USING btree (device_key) WHERE (device_key IS NOT NULL);
CREATE INDEX idx_nodes_owner ON nodes USING btree (owner_user_id);
CREATE INDEX idx_processes_active ON processes USING btree (device_key) WHERE status IN ('PENDING','PROCESS');
CREATE INDEX idx_processes_device ON processes USING btree (device_key);
CREATE INDEX idx_processes_dir_node ON processes USING btree (dir_node_id) WHERE (dir_node_id IS NOT NULL);
CREATE INDEX idx_processes_owner ON processes USING btree (owner_user_id);
CREATE INDEX idx_update_deployments_bundle ON update_deployments USING btree (bundle_id);
CREATE INDEX idx_update_deployments_instance ON update_deployments USING btree (main_key, sub_key);
CREATE INDEX idx_update_locks_bundle ON update_locks USING btree (bundle_id);
CREATE INDEX idx_update_step_runs_deployment ON update_step_runs USING btree (deployment_id);
CREATE INDEX idx_update_step_runs_instance ON update_step_runs USING btree (main_key, sub_key);
CREATE INDEX idx_update_uses_common ON update_uses USING btree (common_id);
CREATE INDEX idx_user_sessions_user ON user_sessions USING btree (user_id);
CREATE UNIQUE INDEX uq_users_email ON users USING btree (lower((email)::text)) WHERE ((email)::text <> ''::text);
CREATE UNIQUE INDEX uq_users_identification ON users USING btree (lower((identification)::text)) WHERE ((identification)::text <> ''::text);
CREATE UNIQUE INDEX uq_users_nickname ON users USING btree (lower((nickname)::text));

-- 외래 키
ALTER TABLE devices
    ADD CONSTRAINT devices_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE email_attempts
    ADD CONSTRAINT email_attempts_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE email_tokens
    ADD CONSTRAINT email_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE nodes
    ADD CONSTRAINT nodes_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id);
ALTER TABLE nodes
    ADD CONSTRAINT nodes_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES users(id);
ALTER TABLE nodes
    ADD CONSTRAINT nodes_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES nodes(id) ON DELETE CASCADE;
ALTER TABLE processes
    ADD CONSTRAINT processes_dir_node_id_fkey FOREIGN KEY (dir_node_id) REFERENCES nodes(id) ON DELETE SET NULL;
ALTER TABLE processes
    ADD CONSTRAINT processes_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES users(id);
ALTER TABLE processes
    ADD CONSTRAINT processes_started_by_fkey FOREIGN KEY (started_by) REFERENCES users(id);
ALTER TABLE update_bundles
    ADD CONSTRAINT update_bundles_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE update_deployments
    ADD CONSTRAINT update_deployments_bundle_id_fkey FOREIGN KEY (bundle_id) REFERENCES update_bundles(id) ON DELETE SET NULL;
ALTER TABLE update_deployments
    ADD CONSTRAINT update_deployments_started_by_fkey FOREIGN KEY (started_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE update_files
    ADD CONSTRAINT update_files_bundle_id_fkey FOREIGN KEY (bundle_id) REFERENCES update_bundles(id) ON DELETE CASCADE;
ALTER TABLE update_files
    ADD CONSTRAINT update_files_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE update_locks
    ADD CONSTRAINT update_locks_bundle_id_fkey FOREIGN KEY (bundle_id) REFERENCES update_bundles(id) ON DELETE CASCADE;
ALTER TABLE update_locks
    ADD CONSTRAINT update_locks_locked_by_fkey FOREIGN KEY (locked_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE update_locks
    ADD CONSTRAINT update_locks_via_build_id_fkey FOREIGN KEY (via_build_id) REFERENCES update_bundles(id) ON DELETE SET NULL;
ALTER TABLE update_step_runs
    ADD CONSTRAINT update_step_runs_bundle_id_fkey FOREIGN KEY (bundle_id) REFERENCES update_bundles(id) ON DELETE SET NULL;
ALTER TABLE update_step_runs
    ADD CONSTRAINT update_step_runs_deployment_id_fkey FOREIGN KEY (deployment_id) REFERENCES update_deployments(id) ON DELETE CASCADE;
ALTER TABLE update_step_runs
    ADD CONSTRAINT update_step_runs_started_by_fkey FOREIGN KEY (started_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE update_uses
    ADD CONSTRAINT update_uses_bundle_id_fkey FOREIGN KEY (bundle_id) REFERENCES update_bundles(id) ON DELETE CASCADE;
ALTER TABLE update_uses
    ADD CONSTRAINT update_uses_common_id_fkey FOREIGN KEY (common_id) REFERENCES update_bundles(id) ON DELETE RESTRICT;
ALTER TABLE updaters
    ADD CONSTRAINT updaters_main_key_fkey FOREIGN KEY (main_key) REFERENCES update_devices(main_key) ON DELETE CASCADE;
ALTER TABLE user_sessions
    ADD CONSTRAINT user_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE user_settings
    ADD CONSTRAINT user_settings_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE video_positions
    ADD CONSTRAINT video_positions_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

-- 함수: 표가 있어야 SQL 함수 본문 검사가 통과하므로 맨 끝
-- +goose StatementBegin
CREATE FUNCTION update_uses_sig(p_bundle bigint) RETURNS text
    LANGUAGE sql STABLE
    AS $$
    SELECT COALESCE(string_agg(c.id::text || ':' || c.sha, ',' ORDER BY c.id), '')
    FROM update_uses u JOIN update_bundles c ON c.id = u.common_id
    WHERE u.bundle_id = p_bundle
$$;

-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION update_lockable(p_bundle bigint) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT EXISTS (
        SELECT 1 FROM update_deployments d JOIN update_bundles b ON b.id = d.bundle_id
        WHERE d.bundle_id = p_bundle AND d.result = 'ok' AND d.sha = b.sha AND d.uses_sig = update_uses_sig(p_bundle)
    )
$$;
-- +goose StatementEnd

-- S3(카드로 판정)에서 다시 씀 — 지금은 "내 것만": 주인이면 40, 아니면 0. 이름·인자·반환형은 쿼리·Go가 부르므로 그대로
-- +goose StatementBegin
CREATE FUNCTION node_permission(p_user bigint, p_node bigint) RETURNS smallint
    LANGUAGE sql STABLE
    AS $$
    SELECT (CASE
        WHEN (SELECT n.owner_user_id FROM nodes n WHERE n.id = p_node) = p_user THEN 40
        ELSE 0
    END)::smallint
$$;
-- +goose StatementEnd

-- S3(카드로 판정)에서 다시 씀 — 지금은 "내 것만": 주인이면 40, 아니면 node_id가 있으면 node_permission, 없으면 0
-- +goose StatementBegin
CREATE FUNCTION process_permission(p_user bigint, p_uid text) RETURNS smallint
    LANGUAGE sql STABLE
    AS $$
    SELECT (CASE
        WHEN p.owner_user_id = p_user THEN 40
        WHEN p.node_id IS NOT NULL THEN node_permission(p_user, p.node_id)
        ELSE 0
    END)::smallint
    FROM processes p
    WHERE p.uid = p_uid
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION IF EXISTS process_permission(bigint, text);
DROP FUNCTION IF EXISTS node_permission(bigint, bigint);
DROP FUNCTION IF EXISTS update_lockable(bigint);
DROP FUNCTION IF EXISTS update_uses_sig(bigint);
DROP TABLE IF EXISTS video_positions;
DROP TABLE IF EXISTS user_settings;
DROP TABLE IF EXISTS user_sessions;
DROP TABLE IF EXISTS email_tokens;
DROP TABLE IF EXISTS email_attempts;
DROP TABLE IF EXISTS updaters;
DROP TABLE IF EXISTS update_devices;
DROP TABLE IF EXISTS update_step_runs;
DROP TABLE IF EXISTS update_deployments;
DROP TABLE IF EXISTS update_locks;
DROP TABLE IF EXISTS update_uses;
DROP TABLE IF EXISTS update_files;
DROP TABLE IF EXISTS update_bundles;
DROP TABLE IF EXISTS processes;
DROP TABLE IF EXISTS nodes;
DROP TABLE IF EXISTS worker_instances;
DROP TABLE IF EXISTS devices;
DROP TABLE IF EXISTS users;

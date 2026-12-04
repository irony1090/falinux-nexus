// deskmove: 옛 supervisor DB -> desk DB 복사 도구(M-2, 안 A = 복사만). 규칙 = vault REF-react-rework-m.md "M-1(옮김 규칙)"
package main

import (
	"context"
	"database/sql"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/url"
	"os"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/joho/godotenv"
	"github.com/pressly/goose/v3"

	"nexus/internal/desk/db/migrations"
)

// 그대로 복사하는 표(순서는 실행 때 FK로 다시 정함)
var copyTables = []string{
	"users", "user_sessions", "user_settings", "devices", "worker_instances", "nodes", "processes", "video_positions",
	"updaters", "update_bundles", "update_files", "update_devices", "update_deployments", "update_step_runs", "update_uses", "update_locks",
	"email_tokens", "email_attempts",
}

// 옮기지 않는 옛 표(보드·타일·공유 = 버림, M-Q3)
var skipTables = map[string]bool{"tile_trees": true, "node_shares": true, "process_shares": true, "goose_db_version": true}

// 옛 표에만 있어도 되는 칸(버림)
var dropCols = map[string]map[string]bool{"nodes": {"position_x": true, "position_y": true}}

// 자료형이 달라진 칸의 SELECT 식
var casts = map[string]map[string]string{"nodes": {"ord": "ord::bigint"}}

type column struct {
	name, typ string
	needed    bool // 기본값 없음 + NOT NULL = 값을 꼭 줘야 함
}

func main() {
	envPath := flag.String("env", "", "old supervisor env file (DB_HOST, DB_PORT, DB_USER, DB_PASS, DB_NAME)")
	to := flag.String("to", "", "target (desk) database name")
	from := flag.String("from", "", "source database name (default: DB_NAME in the env file)")
	checkOnly := flag.Bool("check", false, "check only: change nothing")
	drop := flag.Bool("drop", false, "drop the target database first if it already holds data")
	flag.Parse()
	if err := run(*envPath, *from, *to, *checkOnly, *drop); err != nil {
		fmt.Fprintln(os.Stderr, "FAILED:", err)
		os.Exit(1)
	}
}

func run(envPath, from, to string, checkOnly, drop bool) error {
	if envPath == "" || to == "" {
		return errors.New("usage: deskmove -env <old supervisor env> -to <new db name> [-from <old db name>] [-check] [-drop]")
	}
	cfg, err := godotenv.Read(envPath)
	if err != nil {
		return fmt.Errorf("read env: %w", err)
	}
	if from == "" {
		from = cfg["DB_NAME"]
	}
	if from == "" || cfg["DB_USER"] == "" || cfg["DB_HOST"] == "" {
		return errors.New("env file needs DB_HOST, DB_USER, DB_PASS, DB_NAME")
	}
	if from == to {
		return errors.New("source and target database are the same")
	}
	port := cfg["DB_PORT"]
	if port == "" {
		port = "5432"
	}
	dsn := func(db string) string {
		u := url.URL{Scheme: "postgres", User: url.UserPassword(cfg["DB_USER"], cfg["DB_PASS"]), Host: cfg["DB_HOST"] + ":" + port, Path: "/" + db}
		return u.String()
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Minute)
	defer cancel()

	src, err := pgx.Connect(ctx, dsn(from))
	if err != nil {
		return fmt.Errorf("connect source %q: %w", from, err)
	}
	defer src.Close(ctx)

	fmt.Printf("source=%s target=%s host=%s:%s\n", from, to, cfg["DB_HOST"], port)
	exists, err := precheck(ctx, src, to)
	if err != nil {
		return err
	}
	if checkOnly {
		fmt.Println("CHECK OK (nothing changed)")
		return nil
	}

	if exists {
		used, err := targetUsed(ctx, dsn(to))
		if err != nil {
			return err
		}
		if used && !drop {
			return fmt.Errorf("target %q already holds data (use -drop to drop it and copy again)", to)
		}
		if used {
			fmt.Printf("drop database %s\n", to)
			if _, err := src.Exec(ctx, "DROP DATABASE "+pgx.Identifier{to}.Sanitize()); err != nil {
				return fmt.Errorf("drop target: %w", err)
			}
			exists = false
		}
	}
	if !exists {
		fmt.Printf("create database %s\n", to)
		if _, err := src.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{to}.Sanitize()+" TEMPLATE template0 ENCODING 'UTF8'"); err != nil {
			return fmt.Errorf("create target: %w", err)
		}
	}
	if err := migrate(dsn(to)); err != nil {
		return err
	}

	dst, err := pgx.Connect(ctx, dsn(to))
	if err != nil {
		return fmt.Errorf("connect target %q: %w", to, err)
	}
	defer dst.Close(ctx)
	return copyAll(ctx, src, dst)
}

// 바꾸기 전에 볼 것: 모르는 옛 표·소수 순서·DB 만들 권한. 돌려주는 값 = 대상 DB가 이미 있는지
func precheck(ctx context.Context, src *pgx.Conn, to string) (bool, error) {
	var ver int64
	if err := src.QueryRow(ctx, "SELECT max(version_id) FROM goose_db_version").Scan(&ver); err != nil {
		return false, fmt.Errorf("source goose version: %w", err)
	}
	fmt.Printf("source goose version = %d\n", ver)

	known := map[string]bool{}
	for _, t := range copyTables {
		known[t] = true
	}
	tables, err := list(ctx, src, "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")
	if err != nil {
		return false, err
	}
	have := map[string]bool{}
	for _, t := range tables {
		have[t] = true
		if !known[t] && !skipTables[t] {
			return false, fmt.Errorf("source table %q is not in the copy list or the skip list", t)
		}
	}
	for _, t := range copyTables {
		if !have[t] {
			return false, fmt.Errorf("source table %q is missing", t)
		}
	}

	var frac int64
	if err := src.QueryRow(ctx, "SELECT count(*) FROM nodes WHERE ord <> trunc(ord)").Scan(&frac); err != nil {
		return false, err
	}
	if frac > 0 {
		return false, fmt.Errorf("nodes.ord has %d fractional values (cannot become bigint)", frac)
	}

	var exists, canCreate bool
	if err := src.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1)", to).Scan(&exists); err != nil {
		return false, err
	}
	if err := src.QueryRow(ctx, "SELECT rolcreatedb OR rolsuper FROM pg_roles WHERE rolname = current_user").Scan(&canCreate); err != nil {
		return false, err
	}
	fmt.Printf("target exists = %v, role can create database = %v\n", exists, canCreate)
	if !exists && !canCreate {
		return false, fmt.Errorf("role cannot create database %q: create it first as a superuser (owner = this role) or grant CREATEDB", to)
	}
	return exists, nil
}

// 대상 DB에 회원이나 탁자가 이미 있으면 "쓰는 중"
func targetUsed(ctx context.Context, dsn string) (bool, error) {
	c, err := pgx.Connect(ctx, dsn)
	if err != nil {
		return false, fmt.Errorf("connect target: %w", err)
	}
	defer c.Close(ctx)
	for _, t := range []string{"users", "boards"} {
		var has bool
		if err := c.QueryRow(ctx, "SELECT to_regclass('public.' || $1) IS NOT NULL", t).Scan(&has); err != nil {
			return false, err
		}
		if !has {
			continue
		}
		var n int64
		if err := c.QueryRow(ctx, "SELECT count(*) FROM "+pgx.Identifier{t}.Sanitize()).Scan(&n); err != nil {
			return false, err
		}
		if n > 0 {
			return true, nil
		}
	}
	return false, nil
}

func migrate(dsn string) error {
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		return err
	}
	defer db.Close()
	goose.SetBaseFS(migrations.FS)
	if err := goose.SetDialect("postgres"); err != nil {
		return err
	}
	if err := goose.Up(db, "."); err != nil {
		return fmt.Errorf("goose up: %w", err)
	}
	return nil
}

// 옛 DB는 읽기 전용 스냅샷 하나, 새 DB는 트랜잭션 하나: 행 수가 전부 맞아야 COMMIT하므로
// 중간에 실패하면 새 DB에는 빈 표만 남는다(다시 돌릴 수 있음). 옛 DB에는 쓰지 않는다.
func copyAll(ctx context.Context, src, dst *pgx.Conn) error {
	if _, err := src.Exec(ctx, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"); err != nil {
		return err
	}
	defer src.Exec(context.Background(), "ROLLBACK")
	if _, err := dst.Exec(ctx, "BEGIN"); err != nil {
		return err
	}
	done := false
	defer func() {
		if !done {
			dst.Exec(context.Background(), "ROLLBACK")
		}
	}()

	order, err := fkOrder(ctx, dst)
	if err != nil {
		return err
	}
	fmt.Printf("%-22s %10s %10s\n", "table", "source", "copied")
	for _, t := range order {
		sel, cols, err := plan(ctx, src, dst, t)
		if err != nil {
			return err
		}
		var want int64
		if err := src.QueryRow(ctx, "SELECT count(*) FROM "+pgx.Identifier{t}.Sanitize()).Scan(&want); err != nil {
			return err
		}
		got, err := pipe(ctx, src, dst,
			fmt.Sprintf("COPY (SELECT %s FROM %s) TO STDOUT", sel, pgx.Identifier{t}.Sanitize()),
			fmt.Sprintf("COPY %s (%s) FROM STDIN", pgx.Identifier{t}.Sanitize(), cols))
		if err != nil {
			return fmt.Errorf("copy %s: %w", t, err)
		}
		fmt.Printf("%-22s %10d %10d\n", t, want, got)
		if got != want {
			return fmt.Errorf("copy %s: row count differs (source %d, copied %d)", t, want, got)
		}
	}
	if err := fixSequences(ctx, dst, order); err != nil {
		return err
	}
	if _, err := dst.Exec(ctx, "COMMIT"); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	done = true
	fmt.Println("MOVE OK")
	return nil
}

// 복사할 표를 FK 부모가 먼저 오게 늘어놓는다(자기 참조는 COPY 한 번 안에서 풀리므로 뺀다)
func fkOrder(ctx context.Context, dst *pgx.Conn) ([]string, error) {
	rows, err := dst.Query(ctx, `SELECT conrelid::regclass::text, confrelid::regclass::text FROM pg_constraint
		WHERE contype = 'f' AND connamespace = 'public'::regnamespace AND conrelid <> confrelid`)
	if err != nil {
		return nil, err
	}
	want := map[string]bool{}
	for _, t := range copyTables {
		want[t] = true
	}
	deps := map[string]map[string]bool{}
	for rows.Next() {
		var child, parent string
		if err := rows.Scan(&child, &parent); err != nil {
			return nil, err
		}
		if !want[child] {
			continue
		}
		if !want[parent] {
			return nil, fmt.Errorf("table %s references %s, which is not copied", child, parent)
		}
		if deps[child] == nil {
			deps[child] = map[string]bool{}
		}
		deps[child][parent] = true
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	var order []string
	placed := map[string]bool{}
	for len(order) < len(copyTables) {
		progress := false
		for _, t := range copyTables {
			if placed[t] {
				continue
			}
			ready := true
			for p := range deps[t] {
				if !placed[p] {
					ready = false
				}
			}
			if ready {
				order, placed[t], progress = append(order, t), true, true
			}
		}
		if !progress {
			return nil, errors.New("foreign keys between copied tables form a cycle")
		}
	}
	return order, nil
}

// 표 하나의 SELECT 식과 칸 목록. 양쪽 모양이 약속(dropCols·casts)과 다르면 멈춘다
func plan(ctx context.Context, src, dst *pgx.Conn, table string) (sel, cols string, err error) {
	sc, err := columns(ctx, src, table)
	if err != nil {
		return "", "", err
	}
	dc, err := columns(ctx, dst, table)
	if err != nil {
		return "", "", err
	}
	if len(dc) == 0 {
		return "", "", fmt.Errorf("target table %q is missing", table)
	}
	srcType := map[string]string{}
	for _, c := range sc {
		srcType[c.name] = c.typ
	}
	inTarget := map[string]bool{}
	var sels, names []string
	for _, c := range dc {
		inTarget[c.name] = true
		st, ok := srcType[c.name]
		if !ok {
			if c.needed {
				return "", "", fmt.Errorf("%s.%s exists only in the target and has no default", table, c.name)
			}
			continue
		}
		expr := pgx.Identifier{c.name}.Sanitize()
		if st != c.typ {
			cast, ok := casts[table][c.name]
			if !ok {
				return "", "", fmt.Errorf("%s.%s type differs (source %s, target %s) and no cast is defined", table, c.name, st, c.typ)
			}
			expr = cast
		}
		sels, names = append(sels, expr), append(names, pgx.Identifier{c.name}.Sanitize())
	}
	for _, c := range sc {
		if !inTarget[c.name] && !dropCols[table][c.name] {
			return "", "", fmt.Errorf("%s.%s exists only in the source and is not in the drop list", table, c.name)
		}
	}
	return strings.Join(sels, ", "), strings.Join(names, ", "), nil
}

func columns(ctx context.Context, c *pgx.Conn, table string) ([]column, error) {
	rows, err := c.Query(ctx, `SELECT column_name, udt_name, column_default IS NULL AND is_nullable = 'NO' AND is_identity = 'NO'
		FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`, table)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (column, error) {
		var col column
		err := r.Scan(&col.name, &col.typ, &col.needed)
		return col, err
	})
}

// COPY TO(옛 DB) -> COPY FROM(새 DB)를 글자 형식으로 잇는다: 자료형(jsonb·배열·bytea)을 해석하지 않고 그대로 넘김
func pipe(ctx context.Context, src, dst *pgx.Conn, out, in string) (int64, error) {
	pr, pw := io.Pipe()
	errc := make(chan error, 1)
	go func() {
		_, err := src.PgConn().CopyTo(ctx, pw, out)
		pw.CloseWithError(err)
		errc <- err
	}()
	tag, err := dst.PgConn().CopyFrom(ctx, pr, in)
	pr.CloseWithError(err) // 받는 쪽이 먼저 실패하면 보내는 쪽을 풀어 준다
	if serr := <-errc; serr != nil && err == nil {
		err = serr
	}
	return tag.RowsAffected(), err
}

// 복사한 표의 id 순번을 가장 큰 id 뒤로 맞춘다(안 하면 새 행이 옛 id와 부딪힘)
func fixSequences(ctx context.Context, dst *pgx.Conn, tables []string) error {
	type seqCol struct{ table, col, seq string }
	rows, err := dst.Query(ctx, `SELECT table_name, column_name, pg_get_serial_sequence(quote_ident(table_name), column_name)
		FROM information_schema.columns
		WHERE table_schema = 'public' AND table_name = ANY($1) AND pg_get_serial_sequence(quote_ident(table_name), column_name) IS NOT NULL`, tables)
	if err != nil {
		return err
	}
	seqs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (seqCol, error) {
		var s seqCol
		err := r.Scan(&s.table, &s.col, &s.seq)
		return s, err
	})
	if err != nil {
		return err
	}
	sort.Slice(seqs, func(i, j int) bool { return seqs[i].seq < seqs[j].seq })
	for _, s := range seqs {
		t, c := pgx.Identifier{s.table}.Sanitize(), pgx.Identifier{s.col}.Sanitize()
		var next int64
		q := fmt.Sprintf("SELECT setval($1, COALESCE((SELECT max(%s) FROM %s), 1), (SELECT max(%s) FROM %s) IS NOT NULL)", c, t, c, t)
		if err := dst.QueryRow(ctx, q, s.seq).Scan(&next); err != nil {
			return fmt.Errorf("setval %s: %w", s.seq, err)
		}
		fmt.Printf("sequence %-40s -> %d\n", s.seq, next)
	}
	return nil
}

func list(ctx context.Context, c *pgx.Conn, q string) ([]string, error) {
	rows, err := c.Query(ctx, q)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

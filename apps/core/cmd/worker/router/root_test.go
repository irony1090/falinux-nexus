//go:build !windows

package router

import (
	"archive/zip"
	"bytes"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"nexus/internal/manager"
	"nexus/internal/protocol"
)

// S4-1(링크 거절) — 임시 폴더에 뿌리(share) 안·밖 링크를 만들고 판정과 처리기를 확인

type tree struct{ base, share string }

// p: base 아래 경로(글자 그대로 이음 — filepath.Join은 `..`을 지워 버림)
func (t tree) p(rel string) string { return t.base + "/" + rel }

func newTree(t *testing.T) tree {
	t.Helper()
	base, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	tr := tree{base: base, share: base + "/share"}
	for _, d := range []string{"share/sub", "share/pack", "outside/dir", "shareX"} {
		if err := os.MkdirAll(tr.p(d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	for _, f := range []string{"share/a.txt", "share/sub/b.txt", "share/pack/x.txt", "outside/secret.txt", "outside/dir/deep.txt", "shareX/x.txt"} {
		if err := os.WriteFile(tr.p(f), []byte("content-of-"+f), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	for link, target := range map[string]string{
		"share/in_dir":     "sub",
		"share/in_file":    "a.txt",
		"share/in_abs":     tr.p("share/sub"),
		"share/in_chain":   "in_chain2",
		"share/in_chain2":  "in_dir",
		"share/out_dir":    "../outside",
		"share/out_file":   tr.p("outside/secret.txt"),
		"share/out_chain":  "out_chain2",
		"share/out_chain2": "out_dir",
		"share/out_back":   "../outside/back", // 밖을 거쳐 다시 안으로 = 실제 경로는 안
		"outside/back":     "../share/sub",
		"share/dang_in":    "nowhere",
		"share/dang_out":   tr.p("outside/none"),
		"share/loop":       "loop",
		"share/pack/in":    "../a.txt",
		"share/pack/out":   "../../outside/secret.txt",
		"share/pack/outd":  "../../outside/dir",
		"rootlink":         "share",
	} {
		if err := os.Symlink(target, tr.p(link)); err != nil {
			t.Fatal(err)
		}
	}
	return tr
}

func TestUnderRoot(t *testing.T) {
	tr := newTree(t)
	cases := []struct {
		root, path string // base 기준. "=" 로 시작하면 글자 그대로
		ok         bool
	}{
		{"share", "share", true},
		{"share", "share/a.txt", true},
		{"share", "share/sub/b.txt", true},
		{"share", "share/./sub", true},
		{"share", "share/in_dir", true},
		{"share", "share/in_dir/b.txt", true},
		{"share", "share/in_file", true},
		{"share", "share/in_abs/b.txt", true},
		{"share", "share/in_chain/b.txt", true},
		{"share", "share/out_back/b.txt", true},
		// 아직 없는 경로 = 있는 가장 가까운 상위로
		{"share", "share/new.txt", true},
		{"share", "share/sub/no/such/file", true},
		{"share", "share/in_dir/new.txt", true},
		{"share", "share/out_dir/new.txt", false},
		{"share", "share/out_dir/no/such/file", false},
		// 밖
		{"share", "outside", false},
		{"share", "outside/secret.txt", false},
		{"share", "shareX/x.txt", false},
		{"share", "share/out_dir", false},
		{"share", "share/out_dir/secret.txt", false},
		{"share", "share/out_file", false},
		{"share", "share/out_chain/secret.txt", false},
		{"share", `share\a.txt`, false}, // Linux에서 `\`는 이름 글자 — 뿌리의 형제 파일
		// 확인할 수 없는 것
		{"share", "share/dang_in", false},
		{"share", "share/dang_out", false},
		{"share", "share/dang_out/x", false},
		{"share", "share/loop", false},
		{"share", "share/loop/x", false},
		{"share", "share/a.txt/x", false},
		{"share", "share/sub/../a.txt", false}, // `..`은 모양만으로 거절
		{"share", "=share/a.txt", false},       // 상대 경로
		{"share", "=", false},
		{"share", "=/", false},
		// root 빈 값 = 제한 없음
		{"=", "outside/secret.txt", true},
		{"=", "share/out_dir", true},
		{"=", "share/dang_out", true},
		{"=", "=relative/..", true},
		// 뿌리 자체가 링크·밖을 가리키는 링크(주인이 그 링크를 공유)·파일
		{"rootlink", "share/a.txt", true},
		{"rootlink", "rootlink/sub", true},
		{"rootlink", "outside", false},
		{"share/out_dir", "share/out_dir/secret.txt", true},
		{"share/out_dir", "share/a.txt", false},
		{"share/a.txt", "share/a.txt", true},
		{"share/a.txt", "share/in_file", true},
		{"share/a.txt", "share/sub/b.txt", false},
		{"share/out_file", "share/out_file", true},
		{"share/gone", "share/gone/x", true},
		{"share/dang_out", "share/dang_out", false},
		{"=/", "outside/secret.txt", true},
		{"=relative", "share/a.txt", false},
	}
	abs := func(s string) string {
		if len(s) > 0 && s[0] == '=' {
			return s[1:]
		}
		return tr.p(s)
	}
	for _, c := range cases {
		err := underRoot(abs(c.root), abs(c.path))
		if (err == nil) != c.ok {
			t.Errorf("underRoot(%q, %q) = %v, 허용이어야 %v", c.root, c.path, err, c.ok)
		}
		var de dirError
		if err != nil && (!errors.As(err, &de) || de.code != protocol.DirErrOutside) {
			t.Errorf("underRoot(%q, %q): 에러는 outside 하나여야 함, %v", c.root, c.path, err)
		}
	}
}

// followLinks(Windows junction용)를 symlink로 확인 — 결과가 EvalSymlinks와 같아야 함
func TestFollowLinks(t *testing.T) {
	tr := newTree(t)
	isLink := func(m fs.FileMode) bool { return m&fs.ModeSymlink != 0 }
	for _, p := range []string{"share", "share/a.txt", "share/in_dir/b.txt", "share/in_abs/b.txt", "share/in_chain/b.txt",
		"share/out_dir/dir/deep.txt", "share/out_file", "share/out_chain/secret.txt", "share/out_back/b.txt", "share/pack/outd/deep.txt", "rootlink/in_dir"} {
		want, err := filepath.EvalSymlinks(tr.p(p))
		if err != nil {
			t.Fatal(p, err)
		}
		got, err := followLinks(tr.p(p), isLink)
		if err != nil || got != want {
			t.Errorf("followLinks(%q) = %q, %v — want %q", p, got, err, want)
		}
	}
	if got, err := followLinks("/", isLink); err != nil || got != "/" {
		t.Errorf("followLinks(/) = %q, %v", got, err)
	}
	for _, p := range []string{"share/dang_out", "share/loop", "share/no-such"} {
		if got, err := followLinks(tr.p(p), isLink); err == nil {
			t.Errorf("followLinks(%q) = %q, 에러여야 함", p, got)
		}
	}
}

func call[T any](t *testing.T, h func(protocol.Frame) (any, error), body any) T {
	t.Helper()
	req, err := protocol.NewRequest(1, "T", body)
	if err != nil {
		t.Fatal(err)
	}
	res, err := h(req)
	if err != nil {
		t.Fatal(err)
	}
	out, ok := res.(T)
	if !ok {
		t.Fatalf("응답 타입 %T", res)
	}
	return out
}

func testRouter() *workerRouter {
	return &workerRouter{dirs: newDirCache(), reads: manager.NewKeyValManager[string, *fileRead](), saves: manager.NewKeyValManager[string, *fileRecv]()}
}

func entry(es []protocol.DirEntry, name string) protocol.DirEntry {
	i := slices.IndexFunc(es, func(e protocol.DirEntry) bool { return e.Name == name })
	if i < 0 {
		return protocol.DirEntry{}
	}
	return es[i]
}

func TestDirListRoot(t *testing.T) {
	tr := newTree(t)
	r := testRouter()
	list := func(req protocol.DirListRequest) protocol.DirListResponse {
		return call[protocol.DirListResponse](t, r.dirList, req)
	}

	owner := list(protocol.DirListRequest{Path: tr.share})
	if e := entry(owner.Entries, "out_dir"); e.TargetPath != tr.p("outside") || e.LinkTarget != "../outside" || !e.TargetDir {
		t.Errorf("주인: out_dir 원본이 그대로여야 함 %+v", e)
	}

	got := list(protocol.DirListRequest{Path: tr.share, Root: tr.share})
	if got.Err != "" || got.Total != owner.Total {
		t.Fatalf("방문자 목록: %q total=%d(주인 %d) — 항목은 남아야 함", got.Err, got.Total, owner.Total)
	}
	for _, name := range []string{"out_dir", "out_file", "out_chain", "out_chain2", "dang_in", "dang_out", "loop"} {
		if e := entry(got.Entries, name); e.Kind != protocol.DirKindLink || e.TargetPath != "" || e.LinkTarget != "" || e.TargetDir || e.Exec {
			t.Errorf("밖·끊긴 링크 %s: 원본 값이 비어야 함 %+v", name, e)
		}
	}
	for _, name := range []string{"in_dir", "in_file", "in_abs", "in_chain", "out_back"} {
		if e := entry(got.Entries, name); e.TargetPath == "" || e.LinkTarget == "" {
			t.Errorf("안 링크 %s: 원본이 남아야 함 %+v", name, e)
		}
	}
	// 가린 것은 보낸 복사본뿐 — 같은 목록을 만든 뒤에도 보관 값은 그대로
	again := list(protocol.DirListRequest{Cursor: owner.Cursor})
	if entry(again.Entries, "out_dir").TargetPath == "" {
		t.Error("주인 목록의 보관 값이 바뀜")
	}

	for _, p := range []string{"share/out_dir", "share/out_chain", "outside", "share/dang_out"} {
		if got := list(protocol.DirListRequest{Path: tr.p(p), Root: tr.share}); got.Err != protocol.DirErrOutside || len(got.Entries) != 0 {
			t.Errorf("목록 %s: outside여야 함 %q 항목 %d", p, got.Err, len(got.Entries))
		}
	}
	if got := list(protocol.DirListRequest{Path: tr.p("share/in_dir"), Root: tr.share}); got.Err != "" || got.Total != 1 {
		t.Errorf("안 링크 폴더 목록: %q %d", got.Err, got.Total)
	}
	if got := list(protocol.DirListRequest{Path: tr.p("share/nope"), Root: tr.share}); got.Err != protocol.DirErrNotFound {
		t.Errorf("뿌리 안의 없는 폴더 = not_found, %q", got.Err)
	}
	if got := list(protocol.DirListRequest{Path: "", Root: tr.share}); got.Err != protocol.DirErrOutside {
		t.Errorf("최상위(빈 경로) = outside, %q", got.Err)
	}
	if got := list(protocol.DirListRequest{Path: "", Root: "/"}); got.Err != "" {
		t.Errorf("뿌리가 `/`면 최상위 허용, %q", got.Err)
	}
}

// 다음 페이지는 supervisor가 Root를 안 보냄 — 목록을 만든 요청의 Root가 적용돼야 함
func TestDirListRootNextPage(t *testing.T) {
	tr := newTree(t)
	r := testRouter()
	big := tr.p("share/big")
	if err := os.Mkdir(big, 0o755); err != nil {
		t.Fatal(err)
	}
	for i := range dirPageSize {
		if err := os.WriteFile(fmt.Sprintf("%s/f%04d", big, i), nil, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink(tr.p("outside/secret.txt"), big+"/zzz_out"); err != nil {
		t.Fatal(err)
	}
	first := call[protocol.DirListResponse](t, r.dirList, protocol.DirListRequest{Path: big, Root: tr.share})
	next := call[protocol.DirListResponse](t, r.dirList, protocol.DirListRequest{Cursor: first.Cursor, Offset: dirPageSize})
	if e := entry(next.Entries, "zzz_out"); e.Kind != protocol.DirKindLink || e.TargetPath != "" || e.LinkTarget != "" {
		t.Errorf("다음 페이지의 밖 링크 원본이 보임 %+v (err %q)", e, next.Err)
	}
	// 목록을 만든 뒤 그 폴더가 밖을 가리키는 링크로 바뀌면 다음 페이지 거절
	if err := os.Rename(big, tr.p("outside/big")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(tr.p("outside/big"), big); err != nil {
		t.Fatal(err)
	}
	if got := call[protocol.DirListResponse](t, r.dirList, protocol.DirListRequest{Cursor: first.Cursor}); got.Err != protocol.DirErrOutside {
		t.Errorf("바뀐 폴더의 다음 페이지 = outside, %q", got.Err)
	}
}

func TestDirExistsAndSuggestRoot(t *testing.T) {
	tr := newTree(t)
	r := testRouter()
	ex := call[protocol.DirExistsResponse](t, r.dirExists, protocol.DirExistsRequest{Path: tr.share, Names: []string{"a.txt", "out_file", "in_file", "no"}, Root: tr.share})
	if ex.Err != "" || len(ex.Found) != 3 {
		t.Fatalf("exists: %q %+v", ex.Err, ex.Found)
	}
	if e := entry(ex.Found, "out_file"); e.Size != 0 || e.ModTime != 0 {
		t.Errorf("밖 링크는 크기·시각 없이 %+v", e)
	}
	if e := entry(ex.Found, "in_file"); e.Size == 0 {
		t.Errorf("안 링크는 원본 크기 %+v", e)
	}
	if got := call[protocol.DirExistsResponse](t, r.dirExists, protocol.DirExistsRequest{Path: tr.p("share/out_dir"), Names: []string{"secret.txt"}, Root: tr.share}); got.Err != protocol.DirErrOutside || len(got.Found) != 0 {
		t.Errorf("밖 링크 폴더 exists = outside, %q %+v", got.Err, got.Found)
	}
	if got := call[protocol.DirExistsResponse](t, r.dirExists, protocol.DirExistsRequest{Path: tr.p("share/out_dir"), Names: []string{"secret.txt"}}); got.Err != "" || len(got.Found) != 1 {
		t.Errorf("주인 exists는 그대로, %q %+v", got.Err, got.Found)
	}

	if got := suggestDir(protocol.DirSuggestRequest{Dir: tr.p("share/out_dir"), Max: 10, Root: tr.share}); got.Err != protocol.DirErrOutside || len(got.Items) != 0 {
		t.Errorf("suggest 밖 = outside, %q %+v", got.Err, got.Items)
	}
	if got := suggestDir(protocol.DirSuggestRequest{Dir: tr.p("share/in_dir"), Root: tr.share}); got.Err != "" {
		t.Errorf("suggest 안 링크, %q", got.Err)
	}
	if got := suggestDir(protocol.DirSuggestRequest{Dir: tr.p("share/out_dir"), Max: 10}); got.Err != "" || len(got.Items) == 0 {
		t.Errorf("주인 suggest는 그대로, %q %+v", got.Err, got.Items)
	}
}

// zipNames: FILE_OPEN(Names) 뒤 끝까지 읽어 zip 안의 이름과 내용
func zipNames(t *testing.T, r *workerRouter, req protocol.FileOpenRequest) (map[string]string, string) {
	t.Helper()
	open := call[protocol.FileOpenResponse](t, r.fileOpen, req)
	if open.Err != "" {
		return nil, open.Err
	}
	defer r.closeRead(req.ReadID)
	var buf bytes.Buffer
	for {
		part := call[protocol.FileReadResponse](t, r.fileReadChunk, protocol.FileReadRequest{ReadID: req.ReadID, Offset: int64(buf.Len()), Max: 4096})
		buf.Write(part.Data)
		if part.EOF {
			break
		}
	}
	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatal(err)
	}
	out := map[string]string{}
	for _, f := range zr.File {
		rc, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		var b bytes.Buffer
		b.ReadFrom(rc)
		rc.Close()
		out[f.Name] = b.String()
	}
	return out, ""
}

func TestFileOpenRoot(t *testing.T) {
	tr := newTree(t)
	r := testRouter()
	open := func(path, root string) string {
		res := call[protocol.FileOpenResponse](t, r.fileOpen, protocol.FileOpenRequest{ReadID: "one", Path: path, Root: root})
		r.closeRead("one")
		return res.Err
	}
	for p, want := range map[string]string{
		"share/a.txt": "", "share/in_file": "", "share/out_file": protocol.DirErrOutside, "share/out_dir/secret.txt": protocol.DirErrOutside,
		"outside/secret.txt": protocol.DirErrOutside, "share/dang_out": protocol.DirErrOutside, "share/nope": protocol.DirErrNotFound,
	} {
		if got := open(tr.p(p), tr.share); got != want {
			t.Errorf("open %s = %q, want %q", p, got, want)
		}
	}
	if got := open(tr.p("share/out_file"), ""); got != "" {
		t.Errorf("주인 open = %q", got)
	}

	got, errCode := zipNames(t, r, protocol.FileOpenRequest{ReadID: "z1", Path: tr.share, Names: []string{"pack"}, Root: tr.share})
	if errCode != "" || got["pack/x.txt"] == "" || got["pack/in"] != "content-of-share/a.txt" {
		t.Errorf("zip 방문자: 안 파일·안 링크는 담김 %q %v", errCode, got)
	}
	for _, name := range []string{"pack/out", "pack/outd", "pack/outd/"} {
		if _, ok := got[name]; ok {
			t.Errorf("zip 방문자: 밖 링크 %s 가 담김", name)
		}
	}
	got, _ = zipNames(t, r, protocol.FileOpenRequest{ReadID: "z2", Path: tr.share, Names: []string{"pack"}})
	if got["pack/out"] != "content-of-outside/secret.txt" {
		t.Errorf("zip 주인: 파일 링크는 지금처럼 원본이 담김 %v", got)
	}
	for _, names := range [][]string{{"out_dir"}, {"out_file"}, {"a.txt", "out_chain"}} {
		if _, errCode := zipNames(t, r, protocol.FileOpenRequest{ReadID: "z3", Path: tr.share, Names: names, Root: tr.share}); errCode != protocol.DirErrOutside {
			t.Errorf("zip 고른 항목 %v = outside, %q", names, errCode)
		}
	}
	if _, errCode := zipNames(t, r, protocol.FileOpenRequest{ReadID: "z4", Path: tr.p("share/out_dir"), Names: []string{"dir"}, Root: tr.share}); errCode != protocol.DirErrOutside {
		t.Errorf("zip 폴더 자체가 밖 링크 = outside, %q", errCode)
	}
	// 고른 항목이 안 폴더 링크면 따라감
	got, errCode = zipNames(t, r, protocol.FileOpenRequest{ReadID: "z5", Path: tr.share, Names: []string{"in_dir"}, Root: tr.share})
	if errCode != "" || got["in_dir/b.txt"] != "content-of-share/sub/b.txt" {
		t.Errorf("zip 안 폴더 링크 %q %v", errCode, got)
	}
}

func TestFileInitRoot(t *testing.T) {
	tr := newTree(t)
	r := testRouter()
	initReq := func(dir, name, root string) protocol.FileInitResponse {
		res := call[protocol.FileInitResponse](t, r.fileInit, protocol.FileInitRequest{TransferID: "t", Name: name, DestPath: dir, Size: 3, Abs: true, Root: root})
		call[any](t, func(f protocol.Frame) (any, error) { _, err := r.fileAbort(f); return 0, err }, protocol.FileAbortRequest{TransferID: "t"})
		return res
	}
	if res := initReq(tr.share, "n.txt", tr.share); !res.Accept {
		t.Errorf("뿌리 안 올리기 거절 %+v", res)
	}
	if res := initReq(tr.p("share/in_dir"), "n.txt", tr.share); !res.Accept {
		t.Errorf("안 링크 폴더 올리기 거절 %+v", res)
	}
	for _, d := range []string{"share/out_dir", "outside", "share/dang_out"} {
		if res := initReq(tr.p(d), "n.txt", tr.share); res.Accept || res.Code != protocol.FileErrOutside {
			t.Errorf("올리기 %s = outside, %+v", d, res)
		}
	}
	if res := initReq(tr.p("share/out_dir"), "n.txt", ""); !res.Accept {
		t.Errorf("주인 올리기는 그대로 %+v", res)
	}
	// .part가 밖을 가리키는 링크(있는 파일·없는 파일) — 쓰기가 따라가면 안 됨
	for name, target := range map[string]string{"p1": tr.p("outside/secret.txt"), "p2": tr.p("outside/made")} {
		if err := os.Symlink(target, tr.p("share/"+name+".part")); err != nil {
			t.Fatal(err)
		}
		if res := initReq(tr.share, name, tr.share); res.Accept || res.Code != protocol.FileErrOutside {
			t.Errorf(".part 링크 %s = outside, %+v", name, res)
		}
	}
	if b, _ := os.ReadFile(tr.p("outside/secret.txt")); string(b) != "content-of-outside/secret.txt" {
		t.Errorf("밖 파일이 바뀜 %q", b)
	}
	if _, err := os.Stat(tr.p("outside/made")); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("밖에 파일이 생김 %v", err)
	}
}

func TestCheckExecRoot(t *testing.T) {
	tr := newTree(t)
	spec := func(cmd, cwd string, args ...string) protocol.ProcessSpec {
		return protocol.ProcessSpec{Cmd: cmd, Cwd: cwd, Args: args, Root: tr.share}
	}
	in, out := tr.p("share/a.txt"), tr.p("share/out_file")
	cases := []struct {
		name            string
		spec            protocol.ProcessSpec
		token, editFile bool
		ok              bool
	}{
		{"안 파일 실행", spec(in, tr.share), false, false, true},
		{"cwd가 밖 링크", spec(in, tr.p("share/out_dir")), false, false, false},
		{"cmd가 밖 링크", spec(out, tr.share), false, false, false},
		{"셸: cmd는 안 봄", spec("/bin/sh", tr.share), true, false, true},
		{"셸: cwd가 밖 링크", spec("/bin/sh", tr.p("share/out_dir")), true, false, false},
		{"편집 대상 안", spec("vi", tr.share, in), true, true, true},
		{"편집 대상 밖 링크", spec("vi", tr.share, out), true, true, false},
		{"편집 새 파일", spec("vi", tr.share, tr.p("share/new.txt")), true, true, true},
		{"편집 대상이 끊긴 링크", spec("vi", tr.share, tr.p("share/dang_out")), true, true, false},
	}
	for _, c := range cases {
		if err := checkExecRoot(c.spec, c.token, c.editFile); (err == nil) != c.ok {
			t.Errorf("%s: %v", c.name, err)
		}
	}
	owner := spec(out, tr.p("share/out_dir"))
	owner.Root = ""
	if err := checkExecRoot(owner, false, false); err != nil {
		t.Errorf("주인 실행은 그대로: %v", err)
	}
}

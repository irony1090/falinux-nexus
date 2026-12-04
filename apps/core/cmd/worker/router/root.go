package router

import (
	"cmp"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"nexus/internal/protocol"
)

// S4-1(링크 거절) — 방문자 요청의 Root(공유 뿌리) 확인. 판정은 underRoot 한 곳 → REF-react-rework-s3.md

var errOutside = dirError{protocol.DirErrOutside, "노드를 찾을 수 없습니다"}

const maxLinkHops = 255

// underRoot: path의 실제 경로(링크를 다 푼 것)가 root의 실제 경로이거나 그 아래인지. root "" = 제한 없음.
// 확인하지 못하는 것(끊긴 링크·권한·`..` 등)도 전부 errOutside — 밖의 경로가 에러 글에 실리거나 있고 없음이 드러나지 않게
func underRoot(root, path string) error {
	if root == "" {
		return nil
	}
	r, err := resolveReal(root)
	if err != nil {
		return errOutside
	}
	p, err := resolveReal(path)
	if err != nil {
		return errOutside
	}
	rel, err := filepath.Rel(r, p) // Windows는 대소문자 무시, 드라이브가 다르면 에러
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return errOutside
	}
	return nil
}

// underRootOrTop: 목록·자동완성 — 빈 경로는 최상위(Linux `/`). Windows 드라이브 목록은 경로가 아니라 root가 있으면 거절
func underRootOrTop(root, path string) error { return underRoot(root, cmp.Or(path, topPath)) }

// resolveReal: 실제 경로. 아직 없는 끝부분(올릴 파일·새 파일)은 있는 가장 가까운 상위를 실제 경로로 바꾼 뒤 그대로 붙인다.
// 재발 방지: 끊긴 링크는 에러 — 그대로 붙이면 쓰기가 링크를 따라가 밖에 파일을 만든다
func resolveReal(path string) (string, error) {
	if v := filepath.VolumeName(path); v != "" && v == path { // Windows `C:` = 그 드라이브 루트
		path += string(filepath.Separator)
	}
	// `..`은 Clean이 링크를 보지 않고 지워 실제로 열리는 곳과 달라질 수 있음
	if !filepath.IsAbs(path) || slices.Contains(strings.Split(filepath.ToSlash(path), "/"), "..") || oddPath(path) {
		return "", errOutside
	}
	p, rest := filepath.Clean(path), ""
	for {
		real, err := realPath(p)
		if err == nil {
			return filepath.Join(real, rest), nil
		}
		if !errors.Is(err, fs.ErrNotExist) {
			return "", err
		}
		if _, lerr := os.Lstat(p); !errors.Is(lerr, fs.ErrNotExist) {
			return "", err // p는 있는데 원본이 없음 = 끊긴 링크
		}
		up := filepath.Dir(p)
		if up == p {
			return "", err
		}
		rest, p = filepath.Join(filepath.Base(p), rest), up
	}
}

// followLinks: 위에서부터 조각마다 링크를 원본으로 바꿔 링크 없는 경로를 만든다 — EvalSymlinks가 안 따라가는 Windows junction용
func followLinks(path string, isLink func(fs.FileMode) bool) (string, error) {
	sep := string(filepath.Separator)
	for hops := 0; hops <= maxLinkHops; hops++ {
		path = filepath.Clean(path)
		vol := filepath.VolumeName(path)
		parts := strings.Split(strings.TrimPrefix(path[len(vol):], sep), sep)
		cur, followed := vol+sep, false
		for i, part := range parts {
			next := filepath.Join(cur, part)
			fi, err := os.Lstat(next)
			if err != nil {
				return "", err
			}
			if isLink(fi.Mode()) {
				if t, err := os.Readlink(next); err == nil { // 안 읽히는 reparse point(클라우드 파일 등)는 링크가 아님
					switch {
					case filepath.IsAbs(t):
					case t != "" && os.IsPathSeparator(t[0]): // Windows `\x` = 같은 드라이브의 루트부터
						t = vol + t
					default:
						t = filepath.Join(cur, t)
					}
					path, followed = filepath.Join(append([]string{t}, parts[i+1:]...)...), true
					break
				}
			}
			cur = next
		}
		if !followed {
			return cur, nil
		}
	}
	return "", errors.New("링크가 너무 깊습니다")
}

// hideOutside: 링크 원본이 뿌리 안이라고 확인되지 않으면 원본에 관한 값을 싣지 않는다(항목은 남김 = 화면에는 끊긴 링크)
func hideOutside(root string, e *protocol.DirEntry) {
	if root == "" || e.Kind != protocol.DirKindLink || (e.TargetPath != "" && underRoot(root, e.Path) == nil) {
		return
	}
	e.TargetPath, e.LinkTarget, e.TargetDir, e.Exec = "", "", false, false
}

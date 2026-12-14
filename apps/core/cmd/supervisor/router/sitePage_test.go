package router

import (
	"strings"
	"testing"
)

// PP(공개 페이지) 렌더 — 공개 페이지가 앱과 같은 출처라 원시 HTML·javascript: 링크가 나가면 안 된다
func TestRenderSitePageMDSafe(t *testing.T) {
	out := string(renderSitePageMD("# 제목\n\n<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n<img src=x onerror=alert(1)>\n\n| a | b |\n|---|---|\n| 1 | 2 |\n"))
	for _, bad := range []string{"<script", "javascript:", "onerror"} {
		if strings.Contains(out, bad) {
			t.Errorf("렌더 결과에 %q가 있음:\n%s", bad, out)
		}
	}
	for _, want := range []string{"<h1 id=", "<table>", "<td>1</td>"} {
		if !strings.Contains(out, want) {
			t.Errorf("렌더 결과에 %q가 없음:\n%s", want, out)
		}
	}
}

func TestSitePageSlugRe(t *testing.T) {
	for _, s := range []string{"push", "a", "a-b", "x1", strings.Repeat("a", 64)} {
		if !sitePageSlugRe.MatchString(s) {
			t.Errorf("%q 거부됨", s)
		}
	}
	for _, s := range []string{"", "-a", "a-", "A", "a_b", "a.md", "a/b", strings.Repeat("a", 65)} {
		if sitePageSlugRe.MatchString(s) {
			t.Errorf("%q 허용됨", s)
		}
	}
}

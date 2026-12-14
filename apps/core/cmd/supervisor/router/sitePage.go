package router

import (
	"bytes"
	"errors"
	"html/template"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
)

// PP(공개 페이지) — 관리자가 쓰는 md 문서. /page/{slug} = 읽는 화면, /page/{slug}.md = 원문. 결정 → REF-public-page.md

const (
	sitePageBodyMax  = 262144 // 바이트, DB CHECK와 같음
	sitePageTitleMax = 120
	pushGuideSlug    = "push" // PP-4(사용법 주소): 공개면 셸에 NEXUS_PUSH_GUIDE
)

var sitePageSlugRe = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$`) // DB CHECK와 같음

// 원시 HTML은 넣지 않는다(goldmark 기본 = 안전: 원시 HTML 빼고 javascript: 같은 링크 막음) — 공개 페이지가 앱과 같은 출처라서
var sitePageMD = goldmark.New(
	goldmark.WithExtensions(extension.GFM),
	goldmark.WithParserOptions(parser.WithAutoHeadingID()),
)

type sitePageItem struct {
	ID        int64  `json:"id"`
	Slug      string `json:"slug"`
	Title     string `json:"title"`
	Public    bool   `json:"public"`
	Size      int32  `json:"size"` // 본문 바이트
	UpdatedAt int64  `json:"updatedAt"`
}

type sitePageResponse struct {
	sitePageItem
	Body string `json:"body"`
}

type sitePageCreateRequest struct {
	Slug  string `json:"slug"`
	Title string `json:"title"`
	Body  string `json:"body"`
}

type sitePagePatchRequest struct {
	Slug   *string `json:"slug"`
	Title  *string `json:"title"`
	Body   *string `json:"body"`
	Public *bool   `json:"public"`
}

type sitePagePreviewRequest struct {
	Body string `json:"body"`
}

var sitePageFilters = map[string]func(sitePageItem) bool{
	"public":  func(p sitePageItem) bool { return p.Public },
	"private": func(p sitePageItem) bool { return !p.Public },
}

func (r *supervisorRouter) mountSitePages(api *echo.Group, e *echo.Echo) {
	g := api.Group("/admin/pages")
	g.GET("", r.adminListPages)
	g.POST("", r.adminCreatePage)
	g.POST("/preview", r.adminPreviewPage)
	g.GET("/:id", r.adminGetPage)
	g.PATCH("/:id", r.adminPatchPage)
	g.DELETE("/:id", r.adminDeletePage)
	e.GET("/page/:slug", r.servePage) // /api 밖 — 로그인 없이 읽는 주소(PP-7)
}

// ===== 관리자 API =====

func (r *supervisorRouter) adminListPages(c echo.Context) error {
	r.requireAdmin(c)
	rows, err := TxQueries(c).ListSitePages(c.Request().Context())
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	all := make([]sitePageItem, len(rows))
	for i, p := range rows {
		all[i] = sitePageItem{ID: p.ID, Slug: p.Slug, Title: p.Title, Public: p.Public, Size: p.Size, UpdatedAt: unixOf(p.UpdatedAt)}
	}
	lq := parseListQuery(c)
	match := func(p sitePageItem) bool { return containsFold(p.Slug, lq.Q) || containsFold(p.Title, lq.Q) }
	return c.JSON(200, pageList(all, lq, match, sitePageFilters))
}

func (r *supervisorRouter) adminGetPage(c echo.Context) error {
	r.requireAdmin(c)
	return c.JSON(200, sitePageOut(requireSitePage(c)))
}

func (r *supervisorRouter) adminCreatePage(c echo.Context) error {
	uid := r.requireAdmin(c)
	body := bindBody[sitePageCreateRequest](c)
	slug, title := checkSitePageSlug(body.Slug), checkSitePageTitle(body.Title)
	checkSitePageBody(body.Body)
	p, err := TxQueries(c).CreateSitePage(c.Request().Context(), supervisordb.CreateSitePageParams{
		Slug: slug, Title: title, Body: body.Body, UpdatedBy: pgtype.Int8{Int64: uid, Valid: true},
	})
	sitePageSaveErr(err)
	return c.JSON(201, sitePageOut(p))
}

func (r *supervisorRouter) adminPatchPage(c echo.Context) error {
	uid := r.requireAdmin(c)
	body := bindBody[sitePagePatchRequest](c)
	p := requireSitePage(c)
	if body.Slug != nil {
		p.Slug = checkSitePageSlug(*body.Slug)
	}
	if body.Title != nil {
		p.Title = checkSitePageTitle(*body.Title)
	}
	if body.Body != nil {
		checkSitePageBody(*body.Body)
		p.Body = *body.Body
	}
	if body.Public != nil {
		p.Public = *body.Public
	}
	out, err := TxQueries(c).UpdateSitePage(c.Request().Context(), supervisordb.UpdateSitePageParams{
		ID: p.ID, Slug: p.Slug, Title: p.Title, Body: p.Body, Public: p.Public, UpdatedBy: pgtype.Int8{Int64: uid, Valid: true},
	})
	sitePageSaveErr(err)
	return c.JSON(200, sitePageOut(out))
}

func (r *supervisorRouter) adminDeletePage(c echo.Context) error {
	r.requireAdmin(c)
	n, err := TxQueries(c).DeleteSitePage(c.Request().Context(), sitePageIDParam(c))
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if n == 0 {
		panic(web.Err(404, "페이지를 찾을 수 없습니다"))
	}
	return c.NoContent(204)
}

// adminPreviewPage: 편집 카드 미리보기 — 읽는 화면과 같은 렌더러(화면에 md 라이브러리를 두지 않음)
func (r *supervisorRouter) adminPreviewPage(c echo.Context) error {
	r.requireAdmin(c)
	body := bindBody[sitePagePreviewRequest](c)
	checkSitePageBody(body.Body)
	return c.JSON(200, map[string]string{"html": string(renderSitePageMD(body.Body))})
}

// ===== 검사 =====

func checkSitePageSlug(raw string) string {
	s := strings.TrimSpace(raw)
	if !sitePageSlugRe.MatchString(s) {
		panic(web.Err(400, "주소는 영문 소문자·숫자·-만 쓰고 -로 시작하거나 끝날 수 없습니다(64자까지)"))
	}
	return s
}

func checkSitePageTitle(raw string) string {
	t := strings.TrimSpace(raw)
	if n := utf8.RuneCountInString(t); n < 1 || n > sitePageTitleMax {
		panic(web.Err(400, "제목은 1~%d자입니다", sitePageTitleMax))
	}
	return t
}

func checkSitePageBody(b string) {
	if len(b) > sitePageBodyMax {
		panic(web.Err(400, "본문은 %dKB까지입니다", sitePageBodyMax/1024))
	}
	if strings.ContainsRune(b, 0) || !utf8.ValidString(b) {
		panic(web.Err(400, "본문에 쓸 수 없는 문자가 있습니다"))
	}
}

func sitePageSaveErr(err error) {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		panic(web.Err(409, "같은 주소의 페이지가 있습니다"))
	}
	if errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(404, "페이지를 찾을 수 없습니다"))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
}

func sitePageIDParam(c echo.Context) int64 {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		panic(web.Err(400, "잘못된 페이지 id입니다"))
	}
	return id
}

func requireSitePage(c echo.Context) supervisordb.SitePage {
	p, err := TxQueries(c).GetSitePage(c.Request().Context(), sitePageIDParam(c))
	sitePageSaveErr(err)
	return p
}

func sitePageOut(p supervisordb.SitePage) sitePageResponse {
	return sitePageResponse{
		sitePageItem: sitePageItem{ID: p.ID, Slug: p.Slug, Title: p.Title, Public: p.Public, Size: int32(len(p.Body)), UpdatedAt: unixOf(p.UpdatedAt)},
		Body:         p.Body,
	}
}

func renderSitePageMD(md string) template.HTML {
	var buf bytes.Buffer
	if err := sitePageMD.Convert([]byte(md), &buf); err != nil {
		return template.HTML(template.HTMLEscapeString(md))
	}
	return template.HTML(buf.String()) // goldmark 안전 모드 출력
}

// ===== 읽는 화면 (로그인 없음) =====

// servePage: /page/{slug} = HTML, /page/{slug}.md = 원문(?download = 내려받기). 비공개는 관리자만, 그 밖엔 404(PP-5)
func (r *supervisorRouter) servePage(c echo.Context) error {
	slug, raw := strings.CutSuffix(c.Param("slug"), ".md")
	h := c.Response().Header()
	h.Set("Cache-Control", "no-cache") // 판 없음 — 저장하면 바로 보여야 함
	h.Set("X-Content-Type-Options", "nosniff")
	p, err := TxQueries(c).GetSitePageBySlug(c.Request().Context(), slug)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(500, "%v", err))
	}
	found := err == nil && (p.Public || r.isAdmin(c))
	if raw {
		if !found {
			return c.String(404, "404 page not found\n")
		}
		if c.QueryParams().Has("download") {
			h.Set("Content-Disposition", `attachment; filename="`+p.Slug+`.md"`)
		}
		return c.Blob(200, "text/plain; charset=utf-8", []byte(p.Body))
	}
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src * data:; base-uri 'none'; form-action 'none'")
	var buf bytes.Buffer
	if !found {
		if err := sitePageTmpl.Execute(&buf, sitePageView{Title: "페이지를 찾을 수 없습니다", Missing: true}); err != nil {
			panic(web.Err(500, "%v", err))
		}
		return c.HTMLBlob(404, buf.Bytes())
	}
	v := sitePageView{
		Title:   p.Title,
		Slug:    p.Slug,
		Updated: p.UpdatedAt.Time.Local().Format("2006-01-02 15:04"),
		Private: !p.Public,
		Body:    renderSitePageMD(p.Body),
	}
	if err := sitePageTmpl.Execute(&buf, v); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.HTMLBlob(200, buf.Bytes())
}

// isAdmin: 로그인 없이도 부르는 곳(비공개 페이지 읽기)에서 쓰는 관리자 판정 — 없으면 false
func (r *supervisorRouter) isAdmin(c echo.Context) bool {
	sess, guest, ok := r.currentLogin(c)
	if !ok || guest {
		return false
	}
	u, err := TxQueries(c).GetUser(c.Request().Context(), sess.Data.ID)
	return err == nil && slices.Contains(u.Perms, permAdmin)
}

// pushGuideEnv: 사용법 페이지(push)가 공개면 그 주소 — base = pushURLEnv와 같은 바깥 주소
func pushGuideEnv(c echo.Context, base string) []string {
	ok, err := TxQueries(c).SitePagePublic(c.Request().Context(), pushGuideSlug)
	if err != nil || !ok {
		return nil
	}
	return []string{"NEXUS_PUSH_GUIDE=" + base + "/page/" + pushGuideSlug}
}

type sitePageView struct {
	Title   string
	Slug    string
	Updated string
	Private bool
	Missing bool
	Body    template.HTML
}

// PP-6(읽는 화면): 디자인 최소 — 흰 바탕, 글 폭 720px, 스크립트 없음
var sitePageTmpl = template.Must(template.New("page").Parse(`<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{.Title}}</title>
<style>
body{margin:0;background:#fff;color:#1f2328;font-family:"Noto Sans KR",system-ui,sans-serif;font-size:16px;line-height:1.75;word-wrap:break-word}
main,footer{max-width:720px;margin:0 auto;padding:48px 20px 24px}
footer{padding:16px 20px 40px;border-top:1px solid #e3e7ec;display:flex;flex-wrap:wrap;gap:6px 16px;justify-content:space-between;color:#57606a;font-size:13px}
footer span{display:flex;gap:16px}
h1{font-size:30px;line-height:1.3;margin:0 0 6px}
.meta{margin:0 0 24px;color:#57606a;font-size:14px}
.private{display:inline-block;margin-left:8px;padding:0 8px;border-radius:10px;background:#fff4e5;color:#8a4b00;font-size:12px}
h2{font-size:21px;margin:32px 0 8px;padding-bottom:6px;border-bottom:1px solid #e3e7ec}
h3{font-size:18px;margin:24px 0 8px}
p,ul,ol,table,pre,blockquote{margin:0 0 16px}
ul,ol{padding-left:24px}
a{color:#1565c0}a:hover{color:#0d47a1}
code,pre{font-family:"JetBrains Mono","D2Coding",ui-monospace,monospace}
code{background:#eff2f5;padding:2px 5px;border-radius:4px;font-size:14px}
pre{background:#f6f8fa;border:1px solid #e3e7ec;border-radius:6px;padding:14px 16px;font-size:13px;line-height:1.6;overflow-x:auto}
pre code{background:none;padding:0;font-size:inherit}
table{border-collapse:collapse;font-size:15px;display:block;overflow-x:auto}
th,td{border:1px solid #d8dee4;padding:6px 12px;text-align:left}
th{background:#f6f8fa}
blockquote{padding:0 16px;color:#57606a;border-left:4px solid #d8dee4}
img{max-width:100%}
hr{border:0;border-top:1px solid #e3e7ec;margin:24px 0}
</style></head><body>
<main>
<h1>{{.Title}}</h1>
{{if .Missing}}<p class="meta">주소를 확인해 주세요.</p>{{else}}<p class="meta">마지막 수정 {{.Updated}}{{if .Private}}<span class="private">비공개 — 관리자만 봅니다</span>{{end}}</p>
{{.Body}}{{end}}
</main>
{{if not .Missing}}<footer><span>Nexus</span><span><a href="/page/{{.Slug}}.md">원문 md 보기</a><a href="/page/{{.Slug}}.md?download">md 내려받기</a></span></footer>{{end}}
</body></html>
`))

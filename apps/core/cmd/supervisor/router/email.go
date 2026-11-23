package router

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"html"
	"log"
	netmail "net/mail"
	"strings"
	"sync"
	"time"

	"nexus/cmd/supervisor/constants"
	superdb "nexus/internal/supervisor/db/gen"
	"nexus/internal/supervisor/mail"
	"nexus/internal/supervisor/store"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// 이메일 인증·비밀번호 재설정·아이디 찾기 → REF-email.md 메일-3(가입·인증)·메일-4(찾기)·메일-5(계정 탭)

const (
	signupTTL     = 24 * time.Hour   // 새 가입 인증 기한 = 인증 링크 기한(메일-Q6)
	verifyTTL     = 24 * time.Hour   // 계정 탭에서 주소 등록·변경 링크
	resetTTL      = 30 * time.Minute // 비밀번호 재설정 링크
	emailMax      = 254
	tokenKindVer  = "verify"
	tokenKindRst  = "reset"
	statusNeedVer = 428 // 로그인 거절 — 이메일 인증 전(정지 403과 구분해 화면이 재발송 버튼을 띄움)
	tokenGone     = "링크가 만료되었거나 이미 사용되었습니다"
	findSent      = "등록된 이메일이면 메일을 보냈습니다" // 계정이 있든 없든 같은 응답(주소 존재 여부 노출 방지)
)

func (router *supervisorRouter) mountEmail(g *echo.Group) {
	g.POST("/verify", router.verifyEmail)
	g.POST("/verify/resend", router.resendSignupMail)
	g.PUT("/email", router.changeEmail)
	g.POST("/password/reset-request", router.requestPasswordReset)
	g.POST("/password/reset", router.resetPassword)
	g.POST("/identification/find", router.findIdentification)
}

// ===== 주소 모양·중복 =====

// emailProblem: 표시 이름 없는 주소 하나, 도메인에 점. 문제없으면 ""
func emailProblem(s string) string {
	if s == "" {
		return "이메일을 입력하세요"
	}
	if len(s) > emailMax {
		return "이메일이 너무 깁니다"
	}
	a, err := netmail.ParseAddress(s)
	if err != nil || a.Address != s || !strings.Contains(s[strings.LastIndex(s, "@")+1:], ".") {
		return "이메일 형식이 아닙니다"
	}
	return ""
}

func requireEmail(s string) string {
	s = strings.TrimSpace(s)
	if p := emailProblem(s); p != "" {
		panic(web.Err(400, "%s", p))
	}
	return s
}

// emailTaken: 다른 계정(인증됐거나 새 가입 대기)이 쓰는 주소. exceptID = 자기 계정(없으면 0)
func emailTaken(c echo.Context, s string, exceptID int64) bool {
	taken, err := TxQueries(c).EmailTaken(c.Request().Context(), superdb.EmailTakenParams{Email: s, ExceptID: exceptID})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return taken
}

func requireFreeEmail(c echo.Context, s string, exceptID int64) {
	if emailTaken(c, s, exceptID) {
		panic(web.Err(400, "이미 쓰는 이메일입니다"))
	}
}

// ===== 토큰·링크 =====

func hashToken(t string) string {
	sum := sha256.Sum256([]byte(t))
	return hex.EncodeToString(sum[:])
}

// issueToken: 새 토큰 원문(메일에만 들어감). 같은 종류의 옛 토큰은 지운다 — 마지막 메일 링크만 유효
func issueToken(c echo.Context, userID int64, kind, email string, expires time.Time) string {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		panic(web.Err(500, "%v", err))
	}
	raw := base64.RawURLEncoding.EncodeToString(b)
	q, ctx := TxQueries(c), c.Request().Context()
	if err := q.DeleteEmailTokensOfUser(ctx, superdb.DeleteEmailTokensOfUserParams{UserID: userID, Kind: kind}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	if err := q.CreateEmailToken(ctx, superdb.CreateEmailTokenParams{
		TokenHash: hashToken(raw), UserID: userID, Kind: kind, Email: email,
		ExpiresAt: pgtype.Timestamptz{Time: expires, Valid: true},
	}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return raw
}

// takeToken: 1회용 — 맞는 토큰을 지우며 돌려준다. 없음·만료 = 400
func takeToken(c echo.Context, raw, kind string) superdb.EmailToken {
	if raw == "" {
		panic(web.Err(400, tokenGone))
	}
	t, err := TxQueries(c).TakeEmailToken(c.Request().Context(), superdb.TakeEmailTokenParams{TokenHash: hashToken(raw), Kind: kind})
	if errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(400, tokenGone))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return t
}

// pageLink: 메일 링크 = 프론트 페이지(PUBLIC_URL, 없으면 요청 Origin). API 직접 링크가 아닌 이유 = 메일 보안 검사기가 GET을 미리 열어 토큰을 써 버림
func pageLink(c echo.Context, path, token string) string {
	base := constants.GetEnv().PublicURL
	if base == "" {
		base = strings.TrimRight(c.Request().Header.Get("Origin"), "/")
	}
	if base == "" {
		base = c.Scheme() + "://" + c.Request().Host
	}
	return base + path + "?token=" + token
}

// ===== 발송 =====

// mailAfterCommit: 커밋 뒤 백그라운드로 보낸다(응답을 기다리게 하지 않음). 실패는 로그 — 키 만료(90일 미사용) 등을 여기서 알아챈다
func (router *supervisorRouter) mailAfterCommit(c echo.Context, m mail.Message) {
	AfterCommit(c, func() {
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
			defer cancel()
			if err := router.mail.Send(ctx, m); err != nil {
				log.Printf("[mail] 발송 실패 to=%s subject=%s: %v", m.To, m.Subject, err)
			}
		}()
	})
}

func mailBody(to, subject string, lines []string, link, linkLabel string) mail.Message {
	text := strings.Join(lines, "\n\n")
	var h strings.Builder
	for _, l := range lines {
		fmt.Fprintf(&h, "<p>%s</p>", html.EscapeString(l))
	}
	if link != "" {
		text += "\n\n" + link
		fmt.Fprintf(&h, `<p><a href="%s">%s</a></p><p style="color:#888;font-size:12px">%s</p>`,
			html.EscapeString(link), html.EscapeString(linkLabel), html.EscapeString(link))
	}
	foot := "본인이 요청하지 않았다면 이 메일을 무시하세요."
	text += "\n\n" + foot
	fmt.Fprintf(&h, `<p style="color:#888;font-size:12px">%s</p>`, foot)
	return mail.Message{To: to, Subject: "[Nexus] " + subject, Text: text, HTML: h.String()}
}

func (router *supervisorRouter) sendVerifyMail(c echo.Context, u superdb.User, email string, expires time.Time, signup bool) {
	link := pageLink(c, "/verify", issueToken(c, u.ID, tokenKindVer, email, expires))
	first := u.Nickname + "님, 이메일 주소 등록을 마치려면 아래 링크를 열어 주세요."
	if signup {
		first = u.Nickname + "님, 가입을 마치려면 아래 링크를 열어 이메일을 인증해 주세요. 인증 전에는 로그인할 수 없습니다."
	}
	until := "링크는 " + expires.Local().Format("2006-01-02 15:04") + "까지 쓸 수 있습니다."
	router.mailAfterCommit(c, mailBody(email, "이메일 인증", []string{first, until}, link, "이메일 인증하기"))
}

// ===== 발송 횟수 제한 =====

const mailWindow = time.Hour

// mailLimiter: 남이 아무 주소로 메일을 반복 발송시키면 도메인 평판이 떨어진다 — 키(계정·주소·IP)마다 간격·시간당 수 제한(메모리, 재시작 때 비워짐)
type mailLimiter struct {
	mu   sync.Mutex
	sent map[string][]time.Time
}

func newMailLimiter() *mailLimiter { return &mailLimiter{sent: map[string][]time.Time{}} }

// allow: gap 안에 보낸 적 없고 1시간 안에 max번 미만이면 기록하고 true
func (l *mailLimiter) allow(key string, gap time.Duration, max int) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	keep := l.sent[key][:0]
	for _, t := range l.sent[key] {
		if now.Sub(t) < mailWindow {
			keep = append(keep, t)
		}
	}
	if len(keep) >= max || (len(keep) > 0 && now.Sub(keep[len(keep)-1]) < gap) {
		l.sent[key] = keep
		return false
	}
	l.sent[key] = append(keep, now)
	return true
}

func (l *mailLimiter) prune() {
	l.mu.Lock()
	defer l.mu.Unlock()
	for k, ts := range l.sent {
		if len(ts) == 0 || time.Since(ts[len(ts)-1]) >= mailWindow {
			delete(l.sent, k)
		}
	}
}

// 제한은 실제 발송 때만 — 지키려는 게 도메인 평판이라. 로그 출력 모드(확인 스크립트가 계정을 많이 만듦)는 제한 없음
func (router *supervisorRouter) limitIP(c echo.Context) {
	if router.mail.Enabled() && !router.mailLimit.allow("ip:"+c.RealIP(), 0, 20) {
		panic(web.Err(429, "요청이 너무 많습니다. 잠시 뒤 다시 시도하세요"))
	}
}

func (router *supervisorRouter) limitUser(userID int64) {
	if router.mail.Enabled() && !router.mailLimit.allow(fmt.Sprintf("u:%d", userID), time.Minute, 5) {
		panic(web.Err(429, "메일을 방금 보냈습니다. 잠시 뒤 다시 시도하세요"))
	}
}

// limitAddr: 찾기 메일 — 넘쳐도 응답은 같게(조용히 안 보냄)
func (router *supervisorRouter) limitAddr(email string) bool {
	return !router.mail.Enabled() || router.mailLimit.allow("e:"+strings.ToLower(email), time.Minute, 5)
}

// ===== 새 가입 정리 =====

// sweepSignups: 기한 지난 새 가입 삭제 + 만료 토큰 정리(runLoginSweep 주기)
func (router *supervisorRouter) sweepSignups() {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	q := store.GetStorePool().Queries()
	if ids, err := q.DeleteExpiredSignups(ctx); err != nil {
		log.Printf("[mail] 미인증 가입 정리 실패: %v", err)
	} else if len(ids) > 0 {
		log.Printf("[mail] 미인증 가입 %d개 삭제: %v", len(ids), ids)
	}
	if err := q.DeleteExpiredEmailTokens(ctx); err != nil {
		log.Printf("[mail] 만료 토큰 정리 실패: %v", err)
	}
	router.mailLimit.prune()
}

// signupPending: 새 가입 인증 대기 중(기한 안). 기한 지난 건 없는 계정처럼 다룬다(sweep 전이라도)
func signupPending(u superdb.User) (pending, expired bool) {
	if !u.SignupExpiresAt.Valid {
		return false, false
	}
	return true, !time.Now().Before(u.SignupExpiresAt.Time)
}

// ===== 핸들러 =====

type tokenRequest struct {
	Token string `json:"token"`
}

type emailRequest struct {
	Email string `json:"email"`
}

type resetRequest struct {
	Token    string `json:"token"`
	Password string `json:"password" validate:"required"`
}

// verifyEmail: 링크 페이지가 부른다(로그인 없이). 새 가입이면 대기 해제, 아니면 주소 확정
func (router *supervisorRouter) verifyEmail(c echo.Context) error {
	var body tokenRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	t := takeToken(c, body.Token, tokenKindVer)
	u := requireUser(c, t.UserID)
	signup, _ := signupPending(u)
	requireFreeEmail(c, t.Email, u.ID)
	if _, err := TxQueries(c).SetUserEmailVerified(c.Request().Context(), superdb.SetUserEmailVerifiedParams{ID: u.ID, Email: t.Email}); err != nil {
		panic(dbWriteErr(err))
	}
	return c.JSON(200, map[string]any{"signup": signup})
}

// resendSignupMail: 로그인 화면의 재발송 — 아이디·비밀번호가 맞아야 함(남의 주소로 반복 발송 방지)
func (router *supervisorRouter) resendSignupMail(c echo.Context) error {
	var body userSignRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if err := c.Validate(&body); err != nil {
		panic(web.Err(400, "아이디·비밀번호를 입력하세요"))
	}
	u, err := TxQueries(c).GetUserByIdentification(c.Request().Context(), strings.TrimSpace(body.Identification))
	ok := err == nil
	if ok {
		ok, _ = checkPassword(u.Password, body.Password)
	}
	pending, expired := signupPending(u)
	if !ok || expired {
		panic(web.Err(400, "존재하지 않는 계정입니다"))
	}
	if !pending {
		panic(web.Err(400, "이미 인증된 계정입니다"))
	}
	router.limitUser(u.ID)
	router.sendVerifyMail(c, u, u.Email, u.SignupExpiresAt.Time, true)
	return c.JSON(200, map[string]any{})
}

// changeEmail: 계정 탭 — 새 주소로 인증 메일. 인증 전까지 지금 주소 그대로(메일-Q2(기존 회원))
func (router *supervisorRouter) changeEmail(c echo.Context) error {
	sess := router.requireSession(c)
	var body emailRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	email := requireEmail(body.Email)
	u := requireUser(c, sess.Data.ID)
	if strings.EqualFold(u.Email, email) && u.EmailVerifiedAt.Valid {
		panic(web.Err(400, "이미 인증된 주소입니다"))
	}
	requireFreeEmail(c, email, u.ID)
	router.limitUser(u.ID)
	router.sendVerifyMail(c, u, email, time.Now().Add(verifyTTL), false)
	return c.JSON(200, map[string]any{})
}

// findTarget: 찾기 메일 받을 계정(인증된 주소·정지 아님). 없거나 제한에 걸리면 ok=false — 응답은 호출자가 같게
func (router *supervisorRouter) findTarget(c echo.Context) (superdb.User, bool) {
	router.limitIP(c)
	var body emailRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	email := requireEmail(body.Email)
	u, err := TxQueries(c).GetUserByVerifiedEmail(c.Request().Context(), email)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && u.SuspendedAt.Valid) {
		return u, false
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return u, router.limitAddr(u.Email)
}

func (router *supervisorRouter) requestPasswordReset(c echo.Context) error {
	if u, ok := router.findTarget(c); ok {
		expires := time.Now().Add(resetTTL)
		link := pageLink(c, "/reset", issueToken(c, u.ID, tokenKindRst, u.Email, expires))
		router.mailAfterCommit(c, mailBody(u.Email, "비밀번호 재설정", []string{
			u.Nickname + "님, 아래 링크에서 새 비밀번호를 정해 주세요. 링크는 30분 동안 한 번만 쓸 수 있습니다.",
			"비밀번호를 바꾸면 로그인한 모든 기기에서 로그아웃됩니다.",
		}, link, "비밀번호 재설정하기"))
	}
	return c.JSON(200, map[string]any{"message": findSent})
}

// resetPassword: 토큰 확인 -> 저장 -> 모든 기기 로그아웃(setPassword keep="")
func (router *supervisorRouter) resetPassword(c echo.Context) error {
	var body resetRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if err := c.Validate(&body); err != nil {
		panic(web.Err(400, "새 비밀번호를 입력하세요"))
	}
	t := takeToken(c, body.Token, tokenKindRst)
	u := requireUser(c, t.UserID)
	if !strings.EqualFold(u.Email, t.Email) || !u.EmailVerifiedAt.Valid { // 요청 뒤 주소가 바뀜
		panic(web.Err(400, tokenGone))
	}
	router.setPassword(c, u.ID, body.Password, "")
	return c.JSON(200, map[string]any{})
}

func (router *supervisorRouter) findIdentification(c echo.Context) error {
	if u, ok := router.findTarget(c); ok && u.Identification != "" {
		router.mailAfterCommit(c, mailBody(u.Email, "아이디 안내", []string{
			u.Nickname + "님의 로그인 아이디는 아래와 같습니다.",
			u.Identification,
		}, "", ""))
	}
	return c.JSON(200, map[string]any{"message": findSent})
}

// newMailSender: 키 없으면 로그 출력(메일-Q5). 보내는 주소 형식 오류 = 시작 실패
func newMailSender() mail.Sender {
	env := constants.GetEnv()
	s, err := mail.New(env.BrevoKey, env.MailFrom)
	if err != nil {
		log.Fatalf("[mail] %v", err)
	}
	log.Printf("[mail] 발송 켜짐=%v", s.Enabled())
	return s
}

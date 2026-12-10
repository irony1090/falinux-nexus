package router

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"math/big"
	netmail "net/mail"
	"strings"
	"sync"
	"time"

	"nexus/cmd/supervisor/constants"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/supervisor/mail"
	"nexus/internal/supervisor/store"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
)

// 이메일 인증·비밀번호 재설정·아이디 찾기 → REF-email.md, 6자리 인증번호 → REF-email-pin.md. 메일 서식 = emailMail.go

const (
	signupTTL     = 24 * time.Hour   // 새 가입 인증 기한(메일-Q6)
	codeTTL       = 30 * time.Minute // 인증번호 기한(인증·재설정)
	codeTries     = 5                // 번호 하나를 틀릴 수 있는 횟수 — 번호-Q4(틀린 횟수)
	dayTries      = 20               // 계정당 24시간 동안 틀릴 수 있는 횟수(인증 + 재설정) — 서버-Q1(세는 범위)
	passwordMax   = 72               // bcrypt 상한(바이트)
	emailMax      = 254
	tokenKindVer  = "verify"
	tokenKindRst  = "reset"
	statusNeedVer = 428 // 로그인 거절 — 이메일 인증 전(정지 403과 구분해 화면이 재발송 버튼을 띄움)
	codeGone      = "5번 틀렸거나 30분이 지났습니다. 새 번호를 받으세요"
	codeDayOver   = "오늘은 더 시도할 수 없습니다. 내일 다시 시도하세요"
	resetFailed   = "인증번호가 맞지 않거나 만료되었습니다" // 계정 없음·틀림·만료·횟수 초과 모두 같은 문구(번호-Q3(재설정 화면))
	findSent      = "등록된 이메일이면 메일을 보냈습니다"  // 계정이 있든 없든 같은 응답(주소 존재 여부 노출 방지)
)

func (router *supervisorRouter) mountEmail(g *echo.Group) {
	g.POST("/verify", router.verifyEmail)
	g.POST("/verify/resend", router.resendSignupMail)
	g.PUT("/email", router.changeEmail)
	g.POST("/email/verify", router.verifyChangedEmail)
	g.DELETE("/email/pending", router.cancelChangeEmail)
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
	taken, err := TxQueries(c).EmailTaken(c.Request().Context(), supervisordb.EmailTakenParams{Email: s, ExceptID: exceptID})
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

// ===== 인증번호 =====

// codeHash: 회원·종류·주소를 같이 섞어 다른 자리의 번호로 못 쓰게 한다
func codeHash(userID int64, kind, email, code string) string {
	h := hmac.New(sha256.New, []byte(constants.GetEnv().KeySecret))
	fmt.Fprintf(h, "email-code\x00%d\x00%s\x00%s\x00%s", userID, kind, strings.ToLower(email), code)
	return hex.EncodeToString(h.Sum(nil))
}

func newCode() string {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return fmt.Sprintf("%06d", n.Int64())
}

// issueCode: 새 번호(메일에만 들어감). 같은 종류의 옛 번호는 덮는다 — 마지막에 보낸 번호만 유효
func issueCode(c echo.Context, u supervisordb.User, kind, email string) string {
	expires := time.Now().Add(codeTTL)
	if u.SignupExpiresAt.Valid && u.SignupExpiresAt.Time.Before(expires) {
		expires = u.SignupExpiresAt.Time
	}
	code := newCode()
	if err := TxQueries(c).PutEmailToken(c.Request().Context(), supervisordb.PutEmailTokenParams{
		UserID: u.ID, Kind: kind, CodeHash: codeHash(u.ID, kind, email, code), Email: email,
		ExpiresAt: pgtype.Timestamptz{Time: expires, Valid: true},
	}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return code
}

func requireCode(s string) string {
	s = strings.TrimSpace(s)
	if len(s) != 6 || strings.Trim(s, "0123456789") != "" {
		panic(web.Err(400, "인증번호 6자리를 입력하세요"))
	}
	return s
}

// codeFail: 번호가 안 맞은 이유 — 가입·로그인·계정 탭은 그대로 알리고, 재설정은 resetFailed 하나로 뭉갠다
type codeFail struct {
	lock string // "" = 틀림 · "code" = 이 번호는 끝(5번·만료·없음) · "day" = 24시간 횟수 초과
	left int    // lock ""일 때 이 번호의 남은 횟수
}

func (f *codeFail) err() web.ClientError {
	switch f.lock {
	case "code":
		return web.ErrData(400, map[string]any{"lock": f.lock}, codeGone)
	case "day":
		return web.ErrData(400, map[string]any{"lock": f.lock}, codeDayOver)
	}
	return web.ErrData(400, map[string]any{"left": f.left}, "인증번호가 맞지 않습니다 · %d번 남음", f.left)
}

// takeCode: 번호 대조. 맞으면 번호·시도 행을 요청 트랜잭션에서 지우고 돌려준다(뒤에서 400이면 같이 되돌아감)
//
// 순서 의존: EndTx로 요청 트랜잭션을 먼저 닫고, 횟수는 따로 커밋한 뒤 대조한다.
//   - 요청 트랜잭션에서 세면 틀림(400 = panic)이 롤백해 횟수가 안 남는다
//   - 닫지 않고 세면 요청 하나가 DB 연결 2개를 잡아 동시 요청이 서로 기다린다
//   - 잠금은 늘 회원 행 -> 번호 행(reserveTry와 같게). 번호부터 지우면 뒤의 users UPDATE와 엇갈려 데드락(40P01)
func takeCode(c echo.Context, userID int64, kind, code string) (supervisordb.EmailToken, *codeFail) {
	EndTx(c)
	t, attemptID, used, fail := reserveTry(c.Request().Context(), userID, kind)
	if fail != nil {
		return t, fail
	}
	if !hmac.Equal([]byte(t.CodeHash), []byte(codeHash(userID, kind, t.Email, code))) {
		switch {
		case used >= dayTries:
			return t, &codeFail{lock: "day"}
		case t.Attempts >= codeTries:
			return t, &codeFail{lock: "code"}
		}
		return t, &codeFail{left: codeTries - int(t.Attempts)}
	}
	q, ctx := TxQueries(c), c.Request().Context()
	if _, err := q.LockUserForCode(ctx, userID); errors.Is(err, pgx.ErrNoRows) {
		return t, &codeFail{lock: "code"} // 그 사이 지워진 계정
	} else if err != nil {
		panic(web.Err(500, "%v", err))
	}
	n, err := q.TakeEmailToken(ctx, supervisordb.TakeEmailTokenParams{UserID: userID, Kind: kind, CodeHash: t.CodeHash})
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if n == 0 {
		return t, &codeFail{lock: "code"}
	}
	if err := q.DeleteEmailAttempt(ctx, attemptID); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return t, nil
}

// reserveTry: 시도 하나를 먼저 세고 커밋한다(자기 트랜잭션). used = 이 시도까지 24시간 수
func reserveTry(ctx context.Context, userID int64, kind string) (t supervisordb.EmailToken, attemptID int64, used int, fail *codeFail) {
	tx := store.GetStorePool().Transaction()
	if err := tx.Begin(ctx); err != nil {
		panic(web.Err(500, "%v", err))
	}
	defer func() { _ = tx.Rollback(context.Background(), nil) }() // 커밋했으면 아무것도 안 함
	must := func(err error) {
		if err != nil {
			panic(web.Err(500, "%v", err))
		}
	}
	q := tx.QueriesPanic()
	if _, err := q.LockUserForCode(ctx, userID); errors.Is(err, pgx.ErrNoRows) {
		return t, 0, 0, &codeFail{lock: "code"} // 그 사이 지워진 계정
	} else {
		must(err)
	}
	n, err := q.CountEmailAttempts(ctx, userID)
	must(err)
	if n >= dayTries {
		return t, 0, 0, &codeFail{lock: "day"}
	}
	t, err = q.BumpEmailToken(ctx, supervisordb.BumpEmailTokenParams{UserID: userID, Kind: kind, MaxTries: codeTries})
	if errors.Is(err, pgx.ErrNoRows) {
		return t, 0, 0, &codeFail{lock: "code"}
	}
	must(err)
	attemptID, err = q.AddEmailAttempt(ctx, userID)
	must(err)
	must(tx.Commit(ctx))
	return t, attemptID, int(n) + 1, nil
}

// requireTriesLeft: 24시간 횟수를 다 썼으면 새 번호를 보내도 못 쓰므로 보내지 않는다
func requireTriesLeft(c echo.Context, userID int64) {
	n, err := TxQueries(c).CountEmailAttempts(c.Request().Context(), userID)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if n >= dayTries {
		panic((&codeFail{lock: "day"}).err())
	}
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

// 번호를 입력할 화면 — 메일 첫 줄에 적는다
const (
	placeSignup  = "가입"
	placeLogin   = "로그인"
	placeAccount = "설정의 계정"
)

func (router *supervisorRouter) sendVerifyMail(c echo.Context, u supervisordb.User, email, place string) {
	code := issueCode(c, u, tokenKindVer, email)
	line := fmt.Sprintf("%s님, %s 화면에 아래 인증번호 6자리를 입력해 주세요. ", u.Nickname, place)
	if place == placeAccount {
		line += "입력하면 이 주소로 등록됩니다."
	} else {
		line += "인증 전에는 로그인할 수 없습니다."
	}
	router.mailAfterCommit(c, verifyMail(email, line, code))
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

// sweepSignups: 기한 지난 새 가입 삭제 + 만료 번호·24시간 지난 시도 정리(runLoginSweep 주기)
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
		log.Printf("[mail] 만료 번호 정리 실패: %v", err)
	}
	if err := q.DeleteOldEmailAttempts(ctx); err != nil {
		log.Printf("[mail] 지난 번호 시도 정리 실패: %v", err)
	}
	router.mailLimit.prune()
}

// signupPending: 새 가입 인증 대기 중(기한 안). 기한 지난 건 없는 계정처럼 다룬다(sweep 전이라도)
func signupPending(u supervisordb.User) (pending, expired bool) {
	if !u.SignupExpiresAt.Valid {
		return false, false
	}
	return true, !time.Now().Before(u.SignupExpiresAt.Time)
}

// ===== 핸들러 =====

type signupVerifyRequest struct {
	userSignRequest
	Code string `json:"code"`
}

type codeRequest struct {
	Code string `json:"code"`
}

type emailRequest struct {
	Email string `json:"email"`
}

type resetRequest struct {
	Email    string `json:"email"`
	Code     string `json:"code"`
	Password string `json:"password" validate:"required"`
}

// pendingUser: 아이디·비밀번호가 맞는 인증 전 계정(남의 계정에 번호를 넣거나 반복 발송하지 못하게)
func pendingUser(c echo.Context, body userSignRequest) supervisordb.User {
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
	return u
}

// confirmEmail: 번호가 맞은 주소를 확정(새 가입이면 대기 해제)
func confirmEmail(c echo.Context, userID int64, email string) supervisordb.User {
	requireFreeEmail(c, email, userID)
	u, err := TxQueries(c).SetUserEmailVerified(c.Request().Context(), supervisordb.SetUserEmailVerifiedParams{ID: userID, Email: email})
	if errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(400, "존재하지 않는 계정입니다"))
	}
	if err != nil {
		panic(dbWriteErr(err))
	}
	return u
}

// verifyEmail: 가입 직후·로그인 428 화면 — 번호가 맞으면 인증하고 바로 로그인(번호-Q2(입력하는 곳))
func (router *supervisorRouter) verifyEmail(c echo.Context) error {
	var body signupVerifyRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	code := requireCode(body.Code)
	u := pendingUser(c, body.userSignRequest)
	if u.SuspendedAt.Valid {
		panic(web.Err(403, "정지된 계정입니다"))
	}
	t, fail := takeCode(c, u.ID, tokenKindVer, code)
	if fail != nil {
		panic(fail.err())
	}
	u = confirmEmail(c, u.ID, t.Email)
	router.startSession(c, u)
	return c.JSON(200, newUserResponse(u))
}

// resendSignupMail: 가입 직후·로그인 428 화면의 "새 번호 받기"
func (router *supervisorRouter) resendSignupMail(c echo.Context) error {
	var body userSignRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	u := pendingUser(c, body)
	requireTriesLeft(c, u.ID)
	router.limitUser(u.ID)
	router.sendVerifyMail(c, u, u.Email, placeLogin)
	return c.JSON(200, map[string]any{})
}

// changeEmail: 계정 탭 — 새 주소로 인증번호. 인증 전까지 지금 주소 그대로(메일-Q2(기존 회원))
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
	requireTriesLeft(c, u.ID)
	router.limitUser(u.ID)
	router.sendVerifyMail(c, u, email, placeAccount)
	return c.JSON(200, map[string]any{})
}

// verifyChangedEmail: 계정 탭 — 번호가 맞으면 주소를 바꾼다
func (router *supervisorRouter) verifyChangedEmail(c echo.Context) error {
	sess := router.requireSession(c)
	var body codeRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	t, fail := takeCode(c, sess.Data.ID, tokenKindVer, requireCode(body.Code))
	if fail != nil {
		panic(fail.err())
	}
	return c.JSON(200, newUserResponse(confirmEmail(c, sess.Data.ID, t.Email)))
}

// cancelChangeEmail: 계정 탭 번호 줄의 취소 — 보낸 번호도 못 쓰게(시안-4(취소))
func (router *supervisorRouter) cancelChangeEmail(c echo.Context) error {
	sess := router.requireSession(c)
	if err := TxQueries(c).DeleteEmailTokensOfUser(c.Request().Context(), supervisordb.DeleteEmailTokensOfUserParams{UserID: sess.Data.ID, Kind: tokenKindVer}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(200, map[string]any{})
}

// findTarget: 찾기 메일 받을 계정(인증된 주소·정지 아님). 없거나 제한에 걸리면 ok=false — 응답은 호출자가 같게
func (router *supervisorRouter) findTarget(c echo.Context) (supervisordb.User, bool) {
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
		router.mailAfterCommit(c, resetMail(u.Email, u.Nickname, issueCode(c, u, tokenKindRst, u.Email)))
	}
	return c.JSON(200, map[string]any{"message": findSent})
}

// resetPassword: 번호 확인 -> 저장 -> 모든 기기 로그아웃(setPassword keep=""). 새 비밀번호 모양은 횟수를 쓰기 전에 본다
func (router *supervisorRouter) resetPassword(c echo.Context) error {
	var body resetRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	email, code := requireEmail(body.Email), requireCode(body.Code)
	if err := c.Validate(&body); err != nil {
		panic(web.Err(400, "새 비밀번호를 입력하세요"))
	}
	if len(body.Password) > passwordMax {
		panic(web.Err(400, "비밀번호가 너무 깁니다"))
	}
	u, err := TxQueries(c).GetUserByVerifiedEmail(c.Request().Context(), email)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && u.SuspendedAt.Valid) {
		panic(web.Err(400, resetFailed))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	t, fail := takeCode(c, u.ID, tokenKindRst, code)
	if fail != nil || !strings.EqualFold(u.Email, t.Email) { // 주소 다름 = 요청 뒤 주소가 바뀜
		panic(web.Err(400, resetFailed))
	}
	router.setPassword(c, u.ID, body.Password, "")
	return c.JSON(200, map[string]any{})
}

func (router *supervisorRouter) findIdentification(c echo.Context) error {
	if u, ok := router.findTarget(c); ok && u.Identification != "" {
		router.mailAfterCommit(c, findIDMail(u.Email, u.Nickname, u.Identification))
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

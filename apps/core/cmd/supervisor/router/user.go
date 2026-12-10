package router

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"nexus/internal/manager/session"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/util"
	"nexus/internal/web"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/labstack/echo/v4"
	"golang.org/x/crypto/bcrypt"
)

const sessionNonceKey = "_nonce" // 로그인마다 새 값 → sid(쿠키 원본값)가 로그인마다 달라짐 + user_sessions 행 id(loginSessions.go)

// sessionLogin: 쿠키의 로그인 세션 id(옛 쿠키면 "")
func sessionLogin(sess *session.SessionElement[supervisordb.User]) string {
	id, _ := sess.Session.Values[sessionNonceKey].(string)
	return id
}

// 구 PortBridge cmd/agent_v2 user 핸들러를 이식. echo 기본 핸들러(func(c) error)를 따르되
// 에러는 panic(web.Err(...))로 던져 PanicMiddleware가 JSON으로 응답하고,
// 트랜잭션은 txMiddleware가 깐 TxQueries(c)로 꺼낸다(롤백은 미들웨어 recover가 처리).

// 아이디·닉네임 분리(아이디-2(가입 분리)), 모양 검사 = loginIDProblem·nicknameProblem(account.go)
type userCreateRequest struct {
	Identification string `json:"identification"`
	Nickname       string `json:"nickname"`
	Email          string `json:"email"`
	Password       string `json:"password" validate:"required"`
}

type userSignRequest struct {
	Identification string `json:"identification" validate:"required"`
	Password       string `json:"password" validate:"required"`
}

type userResponse struct {
	ID             int64    `json:"id"`
	Identification string   `json:"identification"`
	Nickname       string   `json:"nickname"`
	CreatedAt      int64    `json:"createdAt"`
	UpdatedAt      *int64   `json:"updatedAt"`
	Perms          []string `json:"perms"` // 주소-3(권한 열) — 화면 메뉴 보이기용, 인가는 requirePerm이 DB에서 다시 읽음
	WorkerLimit    int32    `json:"workerLimit"`
	Email          string   `json:"email"`
	EmailVerified  bool     `json:"emailVerified"`
	SignupPending  bool     `json:"signupPending"` // 새 가입 인증 대기 — 가입 응답에서 화면이 인증번호 칸을 띄움
	Guest          bool     `json:"guest"`         // 초대 링크 손님(초대-1(손님 = users 행))
}

func newUserResponse(u supervisordb.User) userResponse {
	r := userResponse{
		ID:             u.ID,
		Identification: u.Identification,
		Nickname:       u.Nickname,
		Perms:          u.Perms,
		WorkerLimit:    u.WorkerLimit,
		Email:          u.Email,
		EmailVerified:  u.EmailVerifiedAt.Valid,
		SignupPending:  u.SignupExpiresAt.Valid,
		Guest:          u.IsGuest,
	}
	if r.Perms == nil {
		r.Perms = []string{}
	}
	if u.CreatedAt.Valid {
		r.CreatedAt = u.CreatedAt.Time.Unix()
	}
	if u.UpdatedAt.Valid {
		t := u.UpdatedAt.Time.Unix()
		r.UpdatedAt = &t
	}
	return r
}

// toHash: sha256 hex — 옛 비밀번호 대조·장비 키(deviceKey.go)에만. 아이디는 평문(아이디-1(평문 이전))
func toHash(s string) string {
	h := sha256.Sum256([]byte(s))
	return fmt.Sprintf("%x", h)
}

func hashPassword(pw string) string {
	h, err := bcrypt.GenerateFromPassword([]byte(pw), bcrypt.DefaultCost)
	if err != nil {
		panic(web.Err(400, "%v", err)) // 72바이트 초과
	}
	return string(h)
}

// checkPassword: bcrypt면 bcrypt로, 아니면 옛 sha256 hex로 대조. legacy = 맞았는데 옛 방식(다시 저장 대상) — 회원-Q9(bcrypt 전환)
func checkPassword(stored, pw string) (ok, legacy bool) {
	if strings.HasPrefix(stored, "$2") {
		return bcrypt.CompareHashAndPassword([]byte(stored), []byte(pw)) == nil, false
	}
	ok = stored == toHash(pw)
	return ok, ok
}

// requireSession은 회원의 로그인 세션을 돌려준다. 미로그인 401, 손님 403.
// 재발 방지(초대-5(손님 경계 = 읽기만), REF-react-rework-s4.md): 손님에게 여는 API는 일부러 requireVisitor로 바꾼 것뿐 — 기본이 거절
func (router *supervisorRouter) requireSession(c echo.Context) *session.SessionElement[supervisordb.User] {
	sess, guest := router.mustLogin(c)
	if guest {
		panic(web.Err(403, "손님은 할 수 없습니다"))
	}
	return sess
}

// requireVisitor: 회원 + 초대 링크 손님(읽기 GET·소켓만 쓴다). 단계 판정은 따로 걸린다
func (router *supervisorRouter) requireVisitor(c echo.Context) *session.SessionElement[supervisordb.User] {
	sess, _ := router.mustLogin(c)
	return sess
}

func (router *supervisorRouter) mustLogin(c echo.Context) (*session.SessionElement[supervisordb.User], bool) {
	sess, guest, ok := router.currentLogin(c)
	if !ok {
		panic(web.Err(401, "로그인 절차가 필요합니다"))
	}
	return sess, guest
}

// currentLogin: 살아 있는 로그인 세션이면 ok. 손님 여부는 쿠키가 아니라 서버 기억(세션 행)으로
func (router *supervisorRouter) currentLogin(c echo.Context) (sess *session.SessionElement[supervisordb.User], guest, ok bool) {
	sess = router.sessions.GetSession(c.Request(), nil)
	if sess == nil || sess.Session.IsNew || sess.Data.ID == 0 {
		return nil, false, false
	}
	if router.blocked.has(sess.Data.ID) { // 쿠키는 정지·삭제 전에 받은 것일 수 있다 — 회원-Q21
		return nil, false, false
	}
	ok, guest = router.logins.check(sessionLogin(sess), sess.Data.ID) // 세션 행이 지워짐(다른 기기에서 로그아웃 등)·옛 쿠키
	if !ok {
		return nil, false, false
	}
	return sess, guest, true
}

// 계정 권한 이름(users.perms) — 주소-3(권한 열), 회원 관리 → REF-member.md
const (
	permWorkerMove     = "worker_move"     // 전체 worker 주소 변경
	permAdmin          = "admin"           // 관리자 페이지
	permWorkerRegister = "worker_register" // 장비 이름 등록(회원-Q3)
)

// requirePerm은 계정에 perm이 있는지 DB에서 다시 읽어 본다(쿠키의 sess.Data는 로그인 때 값이라 쓰지 않음). 없으면 403
func requirePerm(c echo.Context, userID int64, perm string) {
	user, err := TxQueries(c).GetUser(c.Request().Context(), userID)
	if errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(401, "로그인 절차가 필요합니다"))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	if !slices.Contains(user.Perms, perm) {
		panic(web.Err(403, "권한이 없습니다"))
	}
}

func (router *supervisorRouter) mountUsers(e *echo.Group) {
	g := e.Group("/users")
	g.POST("", router.createUser)
	g.POST("/session", router.signIn)
	g.GET("/session", router.checkSession)
	g.DELETE("/session", router.signOut)
	g.GET("/lookup", router.lookupUser)
	router.mountAccount(g) // account.go
	router.mountEmail(g)   // email.go
}

// userLookupResponse: 공유 대상 조회 결과 — 닉네임 + 내부 id만(SH4(공유 대상 찾기))
type userLookupResponse struct {
	ID       int64  `json:"id"`
	Nickname string `json:"nickname"`
}

// lookupUser는 아이디(?identification=, 대소문자 무시)가 일치하는 계정을 찾는다. 없으면 404, 자기 자신이면 400(SH4(공유 대상 찾기)).
func (router *supervisorRouter) lookupUser(c echo.Context) error {
	sess := router.requireSession(c)
	ident := c.QueryParam("identification")
	if ident == "" {
		panic(web.Err(400, "아이디를 입력하세요"))
	}
	user, err := TxQueries(c).GetUserByIdentification(c.Request().Context(), strings.TrimSpace(ident))
	if err != nil {
		panic(web.Err(404, "계정을 찾을 수 없습니다"))
	}
	if user.ID == sess.Data.ID {
		panic(web.Err(400, "자기 자신에게는 공유할 수 없습니다"))
	}
	return c.JSON(200, userLookupResponse{ID: user.ID, Nickname: user.Nickname})
}

// createUser는 신규 계정을 만든다. 같은 트랜잭션 안에서 중복 검사 후 INSERT.
func (router *supervisorRouter) createUser(c echo.Context) error {
	var body userCreateRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if err := c.Validate(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}

	ident := requireLoginID(body.Identification)
	nick := requireNickname(body.Nickname)
	email := requireEmail(body.Email)
	q := TxQueries(c)
	ctx := c.Request().Context()

	// 순서 의존: 잠금 -> 회원 수 -> INSERT 를 한 트랜잭션에서. 잠금이 없으면 동시 첫 가입 둘 다 관리자가 된다 — 회원-Q5(관리자 판정)
	if err := q.LockUserCreate(ctx); err != nil {
		panic(web.Err(500, "%v", err))
	}
	requireFreeLoginID(c, ident)
	requireFreeNickname(c, nick)
	requireFreeEmail(c, email, 0)
	count, err := q.CountUsers(ctx)
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	perms := []string{permWorkerRegister}
	var expires pgtype.Timestamptz // 첫 회원(관리자) = 인증 면제(메일-Q7)
	if count == 0 {
		perms = append(perms, permAdmin)
	} else {
		router.limitIP(c)
		expires = pgtype.Timestamptz{Time: time.Now().Add(signupTTL), Valid: true}
	}

	user, err := q.CreateUserWithEmail(ctx, supervisordb.CreateUserWithEmailParams{
		Identification:  ident,
		Password:        hashPassword(body.Password),
		Nickname:        nick,
		Perms:           perms,
		Email:           email,
		SignupExpiresAt: expires,
	})
	if err != nil {
		panic(dbWriteErr(err)) // PanicMiddleware가 응답 + txMiddleware가 롤백
	}
	if expires.Valid {
		router.sendVerifyMail(c, user, email, placeSignup)
	}

	return c.JSON(200, newUserResponse(user))
}

// signIn은 식별자/비밀번호 해시를 대조하고 성공 시 세션에 user를 싣는다.
func (router *supervisorRouter) signIn(c echo.Context) error {
	var body userSignRequest
	if err := c.Bind(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}
	if err := c.Validate(&body); err != nil {
		panic(web.Err(400, "%v", err))
	}

	q := TxQueries(c)
	ctx := c.Request().Context()

	user, err := q.GetUserByIdentification(ctx, strings.TrimSpace(body.Identification))
	ok, legacy := false, false
	if err == nil {
		ok, legacy = checkPassword(user.Password, body.Password)
	}
	pending, expired := signupPending(user)
	if !ok || expired {
		// 계정 없음/비번 불일치/인증 기한 지난 가입을 같은 메시지로(존재 여부 노출 방지)
		panic(web.Err(400, "존재하지 않는 계정입니다"))
	}
	if pending {
		panic(web.ErrData(statusNeedVer, map[string]any{"email": user.Email}, "이메일 인증이 필요합니다. 메일로 받은 인증번호를 입력해 주세요"))
	}
	if user.SuspendedAt.Valid {
		panic(web.Err(403, "정지된 계정입니다"))
	}
	if legacy {
		user.Password = hashPassword(body.Password)
		if err := q.UpdateUserPassword(ctx, supervisordb.UpdateUserPasswordParams{ID: user.ID, Password: user.Password}); err != nil {
			panic(web.Err(500, "%v", err))
		}
	}

	router.startSession(c, user)
	return c.JSON(200, newUserResponse(user))
}

// startSession: 로그인 세션 시작(쿠키 + user_sessions 행) — 로그인과 가입 인증 완료(email.go)가 같이 쓴다
func (router *supervisorRouter) startSession(c echo.Context, user supervisordb.User) {
	nonce, err := util.RandomKey(16, "", "")
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	sess := router.sessions.GetSession(c.Request(), c.Response())
	sess.Data = &user
	// 재발 방지: 쿠키 = date(초)|세션 값|mac 이라 같은 계정이 같은 초에 로그인하면 sid가 같아짐 — REF-process-sync-impl.md "발견"
	sess.Session.Values[sessionNonceKey] = nonce
	if err := TxQueries(c).CreateUserSession(c.Request().Context(), supervisordb.CreateUserSessionParams{ID: nonce, UserID: user.ID, UserAgent: c.Request().UserAgent()}); err != nil {
		panic(web.Err(500, "%v", err))
	}
	// 순서 의존: 메모리 등록은 커밋을 기다리지 않는다. 응답(쿠키)은 커밋 전에 나가므로
	// AfterCommit으로 미루면 브라우저의 바로 다음 요청(GET /users/session)이 등록 전에 와서 401이 난다.
	// 롤백되면 메모리에만 남지만 그 쿠키는 재시작 때 무효가 된다.
	router.logins.add(nonce, user.ID, user.IsGuest)
	if err := sess.Save(); err != nil {
		panic(web.Err(500, "%v", err))
	}
}

// checkSession은 현재 로그인 세션의 user를 DB에서 다시 읽어 반환한다(미로그인·지워진 계정=401).
// 쿠키의 sess.Data는 gob이 pgtype.Timestamptz를 못 담아 createdAt이 0이라 쓰지 않는다.
func (router *supervisorRouter) checkSession(c echo.Context) error {
	sess := router.requireVisitor(c)
	user, err := TxQueries(c).GetUser(c.Request().Context(), sess.Data.ID)
	if errors.Is(err, pgx.ErrNoRows) {
		panic(web.Err(401, "로그인 절차가 필요합니다"))
	}
	if err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(200, newUserResponse(user))
}

// signOut은 세션 쿠키를 만료시키고 세션 행을 지운다. 로그인 상태였으면 그 세션 탭들의 크기 소유권을 먼저 넘긴다.
func (router *supervisorRouter) signOut(c echo.Context) error {
	sess := router.sessions.GetSession(c.Request(), c.Response())
	if sess.Data != nil && sess.Data.ID != 0 && !sess.Session.IsNew {
		router.sizeOwnerOnSignOut(sess.Name())
		if ok, guest := router.logins.check(sessionLogin(sess), sess.Data.ID); ok && guest {
			router.guestLeave(c, sess.Data.ID) // 손님이 나감 = 구역 행·계정도 지움(초대-6)
		}
		if login := sessionLogin(sess); login != "" {
			if _, err := TxQueries(c).DeleteUserSession(c.Request().Context(), supervisordb.DeleteUserSessionParams{ID: login, UserID: sess.Data.ID}); err != nil {
				panic(web.Err(500, "%v", err))
			}
			AfterCommit(c, func() { router.endLogins(login) }) // 같은 브라우저의 다른 탭도 로그아웃
		}
	}
	sess.Session.Options.MaxAge = -1
	if err := sess.Save(); err != nil {
		panic(web.Err(500, "%v", err))
	}
	return c.JSON(200, map[string]any{})
}

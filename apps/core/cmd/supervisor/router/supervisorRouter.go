package router

import (
	"encoding/json"
	"log"
	"net/http"
	"nexus/cmd/supervisor/constants"
	"sync"
	"sync/atomic"

	"nexus/cmd/supervisor/process"
	"nexus/internal/manager"
	"nexus/internal/manager/session"
	"nexus/internal/protocol"
	"nexus/internal/subscribe"
	supervisordb "nexus/internal/supervisor/db/gen"
	"nexus/internal/supervisor/mail"
	"nexus/internal/supervisor/store"
	"nexus/internal/transport"
	"nexus/internal/updproto"
	"nexus/internal/web"

	"github.com/go-playground/validator/v10"
	"github.com/gorilla/sessions"
	"github.com/gorilla/websocket"
	"github.com/labstack/echo/v4"
	"github.com/labstack/echo/v4/middleware"
)

type CustomValidator struct {
	validator *validator.Validate
}

func (cv *CustomValidator) Validate(i interface{}) error {
	return cv.validator.Struct(i)
}

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

type supervisorRouter struct {
	killPending    atomic.Bool // 판정을 기다리는 종료 요청이 있을 수 있음 — 꺼져 있으면 주기 검사를 쉼(killGrace.go)
	workers        *manager.KeyValManager[string, *transport.Conn]
	workerOS       *manager.KeyValManager[string, string]   // InstanceKey -> OS(정규화), workers와 같은 수명 — WW5(OS 표시)
	workerEnv      *manager.KeyValManager[string, []string] // InstanceKey -> worker env 이름 목록(옛 worker = 없음), workers와 같은 수명 — REF-user-env.md
	tabs           *tabRegistry                             // 브라우저 소켓 = 탭(tabs.go)
	readers        *manager.KeyValManager[string, *sendJob]
	sessions       *session.SessionManager[supervisordb.User]
	subscribeHub   *subscribe.Hub[*transport.Conn, protocol.MsgType]
	processManager *process.ProcessManager                       // 실행 상태 레지스트리(UID→entry). 라우팅은 여기 router가.
	sizeOwners     *sizeOwners                                   // uid -> PTY 크기 소유 탭(sizeOwner.go)
	inputs         *inputGate                                    // uid -> 사용자·에이전트 입력 한 줄(agentInput.go)
	screens        *screens                                      // uid -> 화면 복원 버퍼(screen.go)
	accessMu       sync.Mutex                                    // 출력 구독 재계산·연결 구독을 한 줄로(subscribe.go)
	transfers      *manager.KeyValManager[string, *transferItem] // 전송 목록(transferList.go)
	uploadDir      string                                        // 업로드 임시 파일(upload.go)
	copySlots      chan struct{}                                 // worker 간 중계 동시 수(copy.go)
	unregistered   *unregisteredSet                              // 인스턴스별 미등록 process(workerMove.go)
	drops          *dropState                                    // 내려 두기 잠금·끊긴 시각(processDrop.go)
	blocked        *blockedUsers                                 // 정지·삭제된 회원(admin.go)
	logins         *loginSessions                                // 로그인 세션(loginSessions.go)
	mail           mail.Sender                                   // 인증·찾기 메일(email.go)
	mailLimit      *mailLimiter                                  // 메일 발송 횟수 제한(email.go)
	view           *viewCache                                    // 이미지 사본(viewCache.go)
	upd            *updStore                                     // 업데이트 app 보관소·받는 중 파일(update.go)
	updLinks       *updLinks                                     // 접속한 updater(updaterConn.go)
	updRuns        *updRunSet                                    // 단계 실행 로그(updaterRun.go)
	inviteWake     chan struct{}                                 // 새 링크 -> 정리 고루틴이 다음 기간 끝을 다시 잼(invite.go)
	pushLimit      *pushLimiter                                  // 웹 푸시 보내기 횟수 제한(pushSend.go)
}

// NewSupervisorRouter는 echo 서버를 세우고 worker WS 연결 라우트를 단다.
// REST(user/session 등)도 같은 echo 인스턴스에 붙여 WS와 단일 서버에서 공존시킨다.
// 서버 기동(addr 바인딩)은 호출자가 e.Start(addr)로 한다.
// APIPrefix: 브라우저 API 접두어 — main.go 웹 서빙이 이 아래는 index.html로 돌리지 않는다
const APIPrefix = "/api"

// 세션 쿠키 이름 — 옛 supervisor("sid")와 같은 localhost에서 쿠키가 서로 덮이지 않게 다르게 둔다(서명 키 = SESSION_KEY)
const sessionCookieName = "supervisor_sid"

func NewSupervisorRouter(workerPath, sessionKey string) (*echo.Echo, *supervisorRouter) {

	log.Printf("[supervisor] SERVER 실행")
	subscribeHub := subscribe.New(
		json.Marshal,
		func(c *transport.Conn, k protocol.MsgType, b []byte) error {
			return c.Emit(k, json.RawMessage(b))
		},
	)

	getSessionKey := func(data supervisordb.User, session *sessions.Session, req *http.Request, key string) string {
		c, err := req.Cookie(key)
		if err != nil {
			return ""
		}
		return c.Value
	}
	sweepInvitesAtStart() // 순서 의존: 지난 링크의 손님 세션을 지운 뒤에 세션을 메모리로 읽는다(loadLoginSessions)
	router := &supervisorRouter{
		workers:        manager.NewKeyValManager[string, *transport.Conn](),
		workerOS:       manager.NewKeyValManager[string, string](),
		workerEnv:      manager.NewKeyValManager[string, []string](),
		tabs:           newTabRegistry(),
		readers:        manager.NewKeyValManager[string, *sendJob](),
		sessions:       session.NewSessionManager(sessionKey, sessionCookieName, getSessionKey),
		subscribeHub:   subscribeHub,
		processManager: process.NewProcessManager(),
		sizeOwners:     newSizeOwners(),
		inputs:         newInputGate(),
		screens:        newScreens(),
		transfers:      manager.NewKeyValManager[string, *transferItem](),
		uploadDir:      newUploadDir(),
		copySlots:      make(chan struct{}, copyParallel),
		unregistered:   newUnregisteredSet(),
		drops:          newDropState(),
		blocked:        loadBlockedUsers(),
		logins:         loadLoginSessions(),
		mail:           newMailSender(),
		mailLimit:      newMailLimiter(),
		view:           newViewCache(constants.GetEnv()),
		upd:            newUpdStore(constants.GetEnv()),
		updLinks:       newUpdLinks(),
		inviteWake:     make(chan struct{}, 1),
		pushLimit:      newPushLimiter(),
	}
	router.updRuns = newUpdRunSet(router.upd.Dir())
	router.updRuns.pub = router.publishUpdOutput
	go router.runLoginSweep()
	go router.runPurge()     // 끝난 process 주기 삭제(K2(supervisor 정리))
	go router.runKillSweep() // 종료 유예 지난 종료 요청 강제 종료(REF-board-close.md)
	go router.runDropSweep() // 시작 뒤 한 번: 미접속 강제 종료 행 내려 두기(processDrop.go)
	go router.runTransferSweep()
	go router.runViewSweep()
	go router.upd.runSweep()
	go router.runInviteSweep()
	go router.runPushSweep()

	e := echo.New()
	e.Validator = &CustomValidator{validator: validator.New()}

	e.Use(web.PanicMiddleware) // 핸들러가 panic(web.Err(...))로 던진 ClientError를 JSON으로 렌더(+예기치 못한 panic도)
	e.Use(web.LogMiddelware)
	e.Use(txMiddleware(store.GetStorePool())) // PanicMiddleware 안쪽: 재-panic이 위로 전파되도록
	e.Use(middleware.CORSWithConfig(middleware.CORSConfig{
		AllowOrigins:     []string{"http*://*", "ws*://*"},
		AllowCredentials: true,
		AllowMethods:     []string{"GET", "POST", "PATCH", "DELETE", "PUT", "OPTIONS"},
		AllowHeaders:     []string{"Content-Type", "Authorization", "MAC", tabIDHeader},
	}))

	// worker router — /api 밖(배포된 worker env WORKER_PATH 그대로)
	e.GET(workerPath, router.handleWorkerWS)
	// updater — /api 밖(장비 설정 파일에 들어가는 주소), 인증 = 메인키별 키(updaterKey.go)
	e.GET(updproto.WSPath, router.handleUpdaterWS)
	e.GET(updproto.FilePath, router.handleUpdaterFile)

	// 브라우저 API는 전부 /api 아래 — 프론트 페이지 경로(/devices 등)와 겹치지 않게(REF-api-prefix.md)
	api := e.Group(APIPrefix)
	api.GET("/subscribe", router.handleSubscribeWS)
	router.mountUsers(api)
	router.mountNodes(api)
	router.mountPresence(api)
	router.mountProcesses(api)
	router.mountWorkers(api)
	router.mountDevices(api)
	router.mountAdmin(api)
	router.mountUpdates(api)
	router.mountTransfers(api)
	router.mountSettings(api)
	router.mountEnvPresets(api)
	router.mountDirMarks(api)
	router.mountBoards(api)
	router.mountZones(api)
	router.mountViewers(api)
	router.mountInvites(api)
	router.mountPush(api)
	router.mountSitePages(api, e) // /api/admin/pages + /page/{slug}
	router.mountGlobalEnv(api)    // /api/admin/env(GE)
	router.mountAgent(api)        // /api/mcp(에이전트 도구)

	return e, router
}

// handleWorkerWS worker의 WS 업그레이드를 받아 transport.Conn으로 다룬다.
// 업그레이드 성공 시 연결이 hijack되므로 echo는 비켜선다 → 본문은 기존 net/http
// 핸들러와 동일하고, 끝에서 반드시 nil을 반환해야 한다(에러 반환 시 echo가 hijack된
// 연결에 응답을 쓰려다 실패). upgrade 실패도 gorilla가 이미 HTTP 에러를 썼으므로 nil.
func (router *supervisorRouter) handleWorkerWS(c echo.Context) error {
	ws, err := upgrader.Upgrade(c.Response(), c.Request(), nil)
	if err != nil {
		log.Printf("supervisor: upgrade 실패 %v", err)
		return nil
	}

	transport.KeepAlive(ws)
	conn := transport.New(ws)

	var auth protocol.RegisterRequest
	conn.Handle(protocol.MsgRegister, router.register(conn, &auth))

	// worker→sup process 이벤트: 출력/상태=EVENT, EDIT read-back=REQ, 재접속 스냅샷=EVENT.
	// uid를 받는 이벤트는 그 process를 실행 중인 인스턴스가 보낸 것만 — ownsProcess, REF-member.md 회원-Q14(이벤트 검사)
	conn.On(protocol.MsgData, router.output(&auth))               // 출력 바이트 → Inter.PushOutput
	conn.On(protocol.MsgStatus, router.status(&auth))             // 상태전이 → applyStatus 깔때기
	conn.Handle(protocol.MsgEditResult, router.editResult(&auth)) // UID→NodeID→content UPDATE
	conn.On(protocol.MsgSync, router.sync(conn, &auth))           // 재접속 재바인딩(REF-process)
	conn.On(protocol.MsgScreen, router.screen(&auth))             // 보관 프로세스 화면 스냅샷(REF-process-keep)

	err = conn.Serve()

	// 연결 종료: 등록 해제 + 소유 process PENDING 전이.
	key := auth.InstanceKey()
	if key != "" {
		router.workers.Remove(key)
		router.workerOS.Remove(key)
		router.workerEnv.Remove(key)
		router.unregistered.drop(key)
		recordSeen(key, false, "")
		router.publishDevice(auth.Key)
		router.reconcileDisconnect(key)
		// 미완 전송의 reader는 여기서 닫지 않는다 — send가 재접속을 기다려 이어 보내므로
		// 수명은 send의 defer Close만 정한다(닫으면 다음 시도 SeekTo 실패) — F1(재시도 창)
	}
	conn.Close(err)

	return nil
}

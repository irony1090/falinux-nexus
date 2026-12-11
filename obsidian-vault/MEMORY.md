# MEMORY

> 매 세션 시작 시 항상 로드. **불변 결정 + 항상 필요한 것만** 간결하게.
> 상세 설계·재사용 지식은 `REF-*.md`, 작업 이력은 `history/*.md`, 현재 진행은 `CURRENT.md`.

## 경로 참조 (중요)
- **현재 프로젝트 (Nexus)**: `/home/jh-bae/irony/nexus`
  - Go 코어: `/home/jh-bae/irony/nexus/apps/core`
- **이전 프로젝트 (PortBridge)**: `/home/jh-bae/irony/test-jig`
  - Go: `.../apps/test-jig-api` / 프론트: `.../apps/test-jig-web` / vault: `.../obsidian-vault`

> 사용자가 **"test-jig" / "예전·구·이전 프로젝트" / "PortBridge"** 로 칭하면 `/home/jh-bae/irony/test-jig`. 해당 코드 참조할 것.

## 프로젝트 개요
- **Nexus** = 2-tier 에이전트 관리 플랫폼
  - **Worker Agent**: 자기 process 관리(실행/모니터링/종료)
  - **Supervisor Agent**: 다수 worker 관리(연결/상태/명령 분배)
- 출발점: PortBridge의 agent↔server 통신 아키텍처 계승. 방향이 "테스트 장비 데스크탑 UI"→"에이전트 계층 관리"로 전환되어 신규 분리. (PortBridge 전용 UI·아이콘·그룹 로직 폐기)

## 확정 결정 (불변 — 장기 유지)
> 한 줄 요약. 상세·경위·포인터 = `REF-decisions.md`(화면 결정 = `REF-decisions-ui.md`)의 같은 이름 절. 결정을 바꾸면 두 곳을 같이 고친다
- **계층**: 2단계 고정(supervisor -> worker, 1홉)
- **worker 라우팅·신원**: 메모리 레지스트리(`메인키#서브키`)로만 라우팅, DB는 라우팅 authority 아님. roster `worker_instances` = 관측용(online은 파생). 폴더↔장비 = `device_key`(= 메인키)
- **agent 식별자**: 사전 지정 메인키 + 접속 때 받는 서브키(`InstanceKey()`). MAC 폐기
- **process 영속성**: 보관 프로세스(`worker -hold`)가 PTY·화면을 쥠 -> worker·supervisor 재시작에도 유지. worker가 종료 신호를 받아도 process는 남김
- **재연결**: 끊김 = PENDING(죽이지 않음), 재접속 = worker 보고로 재동기화. 상태 전이는 `status` 한 곳. 브라우저 끊김 ≠ 종료
- **worker OS**: Linux·Windows 둘 다. OS 코드는 `_linux`/`_windows`(`_other`) 파일에만. 스크립트 노드 = 그 OS 문법 그대로
- **에러 처리**: `panic(web.Err(...))` -> `PanicMiddleware`
- **process 동기화 범위**: 계정(탭·기기 무관). 인가 = DB / 출력 라우팅·PTY 크기 우선권 = 메모리
- **공유 판정**: DB 함수 한 곳(`node_permission`/`process_permission`), 쿼리·Go는 호출만. 공유 단위 = 폴더 + process 단독
- **실시간 push**: 인가(DB, 구독 때 1회) / 라우팅(메모리 Hub) 분리. 토픽 `PROCESS:<uid>`·`USER:<userId>`·`TRANSFER:*`. 장비 상태 = `DEVICE:CHANGE` 신호 -> 재조회
- **모바일 키보드**: `resizes-content` + 열린 동안 배치 영역 높이 고정(타일 재배치 금지), 포커스 터미널만 키보드 위에 맞춤 (→ 반복 주제 `REF-mobile-viewport.md`)
- **옛 타일 화면(Vue) 결정**: 타일 이동·앱 단축키·타일 종류·젤리·닫은 뒤 active·패널 창 버튼·경로 줄 도구·입력칸·타일 추가 주체·타일 배치·타일 순서·터치 제스처·끌기·타일 틀·판 계약(`PagerBoard`) = 옛 `apps/frontend`(M-5, 12-04 밤 지움) 규칙. React 탁자엔 그대로 적용 안 됨, 같은 일을 다시 할 때만 참고 → `REF-decisions.md`·`REF-decisions-ui.md` 같은 이름 절(12-07 밤 MEMORY에서 내림)
- **process 범위**: worker에서 실제로 실행한 것(PTY)만. 보기 타일처럼 실행 없는 것은 타일만, 목록엔 트리 조회로 붙임
- **종료 유예**: 강제 종료(SIGKILL) = 종료 요청 10초 뒤 서버 판정(주기 검사, 조작 계정 타일 없을 때). 브라우저는 기다리지 않음
- **전송**: supervisor 전송 목록 + `TRANSFER:*` push. 브라우저 본문 = 조각 512KB
- **브라우저 API**: 전부 `/api` 아래. 새 API는 `mount*` 그룹에만, 프론트는 `getBaseURL()` + 문자열(`new URL` 금지)
- **회원·장비 인가**: worker 접속에 API 키(메인키마다 하나, env `KEY_SECRET` 필수). 실행 권한 = 장비 주인 + 지정 폴더 공유받은 사람
- **로그인·계정**: 유효 세션 = `user_sessions` 행(메모리 대조, 지우면 그 기기 `SESSION:END`). 아이디 = 평문·대소문자 무시 유일(`''` = 아이디 없음). 화면 표시 = 닉네임, 초대 = 아이디 (→ `REF-account.md`, 2026-11-12)
- **이메일**: 가입 = 이메일 필수(첫 회원 면제)·미인증 로그인 = HTTP 428·24시간 미인증 가입 삭제 / 1이메일 = 1계정, 로그인은 아이디 / **인증·재설정 = 메일로 6자리 번호(링크 없음)**, 30분·1회용·번호당 5번·계정당 24시간 20번(인증+재설정 합침), DB엔 HMAC만, 메일 제목에 번호 금지 / 찾기·재설정 실패 응답은 계정 유무와 같게 / env `BREVO_API_KEY`(비면 로그 모드)·`MAIL_FROM`·`PUBLIC_URL`, 키는 대화·로그에 내지 않음 (→ `REF-email.md`·`REF-email-pin.md`, 2026-11-24)
- **updater 인가**: 장비 루트별 키 `nxu_`(worker 키와 별개, 관리자가 장비 루트를 만들 때 발급). updater 경로 `/updater/*`는 `/api` 밖, 화면은 관리자만
- **updater 되돌리기**: = 그 배포 취소(직전 상태로), 인스턴스마다 최신만·역순, 이미 되돌린 건 거절. 특정 버전 = 재배포. updater 대상 파일은 손으로 안 바꿈
- **배포 전 필수**: 회원이 있는 DB에 배포하기 전에 관리자로 지정할 회원을 사용자에게 묻는다
- **설정 두 겹**: 계정 = 서버·기기 공통 / 이 브라우저에서만 = userPrefs(있으면 우선). 새 설정 항목 = `settings.store` `SPECS` (2026-11-08 Q2 개정, → `REF-decisions-ui.md` "푸터 오른쪽·설정")
- **git 브랜치**: 파트 브랜치 -> **dev** = `--no-ff`(브랜치 기록, 11-07), 평소 커밋·push = dev만. **master = 배포할 최종 빌드가 완성됐을 때만** dev 머지 + 태그(12-07 밤 사용자)

## 기술 스택 (확정)
- **이름 규칙(12-10 RN)**: 서버를 가리키는 이름 = **supervisor**(옛 desk 이름 = `internal/supervisor`·`supervisordb`·쿠키 `supervisor_sid`·env `SUPERVISOR_*`·`scripts/check/supervisor`). **desk = 탁자 화면 뜻만**(`feature/desk`·`deskMode` 등). 집 서버 DB 이름 `nexus_desk`는 집 env 값이라 그대로
- **레포**: `nexus` / 모노레포 `apps/core`(Go) + `apps/frontend-react`(React + MUI, 12-04부터 유일한 프론트). **옛 `apps/frontend`(Vue)·`cmd/supervisor`·`internal/supervisor`는 M-5(옛 것 지우기, 12-04 밤)에서 지움**
- **프론트**: React + TS + MUI(`apps/frontend-react`) → `REF-react-rework-front.md`·`-theme`. 옛 Vue 줄(색 이름 의존·글자 단계 규칙의 유래) → `REF-frontend.md` 맨 위
- **Go**: 단일 모듈 `nexus`, 멀티 cmd(`cmd/supervisor`(12-07 전 `cmd/desk`), `cmd/worker`, `cmd/updater`; `cmd/deskmove`는 12-10 RN에서 지움), Go 1.26
- **DB**: worker → SQLite(`modernc.org/sqlite`, CGO 없음) / supervisor → PostgreSQL(`pgx/v5`)
- **sqlc**: 두 엔진 한 `sqlc.yaml` → `workerdb`/`supervisordb` 분리 생성(옛 `superdb`는 M-5에서 지움)
- **마이그레이션**: goose (스키마 단일 진실 = goose 파일, sqlc가 schema로 읽음)
- **터미널 출력**: xterm.js

## 로컬 개발 환경 (DB)
- supervisor PostgreSQL = docker 컨테이너 **`postgres15`**(`docker start postgres15` — `postgres`는 이미지명). user `irony` / pass `!Fa1289` / `5432`. 기본 DB `workspace`(구 PortBridge), `nexus` DB는 수동 생성(2026-06-26)
- supervisor 띄우면 `init()`의 mountStore가 goose 마이그레이션 자동 적용(멱등)
- **포트**: 개발 supervisor 127.0.0.1:8022(`cmd/supervisor/dev.env`, DB `nexus_supervisor`·로그 `log/supervisor.log`, 개발 worker = `cmd/worker` `-env local.env`) · 프론트 vite 8011 · test3 8013 (외부 접속 → `REF-external-access.md`)
- **빌드본 = 사용용**: 8013(test3) = 서비스 `nexus-supervisor`(`build/supervisor.env`·`CURR/supervisor`·DB `nexus_build_supervisor`, 12-10 desk 이름에서 되돌림·옛 supervisor 지움) · 집 서버(`nexus.irony1090.app`) = DB `nexus_desk`. 지금 빌드 = `CURRENT.md` "운영 상태". 사용자 Claude 세션이 그 위에서 돎 — **Claude는 8013을 끄지 않는다**(교체는 사용자 요청 때만). 빌드·배포 방법 → `INDEX-deploy.md`
- **Windows VM `nexus-win` = 시험할 때만 켠다**(코드 작성 중엔 `docker stop`) (→ `REF-windows-vm.md`) / 포트 점유 함정(`bind: address already in use`) → `REF-test-env.md`

## apps/core 디렉토리
```
cmd/{supervisor,worker,updater}/   (irony = user scratch)
internal/
  protocol/ transport/ call/ execute/ syncProcess/ ring/  shared
  subscribe/ manager/ transfer/ util/ web/ patch/ scriptfmt/ updproto/
  worker/{store, db/(gen=workerdb)}
  supervisor/{bind, board, store, mail, updstore, db/(gen=supervisordb)}
sqlc.yaml  README.md  .gitignore
```

## 모듈 현황
| 모듈 | 상태 | 문서 |
|------|------|------|
| 통신·전송·process·DB·Node·실시간·프론트(타일 UI·회원 관리) | 마감 | 목록 = `HISTORY.md` "마감 파트" -> 각 INDEX. 주제 REF = `REF-process.md`·`REF-db.md`·`REF-node-label.md`·`REF-frontend.md`·`REF-realtime.md` / 옛 표 = `REF-decisions.md` 끝 |
| PATCH 래퍼 `internal/patch` | `patch.Field[T]` 3-state(옛 Vue 위젯 = `REF-widget.md`) | `REF-node-label.md` |
| 범용 유틸(반복 주제) | 4종 + 공유 리사이즈 관측 그룹 + 끌기 `DragSession`(10-29) | `REF-util.md` · `REF-util-drag.md` |


## reference 인덱스
- **★ 반복 주제(프로젝트 무관, 다른 프로젝트에서도 생김)**: `REF-mobile-viewport.md`(모바일 키보드·뷰포트, Edge 하단 막대 오류 실측) / `REF-util.md`(범용 유틸)
- 설계/재사용 지식(위 모듈 현황표에 있는 것 말고): `REF-decisions.md`·`REF-decisions-ui.md`(확정 결정 상세) · `REF-test-env.md`(테스트 환경·함정) · `REF-test-isolation.md`(격리 실행 = 임시 DB + 5051, 11-11 분할) · `REF-photo-upload.md`(폰 사진 올리기 도구, 11-02 분할) · `REF-test-scripts*.md`(확인 스크립트 재작성 명세, 날짜별 5개) · `REF-external-access.md`(외부 접속 test1~3 = 8011~8013) · `REF-demo.md`(시연 데이터) · `REF-worker-screen.md`(worker 화면 송출, 아이디어) · **집 서버(운영)**: `REF-home-server.md`(서버 PC·옛 터널) · `REF-home-direct.md`(지금 경로 = iptime + Caddy 직통) · `REF-home-deploy.md`(배포·업데이트)
- **React 탁자 프론트(마감 12-04, 지금 코드의 설계 문서)** → `INDEX-react-rework.md`(REF 목록) · 문서마다 무엇이 있나 = `REF-react-rework.md` "문서 지도"
- **빌드·배포할 때**(빌드 스크립트·test3 교체·집 서버 묶음·보드 worker·집 서버 접속) → `INDEX-deploy.md`(상황 색인) / 업데이트 app(마감) → `INDEX-update-app.md`
- **CURRENT 옛 줄 원문을 찾을 때**(`history/current-archive*.md`) → `INDEX-current-archive.md`(상황 색인)
- **디자인 규칙**: `REF-design-chaltteok.md` 찰떡 규칙(알약 버튼·라벨이 부모 벽에 닿으면 그 끝 = 부모 모양, 다른 작업공간도 직접 참조. 11-02 시안 규칙 추가: 묶음 쪼개지 않기·오른쪽 묶음 벽에 붙이기·줄 넘침 "안 C 한 세트"). Nexus 적용 = 파트(찰떡 UI) 10-25, 묶음 클래스 `styles/chaltteok.scss`
- **탁자 손질(마감)**: 12-04~06(제스처·카메라 모드·작업A~H) → `INDEX-desk-1205.md` / 12-06~07(작업I·J·K·L·M·N·O) → `INDEX-desk-1207.md` / 12-08(위치 판·탁자 이름·지우기·휠 가속·DECIDE_PX 16) → `INDEX-desk-1208.md` / 12-08 뒤~12-10(이동 모드·간이 이동·웹 푸시·RN, 배포 `261209-push`) → `INDEX-desk-1209.md`
- **폴더 없는 주인 전용 장비 디렉토리(작업B 불변)**: 장비 API `folderId` 0 = 장비 주인만(관리자 예외 없음), 판정은 `workerDir.go` `ownerRoute` 한 곳 → `REF-root-devices.md`
- **불변(작업C)**: 사용자 env(프리셋 값)를 `processes.env`에 저장 금지 = 방문자 응답에 나감(`REF-user-env.md` "꼭 지킬 것")
- **불변(탁자 12-06~07)**: 보드 카드·아래·위 층은 늘 `will-change` · 모드 전환 포커스 = `setDeskMode` 한 곳 · 보드는 키보드 기억을 모름(`onKeyboardCam`·`refitKeyboard`만) · 키 길게 누르기 취소는 keydown만 믿지 않음(한글 조합 = compositionstart·input·keyup) → `INDEX-desk-1207.md`
- **불변(탁자 12-08)**: 위치 판 키 = 창 capture에서 keyHold(탁자 마운트) 다음에 등록돼야 함(순서 의존) · 휠 가속은 휠 이벤트만(터치·터치패드 핀치 = Ctrl+deltaY 22 미만은 그대로) · 창(`[role=dialog]`) 안 키는 탁자 길게 누르기로 안 샘 · 기본 탁자엔 이름 바꾸기·지우기 없음 · **보드 세 층 will-change는 배율로만 정하고 터치 기기 0.75 미만에선 안 올림**(올리면 폰에서 멈춰 있어도 타일이 비는 깜빡임, `REF-rest-flicker.md`) · 사용자 말 "포커스" = 고른 카드 푸른 테두리 → `INDEX-desk-1208.md`
- **불변(이동 모드 12-09)**: "이동 모드" = 카메라 모드 + 위치 판 합친 것(Alt 길게·두 번), "간이 이동 모드" = Alt 누른 채 · 선택 모드 키 = Ctrl(길게는 뗄 때) · Ctrl+Alt 탁자 키 없음(리눅스 데스크톱 전환) · keyHold 창 capture 순서 의존 → `REF-move-mode.md`
- **불변(웹 푸시 VAPID 키 12-10)**: 운영 키(test3·집 서버 같은 한 쌍)·개발 키는 **바꾸지 않는다**(바꾸면 구독 전부 죽음) · 원본 `~/.config/nexus/vapid-prod.env`·`vapid-dev.env`(git 밖) · 키를 화면·git·vault에 적지 않음 · 다음 집 서버 묶음에서는 `vapidenv` 단계·`vapid.env`를 뺌 → `REF-web-push.md` "VAPID 키"
- **진행 중 파트**: CT(카드 터치 손질, 12-10 밤~, 12-11 배포 `261211-nametag`) → `REF-card-touch.md` ↔ `history/card-touch.md` · 이름표 손질(NL3·TR2·NL4) `REF-card-touch-nametag.md` ↔ `history/card-touch-nametag.md` · TD1 `REF-card-touch-td1.md` ↔ `history/card-touch-td1.md` · FL(던져 맞추기, 12-10 dev 머지 `f18951a`, 폰 확인·마감 대기) → `REF-fling.md` ↔ `history/fling.md` · FL-6(위치 영역을 구역처럼) `REF-fling-area.md` ↔ `history/fling-area.md` / LT(터미널 지연, 12-11~) `REF-term-latency.md` ↔ `history/term-latency.md` · 2차 측정(사용자 기록·WebGL 실험) `REF-term-latency-trace.md` ↔ `history/term-latency-trace.md` · H2(WebGL 그리기) 설계 `REF-term-webgl.md` ↔ `history/term-webgl.md` · 구현·시험 `REF-term-webgl-build.md` ↔ `history/term-webgl-build.md` / 폰 정지 깜빡임(고침·배포 끝, 실사용 확인 대기)·발열 조사 → `REF-rest-flicker.md` / 마감 파트(세션 시작 시 안 읽음, REF가 필요하면 INDEX부터) 목록·최근 순서 = `HISTORY.md` "마감 파트"
- 작업 이력: `HISTORY.md`가 색인(`history/{주제}.md`, REF와 1:1)
- 통신/PTY 상세 PLAN: `PLAN-agent-comm.md` / 구독 모델: `PLAN-subscription.md`
- 현재 진행: `CURRENT.md` / 나중에 할 것: `BACKLOG.md`(세션 시작 시 안 읽음)

# CURRENT

## 세션 시작 시 먼저 할 것 (12-09 밤 — 웹 푸시 WP5 진행 중)
1. **WP5(프론트 화면) 결과 확인**: herdr 칸 `w7:pC`(이름 `push-ui`, Sonnet xhigh, 지시문 scratchpad `push/wp5-ui.md` — 재부팅이면 사라짐)가 시안대로 화면을 만드는 중. `herdr agent list`로 상태 + `pgrep -f "[v]itest|[t]sc -b"` 없음 확인 → 보고는 `~/.claude/projects/-home-jh-bae-irony-nexus/` 의 가장 최근 다른 jsonl 마지막 assistant text(칸 cwd = 저장소 루트). 칸이 아직 일하면 기다린다고 말함
2. 보고를 받으면: ① 코드 검토(찰떡 규칙 `REF-design-chaltteok.md`, 시안 `REF-web-push.md` "화면 시안") ② headless로 화면 찍어 시안과 비교(메모리 `reference_mockup_render_check`) ③ 문제는 모아 보고 + 고칠 모델 물음(바로 고치지 않음)
3. 그다음 WP7(실기기 확인) 준비: 개발 supervisor 8022를 새 코드로 다시 띄움(dev DB에 마이그레이션 00009 적용 — **기존 회원 `push_key`가 채워졌는지 SQL로 확인**, 시험에서 못 본 항목) + VAPID 키(`go run ./cmd/supervisor -vapid`)를 git에 안 올라가는 곳에 두고 `VAPID_SUBJECT`와 함께 넘김 → test1(8011)이 새 코드를 내주는지 curl → 사용자에게 PC·폰 확인 부탁
4. 웹 푸시 작업은 **전부 커밋 전**(브랜치 `feat/web-push`, 코드 = 서버·프론트·시험 스크립트). 커밋은 파트 마감 때 사용자에게 물음
2. 개발 worker(test1용, `cmd/worker` `go run . -env desk.env`)가 12-09 15:44부터 떠 있음 — 끄지 않음(재부팅 뒤엔 없을 수 있음)

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 취향 문제, 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

## 웹 푸시 계획 (12-09 승인: 추천대로 + 빠른 진행안)
| 번호(이름) | 내용 | 모델 | 상태 |
|---|---|---|---|
| WP1(화면 시안) | https://claude.ai/artifact/4JkRs62SR6aCDE23f7X9SQ (요약 `REF-web-push.md` "화면 시안") | Opus 직접 | 끝(사용자 "맘에 들어") |
| WP2(약속 확정) | `REF-web-push-api.md` | Fable 직접 | 끝 |
| WP3(서버) | 마이그레이션 00009·API·VAPID·7일 삭제·횟수 제한 | Fable 직접 | 끝(메인 확인 통과) |
| WP4(프론트 뼈대) | `sw.js`·manifest·`src/feature/push/` | Opus 칸 w7:pB | 끝 |
| WP5(프론트 화면) | 시안대로 화면(지시문 scratchpad `push/wp5-ui.md`) | Sonnet xhigh 칸 w7:pC `push-ui` | **진행 중** |
| WP6(시험) | `scripts/check/desk/push.py` 429/431(`to` 빈 항목 400으로 고침, SKIP 2, 49초) + 메인 smoke scratchpad `push/smoke.py` 52/52 · 그 뒤 headless 화면 시험(WP5 뒤, 새로 작성) | 칸(앞 칸은 /exit) | API 시험 끝 |
| WP7(실기기 확인) | 사용자: PC·폰 test1 — **그 전에 개발 supervisor 8022를 새 코드로 다시 띄우고(dev DB에 00009 적용됨) VAPID 키를 넣어야 함**(키는 git에 안 올라가는 파일에 두고 프로세스 환경으로 넘김) | - | WP5 뒤 |
| WP8(문서·배포) | curl·Stop 훅 예시(화면 ③에 들어감), test3·집 서버 VAPID 키(한 번 만들면 안 바꿈, 백업)·`VAPID_SUBJECT` 연락처(사이트 주소 추천 — 개인 메일 안 넣어도 됨)는 그때 사용자에게 물음 | Fable 직접 | 마지막 |
- 정한 것: PL1(라이브러리) = `webpush-go` · PL2(주소 자동 주입) = `NEXUS_PUSH_URL` · 결정 전부(N1·N2·N4·N5·W1~W5·P1~P3, 알림 내역 = 받는 사람마다 1행·7일 삭제) = `REF-web-push.md` "사용자 결정" — 다시 묻지 않음
- 어기면 안 되는 것(웹 푸시): 구독 endpoint 호스트 목록(SSRF 막기)을 풀지 않음 · 구독 행의 `session_id` CASCADE(N5) 유지 · 송신 키는 해시만 저장 · 푸시 로그엔 endpoint 호스트만 · 서비스 워커에 fetch 핸들러(캐시) 넣지 않음
- 배포 영향: 마이그레이션 00009 · supervisor env 3줄 · worker 코드 변경 없음(묶음엔 규칙대로 같이)

## 하던 일 / 다음 한 걸음 (12-09)
| 번호(이름) | 내용 | 상태 | 문서 |
|---|---|---|---|
| 이동 모드 파트 + 뒤 고침(12-09, 끝) | ZL1a·ZL1b·ZL2·CM4b·FD1a, 배포·push 끝 | 끝 | `REF-move-mode.md` · `history/move-mode.md` |
| 발열 | 계속 고치는 터미널을 다시 그리는 비용 | 조사만. 사용자가 꺼내면 H1(터미널 갱신 묶기) 조율 | `REF-rest-flicker.md` "발열 조사" |
- **어기면 안 되는 것**:
  - **용어(12-09 바뀜)**: "이동 모드" = 카메라 모드 + 위치 판을 합친 유지 모드(Alt 길게·두 번) · "간이 이동 모드" = Alt 누른 채(판 없음) · "카드 고르기 키" = 옛 Ctrl+Alt+화살표·숫자(없앰) · "포커스" = 고른 카드 푸른 테두리(`Table` `sel`). 해석 확인 질문에 답을 못 받았으면 진행하지 않고 다시 묻는다(메모리 `feedback_confirm_before_proceed`)
  - 코드 수정은 사용자의 명시 승인("진행"·"고쳐줘") 뒤에만. 시험에서 나온 문제는 모아 보고 + 고칠 모델 물은 뒤 고침
  - **시험 칸이 headless를 돌리는 동안 `src`·시험 스크립트를 고치지 않는다** — 시험이 작업 트리를 띄운 vite(5062)를 씀
  - `keyHold.ts` 순서 의존(창 capture: `blockAltBack` -> keyHold -> 위치 판, `watchModeKeys` effect 의존을 늘리지 말 것) → `REF-move-mode.md` "순서 의존"
  - 보드 세 층 will-change = **기기로만**(터치 기기 늘 안 올림 · PC 늘 올림), 움직임·배율로 켜고 끄지 않음(`REF-rest-flicker.md` 규칙)
  - 이동 모드 뒤 정함: 이름표 = 늘 구역 바깥(ZL2, 안쪽 자리 금지 · 자리 없으면 숨김), 위아래는 자리가 있는지로만(ZL1a, 가운데 기준 금지) · Alt+화살표 입력 옮김은 PC만(CM4b, 터치 기기는 가상 키보드 때문에 제외)
  - 폰 확인 부탁 전 test1(8011)이 고친 파일을 새 코드로 내주는지 curl 확인(메모리 `test1_dev_server`)
  - 시험 칸 대기 = `herdr agent list` 상태 + 시험 프로세스 없음(칸이 백그라운드를 걸고 턴을 끝내면 done이 일찍 옴 — 12-09에도 한 번)
- git: 12-08 밤 push 끝(GitHub master `ad8f046`·dev `7c485c8`·태그 panel·layer·focus). 12-09 이동 모드 = `feat/move-mode` -> dev -> master + 태그 `supervisor-261209-move`, push 끝(GitHub dev `80a6720`·master `882dfb0`). `apps/core/cmd/worker/log/`는 커밋하지 않음 · **12-09 저녁 = `fix/move-mode-after` -> dev(`8497e05`) -> master(`3f34666`) + 태그 `supervisor-261209-label`, push 끝**
- 빌드: 집 서버 = `261209-label`(12-09 16:57 배포) · test3 = `261209-label`(12-09 17:01 교체). `261209-move`는 되돌리기용, `261208-focus`는 보관 터미널 4개(`worker -hold`)가 아직 실행 중이라 지우면 안 됨. **`build/`는 최신 3벌만 남김(12-09 사용자): `261209-label`·`261209-move`·`261208-focus`(각 linux·`-win`·`home-update/`)** — 지움 = 261208-layer·panel·261207-spots·pinchrel·261206-pinch·261124-pin(+_win, 옛 `nexus-supervisor` 되돌리기용 → 그 서비스·`CURR/supervisor` 링크는 가리킬 파일 없음, disabled라 무해). 새 빌드 뒤에도 3벌 유지(쓰는 것은 `/proc/*/exe`로 확인 뒤)
- **타입 검사는 `npm run typecheck`(`tsc -b`)** — `tsc --noEmit -p .`는 앱 코드를 안 봄(12-09 빌드 때 오류 1건 늦게 발견)
- 감각 숫자(사용자가 바꾸자고 하면): 휠 `gesture.ts` `SLOW_LOG`·`FAST_LOG`·`V_SLOW`·`V_FAST` · `DECIDE_PX`(16) · `AREA_AXIS` 35° · 두 번 누름 `keyHold.ts` `TAP_GAP_MS` 350·탭 = 0.2초 안 · 길게 0.8초
- **웹 푸시 알림(조율 중, 12-09 재개)**: 정한 것 = `REF-web-push.md`(송신 키 + 수신 공개키, 사람 단위, N1·N2·W1~W4). P1·P2·P3·N4·W5(7일 삭제)도 정함 → 다음 = 계획(Fable 전환 요청 먼저)
- 공유 구역 크기 조절 뒤 칸 수 안 바뀜(12-08 신고) = 덮어둠 → `BACKLOG.md` ZQ1

## 운영 상태 (12-09 확인)
- 지금 코드 = `apps/core`(`cmd/supervisor` · `cmd/worker` · `cmd/updater` · `cmd/deskmove`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [supervisor worker frontend-react updater deskmove] [--os windows]`(대상 생략 = supervisor worker frontend-react) → `REF-build-scripts.md` · 지금 태그 줄 = `cmd/supervisor/env` `SUPERVISOR-LABEL-261209` · `cmd/worker/env` `WORKER-LABEL-261209`(12-09 저녁 `261209-label` 빌드, 다음 빌드 때 바꿀 것)
- **지금 떠 있는 것**: test3 8013 = `nexus-desk` 서비스(DB `nexus_build_desk`, 빌드 **`build/261209-label` = master(태그 `supervisor-261209-label`), 12-09 17:01 교체**(그 전 `261208-focus`), goose v8) · 옛 `nexus-supervisor` = disabled·꺼짐(DB `nexus_build` 남음 · `CURR/supervisor` -> `261124-pin`은 12-09 폴더를 지워 끊긴 링크, 서비스 정리는 SQ1(옛 supervisor) 때) · `nexus-worker`(이 PC) = `261209-label/worker`(12-09 17:01 재시작), 집 서버 `wss://nexus.irony1090.app`에 붙음 · 보관 터미널 = 12-09 아침 재시작 뒤 `261208-focus/worker -hold` 4개(옛 `261207-pinchrel` 것은 없어짐, 폴더 지움) · 집 서버 = **`261209-label` 묶음(12-09 16:57 배포)** · 개발 desk 8022 · test1 vite 8011(로그 scratchpad `dev/vite-8011.log`). **`build/`**: 12-08 오후 `261208-panel`(+`-win`·home-update) 추가 / 12-07 17:0x 정리 때 남김 `261207-spots`·`261207-pinchrel`·`261206-pinch`(각 -win·home-update 묶음) + `261124-pin`(_win, 옛 supervisor 되돌리기), 지움 = userenv·rootdev·camfont·gesture·261204-desk(+_win·-b·-c), 지우기 전 `/proc/*/exe` 확인(쓰는 것 없음). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- **12-09: 개발 supervisor 8022·test1 vite 8011 둘 다 꺼져 있어 다시 띄움**(8022 로그 `cmd/supervisor/log/desk.log`, 8011 로그 scratchpad `vite8011.log`) · **15:44 개발 worker도 켬**(사용자 요청, `cmd/worker`에서 `go run . -env desk.env`, 로그 `cmd/worker/log/desk-worker.log`, 8022에 접속 성공) · 그 전: 8022 = 12-08 11:34 · 8011 = 12-08 16:1x(옛 `gesture.ts`를 내주고 있었음, 로그 scratchpad `dev/vite-8011.log`). 예전: 8022 = 12-07 17:19 `cmd/supervisor`에서 다시 띄움(작업P 폴더 이동, 로그 `cmd/supervisor/log/desk.log`), 개발 worker는 안 붙어 있음(터미널 확인 때 `cmd/worker`에서 `go run . -env desk.env`, 시험 칸이 쓸 땐 직접 띄우고 끔). 8022 재시작 = PID로 `supervisor`와 부모 `go` 끄고 `cmd/supervisor`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/desk.log`
- **git**: **평소 = 파트 브랜치 -> dev(`--no-ff`), push = dev만. master = 배포할 최종 빌드가 완성됐을 때만 dev 머지 + 태그**(12-07 밤 사용자, MEMORY "git 브랜치"). **12-09 push 끝: GitHub dev = `80a6720` · master = `882dfb0`(로컬도 같음, vault 기록 커밋 1개 더 있을 수 있음)** · 태그(모두 push됨) `desk-261204`·`desk-261207-spots`·`supervisor-261208-panel`·`-layer`·`-focus`·**`supervisor-261209-move`(= `882dfb0`, 지금 집 서버 빌드)**. 원격 = ssh + `id_irony1090`(저장소 `core.sshCommand`, 메모리 `git_remote_push`). 푸시는 요청 때만 · 커밋 제외 = `apps/core/cmd/irony/`(사용자 스크래치)·`cmd/worker/test.env`·user vault
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/desk/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음 · 마이그레이션 번호는 착수 때 실제 다음 번호로
- **herdr 칸**: 12-09 = `w7:pB`(오른쪽, 지금 회귀 시험 Sonnet high). 옛 w7:pA = 시험 칸(12-08 저녁 레이어 회귀 끝, Sonnet xhigh, 컨텍스트 거의 참 = 다음엔 `/exit` 뒤 새로 켬 — `herdr agent start <소문자 이름> --kind claude --pane w7:pA -- --model sonnet --effort xhigh --permission-mode auto "<지시문> 읽고 진행"`, timed out이어도 뜸). 칸 지시문은 scratchpad(재부팅 때 사라짐). 다시 쓰기 전 free space 확인 또는 `/exit` 뒤 새로 켬(지시문 파일 경로를 프롬프트로)
- 고치지 않고 모아 둔 것: vite 화면 JS 1.5MB 경고 · `dbTail`은 잘못된 바이트가 많으면 4096바이트를 조금 넘을 수 있음(`text` 칸이라 무해)
- **외부 접속**: test1 = https://test1.falinux.com(8011 vite) · test3 = 8013 · 8012 = 12-07 밤 비어 있음(옛 test2 개발 supervisor 자리, 지금 개발 supervisor = 127.0.0.1:8022) → `REF-external-access.md`
- **API 키가 든 파일(남에게 넘기지 말 것)**: `build/supervisor.env.bak-261123`(chmod 600) · `build/worker-261123.log`(평문 줄)
- 남은 흔적(정리 여부 사용자 미정): DB `nexus_keep`·`nexus_fv_tmp`·`nexus_member_tmp`·`nexus_api_tmp`·`nexus_td_tmp`·`nexus_vv_tmp` · `nexus_build`의 `smoke…` 계정 2개 · 확인용 노드 irony `test` 등 · VM `nexus-win`(시험할 때만 켬, → `REF-windows-vm.md`)
- 열린 것(사용자가 꺼낼 때만): test3 `swap.sh` 고칠지 → `REF-test3-service.md` · 집 서버 Caddy `atcha.irony1090.app` -> `localhost:8012`(Nexus 아님, 뒤 서버 없음) → `REF-home-direct.md` "도메인 추가 절차"
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만)
- 옛 줄 원문: 12-07 밤 내린 11-02 운영 상태·옛 포인터·Vue 시절 유지 사항 → `history/current-archive-14.md` / 그 전 → `INDEX-current-archive.md`

## 현재 날짜
2026-12-09

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

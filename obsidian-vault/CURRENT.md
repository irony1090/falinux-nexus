# CURRENT

## 세션 시작 시 먼저 할 것 (12-10 낮 — RN dev 머지·INDEX 접기 끝, FL 시작 전)
1. 없음 — 사용자 지시를 기다린다. 다음 = **FL(던져 맞추기)**: 사용자가 고를 것 = FL-A(감각 시안) 먼저 할지(추천) · FL-1부터 Fable 전환(`/model`). 브랜치 `feat/fling`은 dev에서 딸 것(아직 안 땀)
2. dev = `e31c0ca`(RN 머지) + vault 커밋, **GitHub push 안 함**(요청 때). 다음 빌드 = RN 포함 → 쿠키 이름 바뀜(전 기기 한 번 로그아웃)·집 서버 env에 `DESK_PURGE_*` 있으면 이름 바꿔야 함

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 취향 문제, 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

## 하던 일 / 다음 한 걸음 (12-10 낮)
| 번호(이름) | 내용 | 상태 | 문서 |
|---|---|---|---|
| RN·웹 푸시·간이 이동·배포(12-10까지) | 끝 — 원문 `history/current-archive-15.md`, 파트 = `INDEX-desk-1209.md` | 끝(RN = dev `e31c0ca`, push 안 함) | `INDEX-desk-1209.md` |
| FL(던져 맞추기) | 12-10 사용자 새 요청: 카드를 던져 카메라 끝·공유 구역에 자석 배치. **규칙 확정(FL-Q1~Q14)** → `REF-fling.md` | 규칙 끝 · 남은 것 = FL-Q4(민감도) 처음 값 · 계획 표(칸 구조 확장 = DB·서버·프론트, 최상 = Fable 전환 요청) | `REF-fling.md` · `history/fling.md` |
| 발열 | 계속 고치는 터미널을 다시 그리는 비용 | 조사만, 사용자가 꺼낼 때 | `REF-rest-flicker.md` "발열 조사" |
- **어기면 안 되는 것**:
  - 웹 푸시: 구독 endpoint 호스트 목록(SSRF 막기) 유지 · 구독 행 `session_id` CASCADE · 송신 키는 해시만 · 푸시 로그엔 호스트만 · 서비스 워커에 fetch 핸들러 넣지 않음 · VAPID 키는 git에 안 넣음(`dev.env`는 git에 있음), 한 번 만들면 안 바꿈
  - 간이 이동: `setDeskMode`의 포커스 해제는 (기본·간이) -> (이동·선택)일 때만(QM-A) · `stepDir`는 `watchModeKeys` effect 의존 — 바뀌지 않게(순서 의존)
  - 용어: "이동 모드" = 카메라 모드 + 위치 판(Alt 길게·두 번) · "간이 이동 모드" = Alt 누른 채 또는 [이동] 길게 누름(판 없음) · "포커스" = 고른 카드 푸른 테두리. 해석 확인 질문에 답이 없으면 다시 묻는다
  - 코드 수정은 명시 승인 뒤에만 · 시험 문제는 모아 보고 + 고칠 모델 물음 · 시험 칸이 headless를 돌리는 동안 `src`·시험 스크립트를 고치지 않음
  - `keyHold.ts` 순서 의존 → `REF-move-mode.md` "순서 의존" · 보드 세 층 will-change = 기기로만 → `REF-rest-flicker.md`
  - 폰 확인 부탁 전 test1(8011)이 새 코드를 내주는지 curl 확인 · 타입 검사는 `npm run typecheck`(`tsc -b`)
- 감각 숫자(사용자가 바꾸자고 하면): 휠 `gesture.ts` `SLOW_LOG`·`FAST_LOG`·`V_SLOW`·`V_FAST` · `DECIDE_PX`(16) · `AREA_AXIS` 35° · 두 번 누름 `keyHold.ts` `TAP_GAP_MS` 350 · 길게 0.8초 · 간이 이동 `quickPad.ts` `QUICK_HOLD_MS` 400·`QUICK_DRAG_PX` 16
- 개발 환경(12-10 낮): 8022 = 12-10 10:5x 다시 켬(**VAPID 개발 키 없이** = 개발 푸시 꺼짐, 푸시 확인할 땐 `( . ~/.config/nexus/vapid-dev.env; ... go run . -env dev.env )`로 다시) · 개발 worker(`-env local.env`) · 8011 test1(12-10 `--force`로 다시 켬) · 8021 vite는 재부팅 뒤 안 켬
- 공유 구역 크기 조절 뒤 칸 수 안 바뀜(12-08 신고) = 덮어둠 → `BACKLOG.md` ZQ1

## 운영 상태 (12-09 확인)
- 지금 코드 = `apps/core`(`cmd/supervisor` · `cmd/worker` · `cmd/updater`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [supervisor worker frontend-react updater] [--os windows]`(대상 생략 = supervisor worker frontend-react) → `REF-build-scripts.md` · 지금 태그 줄 = `cmd/supervisor/env` `SUPERVISOR-PUSH-261209` · `cmd/worker/env` `WORKER-PUSH-261209`(12-09 밤 `261209-push` 빌드, 다음 빌드 때 바꿀 것)
- **지금 떠 있는 것**: test3 8013 = **`nexus-supervisor` 서비스**(`build/supervisor.env`, DB `nexus_build_supervisor`, 빌드 **`build/261209-push` = master `505dd2f`(태그 `supervisor-261209-push`), 12-10 10:17 교체**(그 전 `261209-label`), goose v9) · 옛 supervisor(서비스·DB `nexus_build`) = 12-10 지움(RN O1) · `nexus-worker`(이 PC) = `261209-push/worker`(12-10 10:17 재시작), 집 서버 `wss://nexus.irony1090.app`에 붙음 · 보관 터미널 = 12-10 09:56 재부팅으로 옛 `261208-focus/worker -hold` 끝남(그 폴더는 다음 정리 때 지워도 됨, `/proc/*/exe` 확인 먼저) · 집 서버 = **`261209-push` 묶음(12-10 오전 배포)** · 개발 supervisor 8022(12-10 10:5x 브랜치 `feat/rename-supervisor`로 다시 켬, 로그 `cmd/supervisor/log/supervisor.log`) · 개발 worker(`-env local.env`, 로그 `cmd/worker/log/worker.log`) · test1 vite 8011(12-10 다시 켬, 로그 scratchpad `dev/vite-8011.log`). **`build/`**: 12-08 오후 `261208-panel`(+`-win`·home-update) 추가 / 12-07 17:0x 정리 때 남김 `261207-spots`·`261207-pinchrel`·`261206-pinch`(각 -win·home-update 묶음) + `261124-pin`(_win, 옛 supervisor 되돌리기), 지움 = userenv·rootdev·camfont·gesture·261204-desk(+_win·-b·-c), 지우기 전 `/proc/*/exe` 확인(쓰는 것 없음). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- **12-09: 개발 supervisor 8022·test1 vite 8011 둘 다 꺼져 있어 다시 띄움**(8022 로그 `cmd/supervisor/log/supervisor.log`, 8011 로그 scratchpad `vite8011.log`) · **15:44 개발 worker도 켬**(사용자 요청, `cmd/worker`에서 `go run . -env local.env`, 로그 `cmd/worker/log/worker.log`, 8022에 접속 성공) · 그 전: 8022 = 12-08 11:34 · 8011 = 12-08 16:1x(옛 `gesture.ts`를 내주고 있었음, 로그 scratchpad `dev/vite-8011.log`). 예전: 8022 = 12-07 17:19 `cmd/supervisor`에서 다시 띄움(작업P 폴더 이동, 로그 `cmd/supervisor/log/supervisor.log`), 개발 worker는 안 붙어 있음(터미널 확인 때 `cmd/worker`에서 `go run . -env local.env`, 시험 칸이 쓸 땐 직접 띄우고 끔). 8022 재시작 = PID로 `supervisor`와 부모 `go` 끄고 `cmd/supervisor`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/supervisor.log`
- **git**: **평소 = 파트 브랜치 -> dev(`--no-ff`), push = dev만. master = 배포할 최종 빌드가 완성됐을 때만 dev 머지 + 태그**(12-07 밤 사용자, MEMORY "git 브랜치"). **12-10 push: GitHub dev = `4d1f73c` · master = `505dd2f` · 태그 `supervisor-261209-push` (모두 push 끝)** · 태그(그 전 것은 push됨) `desk-261204`·`desk-261207-spots`·`supervisor-261208-panel`·`-layer`·`-focus`·**`supervisor-261209-move`(= `882dfb0`, 지금 집 서버 빌드)**. 원격 = ssh + `id_irony1090`(저장소 `core.sshCommand`, 메모리 `git_remote_push`). 푸시는 요청 때만 · 커밋 제외 = `apps/core/cmd/irony/`(사용자 스크래치)·`cmd/worker/test.env`·user vault
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/supervisor/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-supervisor`·옛 `-u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음 · 마이그레이션 번호는 착수 때 실제 다음 번호로
- **herdr 칸**: 12-09 = `w7:pB`(오른쪽, 지금 회귀 시험 Sonnet high). 옛 w7:pA = 시험 칸(12-08 저녁 레이어 회귀 끝, Sonnet xhigh, 컨텍스트 거의 참 = 다음엔 `/exit` 뒤 새로 켬 — `herdr agent start <소문자 이름> --kind claude --pane w7:pA -- --model sonnet --effort xhigh --permission-mode auto "<지시문> 읽고 진행"`, timed out이어도 뜸). 칸 지시문은 scratchpad(재부팅 때 사라짐). 다시 쓰기 전 free space 확인 또는 `/exit` 뒤 새로 켬(지시문 파일 경로를 프롬프트로)
- 고치지 않고 모아 둔 것: vite 화면 JS 1.5MB 경고 · `dbTail`은 잘못된 바이트가 많으면 4096바이트를 조금 넘을 수 있음(`text` 칸이라 무해)
- **외부 접속**: test1 = https://test1.falinux.com(8011 vite) · test3 = 8013 · 8012 = 12-07 밤 비어 있음(옛 test2 개발 supervisor 자리, 지금 개발 supervisor = 127.0.0.1:8022) → `REF-external-access.md`
- **API 키가 든 파일(남에게 넘기지 말 것)**: `build/supervisor.env.bak-261123`(chmod 600) · `build/worker-261123.log`(평문 줄)
- 남은 흔적(정리 여부 사용자 미정): DB `nexus_keep`·`nexus_fv_tmp`·`nexus_member_tmp`·`nexus_api_tmp`·`nexus_td_tmp`·`nexus_vv_tmp` · 확인용 노드 irony `test` 등 · VM `nexus-win`(시험할 때만 켬, → `REF-windows-vm.md`)
- 열린 것(사용자가 꺼낼 때만): 집 서버 Caddy `atcha.irony1090.app` -> `localhost:8012`(Nexus 아님, 뒤 서버 없음) → `REF-home-direct.md` "도메인 추가 절차"
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만)
- 옛 줄 원문: 12-07 밤 내린 11-02 운영 상태·옛 포인터·Vue 시절 유지 사항 → `history/current-archive-14.md` / 그 전 → `INDEX-current-archive.md`

## 현재 날짜
2026-12-10

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

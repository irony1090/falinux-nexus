# CURRENT

## 세션 시작 시 먼저 할 것 (12-08 밤 — MF2(위치 판 포커스)·각도 35° 커밋·배포 끝)
1. **U1(실사용 확인)을 묻는다**: 집 서버(지금 `261208-focus`)를 폰에서 써 본 결과 — 낮은 배율(20~30%) 깜빡임이 사라졌는지 · 발열이 줄었는지(안 줄면 H1(터미널 갱신 묶기) 조율 → `REF-rest-flicker.md` "발열 조사") · PC 위치 판(Esc로 닫은 뒤 카메라 그대로·푸른 테두리 없음). 두 번 탭 끌기 각도는 확인 끝("조작하기 좋아졌어")
2. P1(GitHub push)을 다시 묻는다(태그 셋: panel·layer·focus)
3. 그 뒤 보류 중인 **웹 푸시 알림 조율**(N2·N1·N4부터, Fable 전환 요청 먼저) 또는 `BACKLOG.md`에서 다음 파트 고르기 — 사용자에게 물음

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| U1(실사용 확인) | "낮은 배율(20~30%)에서 깜빡임이 사라졌는지 / 발열이 줄었는지 / 휠 감각과 두 번 탭 끌기 판정이 괜찮은지" | 깜빡임 고침의 실사용 확인 + 발열을 더 고칠지(H1) + 감각 숫자 조정 여부가 정해짐 | 발열이 그대로면 H1(포커스 없는 터미널은 화면 갱신을 초당 5번쯤으로 묶기) 추천 | `REF-rest-flicker.md` |
| P1(GitHub push) | "master·dev·태그(`supervisor-261208-panel`·`supervisor-261208-layer`·`supervisor-261208-focus`)를 GitHub에 push할까요?" | 규칙상 master 배포 빌드 땐 master·dev 둘 다 push(메모리 `git_remote_push`)지만 push는 요청 때만이라 물음. 하면 `git push origin master dev supervisor-261208-panel supervisor-261208-layer supervisor-261208-focus` | push 추천(배포 빌드와 GitHub 기록을 맞춤) | 아래 "운영 상태" git 줄 |
| N1(명령 끝 판정) | "명령이 끝난 것을 무엇으로 알까요? ① AI(Claude Code Stop 훅 등)가 API를 불러 알림 ② shell 프로세스 종료를 worker가 감지" | 웹 푸시(보류 중). ①이면 API + 토큰 + 훅 예시만, ②면 worker·프로토콜까지 손댐 | ① 추천(AI가 언제 끝났는지 제일 잘 앎), ②는 나중 | `REF-user-env.md` "배경"·"웹 푸시 메모" |
| N2(받는 사람 범위) | "R1(본인만)·R2(본인 + 기기 고르기)·R3(공유 관계)·R4(아무 회원) 중 어디까지?" | 넓을수록 권한 판정·스팸 막기가 필요해 범위가 커짐 | R1 + API 본문에 받는 사람 칸은 미리 추천 | 같은 곳 |
| N4(눌렀을 때) | "알림을 누르면 어디로 갈까요?" | 서비스 워커 notificationclick 동작·API 본문에 링크 칸이 필요한지가 정해짐 | 보낼 때 링크를 같이 받음, shell에서 보낸 것은 그 터미널 카드로 추천 | 같은 곳 |
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 취향 문제, 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

## 하던 일 / 다음 한 걸음 (12-08 밤)
탁자 손질 12-08(위치 판·탁자 이름·지우기·휠 가속·DECIDE_PX 16)은 마감 → `INDEX-desk-1208.md`. 그 뒤 사용자 신고로 고침 진행:
| 번호(이름) | 내용 | 상태 | 문서 |
|---|---|---|---|
| MF1(모드 포커스) | 카메라·선택 모드에 들어가면 고른 카드도 해제, PC는 나올 때 포커스 안 되돌림 | 커밋 `3c3116a`·시험 통과·`261208-layer`에 들어감. **사용자가 신고한 증상은 이게 아니었음**(카메라 모드로 잘못 짚음) — 같은 규칙이라 그대로 둠, MF2 리팩토링 때 `deskFocus.ts`로 합침 | `REF-desk-1208.md` "MF1" |
| MF2(위치 판 포커스) + 포커스 리팩토링 | **사용자의 진짜 신고**: Ctrl+Alt 위치 판으로 이동한 뒤 닫으면 포커스가 터미널로 돌아가 카메라가 따라감, 열 때 푸른 테두리도 남음. 사용자 "고치는데 리팩토링 — 별도 파일로 캡슐화" | **끝(12-08 밤)**: RF1 = ① 모두 없앰, `deskFocus.ts` · 시험 전부 통과 · 각도 35°도 같이 · 커밋 `fix/desk-focus` -> dev -> master + 태그 `supervisor-261208-focus` · 집 서버·test3 `261208-focus` 배포 끝 | `REF-desk-1208.md` "MF2 + 포커스 리팩토링 안" |
| 정지 깜빡임(레이어 배율 기준) | 터치 기기 75% 미만에서 보드 세 층을 레이어로 안 올림(`Board.tsx` `LAYER_MIN_S`) | 커밋 `278a36a`·회귀 전부 통과·집 서버·test3 배포 끝. 실사용 확인(U1) 대기 | `REF-rest-flicker.md` |
| 발열 | 화면을 계속 고치는 터미널을 다시 그리는 비용(headless 메인 스레드 약 0.7초/초) | 조사만. U1 답을 보고 H1 여부 결정 | `REF-rest-flicker.md` "발열 조사" |
- **어기면 안 되는 것(이번 대화에서 정함)**:
  - 사용자 용어: **"이동 모드" = Ctrl+Alt 위치 판**(카메라 모드 아님) · **"포커스" = 고른 카드의 푸른 테두리**(`Table` `sel`). 내 해석을 확인하는 질문에 답을 못 받았으면 진행하지 않고 다시 묻는다(메모리 `feedback_confirm_before_proceed`)
  - 코드 수정은 사용자의 명시 승인("고쳐줘"·"추가해보자" 등) 뒤에만 — "모델바꿨어"처럼 간접 신호로 고치려다 자동 모드 검사에 막혔음
  - 보드 세 층 will-change = 움직임이 아니라 **배율로만** 정함, 터치 기기 0.75 미만에선 안 올림(`REF-rest-flicker.md` "규칙")
  - 폰 확인을 부탁하기 전 test1(8011)이 **고친 파일을 새 코드로 내주는지** curl로 확인(메모리 `test1_dev_server`)
  - 시험 칸 대기 = 화면 글자가 아니라 `herdr agent list` 상태 값 + "shell" 없음으로 판정(칸이 백그라운드 실행을 남기거나 폭이 좁아지면 잘못 끝남)
- git: 메인 작업 트리 = `dev` · 12-08 밤 브랜치 `fix/desk-focus`(MF2·각도 35°·시험 스크립트 8개·vault) -> dev `--no-ff` -> master 머지 + 태그 `supervisor-261208-focus` · 전부 로컬(push 전 = P1). `apps/core/cmd/worker/log/`는 커밋하지 않음
- 빌드: `build/261208-focus`(test3)·`261208-focus-win`·집 서버 묶음 `home-update/261208-focus`(web `index-B_YxQ6VV.js`), 둘 다 배포 끝·확인(12-08 밤) → `REF-home-deploy-updater.md`. 직전 `261208-layer`는 되돌리기용으로 남김
- 감각 숫자(사용자가 바꾸자고 하면): 휠 `gesture.ts` `SLOW_LOG`·`FAST_LOG`·`V_SLOW`·`V_FAST`(한 칸이 deltaY 120인 기기는 한 번만 굴려도 약 11% — 거슬리면 `V_SLOW` 0.6) · 판정 `DECIDE_PX`(16) · **두 번 탭 끌기 확대/사각형 각도 `AREA_AXIS` 20° -> 35°(12-08 밤 사용자 "비스듬히 끌면 사각형으로 감", 커밋 전, 단위 시험 경계 30°/40° 추가)** · 두 번 탭 거리 `DBL_TOL` 40px·`DBL_MS` 300(화면 px, 탁자 배율 무관)
- 개발 worker = 12-08 14:33 `cmd/worker`에서 띄워 둠(`go run . -env desk.env`, 로그 `cmd/worker/log/dev-worker.log`), 8022에 붙음. 필요 없으면 PID로 끔
- **웹 푸시 알림(보류, 12-08)**: 결정·질문 = `REF-user-env.md` "배경"·"웹 푸시 메모". N5(구독 주인) = 로그인 세션에 묶음 정함. N2·N1·N4 답 대기
- 공유 구역 크기 조절 뒤 칸 수 안 바뀜(12-08 신고) = 다른 기기가 크기 주인이었던 것, 덮어둠 → `BACKLOG.md` ZQ1

## 운영 상태 (12-08 밤 확인)
- 지금 코드 = `apps/core`(`cmd/supervisor` · `cmd/worker` · `cmd/updater` · `cmd/deskmove`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [supervisor worker frontend-react updater deskmove] [--os windows]`(대상 생략 = supervisor worker frontend-react) → `REF-build-scripts.md` · 지금 태그 줄 = `cmd/supervisor/env` `SUPERVISOR-FOCUS-261208` · `cmd/worker/env` `WORKER-FOCUS-261208`(12-08 밤 `261208-focus` 빌드, 다음 빌드 때 바꿀 것)
- **지금 떠 있는 것**: test3 8013 = `nexus-desk` 서비스(DB `nexus_build_desk`, 빌드 **`build/261208-focus` = master(태그 `supervisor-261208-focus`), 12-08 밤 교체**(그 전 `261208-layer`), goose v8) · 옛 `nexus-supervisor` = disabled·꺼짐(DB `nexus_build`·`CURR/supervisor` -> `261124-pin` 되돌리기용 보관, 이름 바꾸기 파트 SQ1(옛 supervisor) 때 정함) · `nexus-worker`(이 PC) = `261208-focus/worker`(12-08 밤 재시작), 집 서버 `wss://nexus.irony1090.app`에 붙음 · **보관 터미널 3개가 `261207-pinchrel/worker`로 돎(지우지 말 것)** · 집 서버 = **`261208-focus` 묶음(12-08 밤 배포 끝, 커밋 전 작업 트리로 빌드)** · 개발 desk 8022 · test1 vite 8011(로그 scratchpad `dev/vite-8011.log`). **`build/`**: 12-08 오후 `261208-panel`(+`-win`·home-update) 추가 / 12-07 17:0x 정리 때 남김 `261207-spots`·`261207-pinchrel`·`261206-pinch`(각 -win·home-update 묶음) + `261124-pin`(_win, 옛 supervisor 되돌리기), 지움 = userenv·rootdev·camfont·gesture·261204-desk(+_win·-b·-c), 지우기 전 `/proc/*/exe` 확인(쓰는 것 없음). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- 개발 supervisor 8022 = 12-08 11:34 다시 띄움 · test1 vite 8011 = **12-08 16:1x 다시 띄움**(옛 `gesture.ts`를 내주고 있었음, 로그 scratchpad `dev/vite-8011.log`). 예전: 8022 = 12-07 17:19 `cmd/supervisor`에서 다시 띄움(작업P 폴더 이동, 로그 `cmd/supervisor/log/desk.log`), 개발 worker는 안 붙어 있음(터미널 확인 때 `cmd/worker`에서 `go run . -env desk.env`, 시험 칸이 쓸 땐 직접 띄우고 끔). 8022 재시작 = PID로 `supervisor`와 부모 `go` 끄고 `cmd/supervisor`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/desk.log`
- **git**: **평소 = 파트 브랜치 -> dev(`--no-ff`), push = dev만. master = 배포할 최종 빌드가 완성됐을 때만 dev 머지 + 태그**(12-07 밤 사용자, MEMORY "git 브랜치"). 로컬 `dev` = 12-07 밤 만듦(origin/dev 추적), 로컬 master = origin/master `60022b0`로 되돌림. GitHub master = `60022b0`(그 전 규칙대로 섞여 있음·그대로 둠) · GitHub dev = `abf5f62`(12-07 밤 push). 태그 `desk-261204`(= `3e7df26`) · `desk-261207-spots`(= `161141a`, 12-07 밤 push) · `supervisor-261208-panel`(= `f4a6325`, 12-08 오후) · **`supervisor-261208-layer`(= `4f6031a`, 12-08 저녁, 지금 test3·집 서버 빌드)** — 둘 다 로컬만(push 전). 로컬 dev = `3c0c0f8`, master = `4f6031a`. 원격 = ssh + `id_irony1090`(저장소 `core.sshCommand`, 메모리 `git_remote_push`). 푸시는 요청 때만 · 커밋 제외 = `apps/core/cmd/irony/`(사용자 스크래치)·`cmd/worker/test.env`·user vault
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/desk/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음 · 마이그레이션 번호는 착수 때 실제 다음 번호로
- **herdr 칸**: w7:pA = 시험 칸(12-08 저녁 레이어 회귀 끝, Sonnet xhigh, 컨텍스트 거의 참 = 다음엔 `/exit` 뒤 새로 켬 — `herdr agent start <소문자 이름> --kind claude --pane w7:pA -- --model sonnet --effort xhigh --permission-mode auto "<지시문> 읽고 진행"`, timed out이어도 뜸). 칸 지시문은 scratchpad(재부팅 때 사라짐). 다시 쓰기 전 free space 확인 또는 `/exit` 뒤 새로 켬(지시문 파일 경로를 프롬프트로)
- 고치지 않고 모아 둔 것: vite 화면 JS 1.5MB 경고 · `dbTail`은 잘못된 바이트가 많으면 4096바이트를 조금 넘을 수 있음(`text` 칸이라 무해)
- **외부 접속**: test1 = https://test1.falinux.com(8011 vite) · test3 = 8013 · 8012 = 12-07 밤 비어 있음(옛 test2 개발 supervisor 자리, 지금 개발 supervisor = 127.0.0.1:8022) → `REF-external-access.md`
- **API 키가 든 파일(남에게 넘기지 말 것)**: `build/supervisor.env.bak-261123`(chmod 600) · `build/worker-261123.log`(평문 줄)
- 남은 흔적(정리 여부 사용자 미정): DB `nexus_keep`·`nexus_fv_tmp`·`nexus_member_tmp`·`nexus_api_tmp`·`nexus_td_tmp`·`nexus_vv_tmp` · `nexus_build`의 `smoke…` 계정 2개 · 확인용 노드 irony `test` 등 · VM `nexus-win`(시험할 때만 켬, → `REF-windows-vm.md`)
- 열린 것(사용자가 꺼낼 때만): test3 `swap.sh` 고칠지 → `REF-test3-service.md` · 집 서버 Caddy `atcha.irony1090.app` -> `localhost:8012`(Nexus 아님, 뒤 서버 없음) → `REF-home-direct.md` "도메인 추가 절차"
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만)
- 옛 줄 원문: 12-07 밤 내린 11-02 운영 상태·옛 포인터·Vue 시절 유지 사항 → `history/current-archive-14.md` / 그 전 → `INDEX-current-archive.md`

## 현재 날짜
2026-12-08

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

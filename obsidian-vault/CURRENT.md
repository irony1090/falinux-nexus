# CURRENT

## 세션 시작 시 먼저 할 것 (12-09 저녁 — `261209-label` 집 서버 배포 끝)
1. 없음 — 사용자 지시를 기다린다(12-09 저녁 묶음 배포·test3 교체·push 끝). 다음 파트 = `BACKLOG.md`에서 고름
2. 개발 worker(test1용, `cmd/worker` `go run . -env desk.env`)가 15:44부터 떠 있음 — 끄지 않음

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| N1(명령 끝 판정) | "명령이 끝난 것을 무엇으로 알까요? ① AI(Claude Code Stop 훅 등)가 API를 불러 알림 ② shell 프로세스 종료를 worker가 감지" | 웹 푸시(보류 중). ①이면 API + 토큰 + 훅 예시만, ②면 worker·프로토콜까지 손댐 | ① 추천(AI가 언제 끝났는지 제일 잘 앎), ②는 나중 | `REF-user-env.md` "배경"·"웹 푸시 메모" |
| N2(받는 사람 범위) | "R1(본인만)·R2(본인 + 기기 고르기)·R3(공유 관계)·R4(아무 회원) 중 어디까지?" | 넓을수록 권한 판정·스팸 막기가 필요해 범위가 커짐 | R1 + API 본문에 받는 사람 칸은 미리 추천 | 같은 곳 |
| N4(눌렀을 때) | "알림을 누르면 어디로 갈까요?" | 서비스 워커 notificationclick 동작·API 본문에 링크 칸이 필요한지가 정해짐 | 보낼 때 링크를 같이 받음, shell에서 보낸 것은 그 터미널 카드로 추천 | 같은 곳 |
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 취향 문제, 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

## 하던 일 / 다음 한 걸음 (12-09)
| 번호(이름) | 내용 | 상태 | 문서 |
|---|---|---|---|
| **이동 모드 파트(12-09)** | 카메라 모드 + 위치 판 합치기(CM1~CM10) + 선택 모드 키 Ctrl(CM8) + 머리 띠 두 번 맞춤(HD1)·구역 이름표 두 번 맞춤(HD2)·이름표 따라오기(ZL1) | 구현·단위 시험 끝(tsc · vitest 366) · headless: 이동 모드 묶음 통과, 맞춤 묶음 통과(새 실패 1 = UP1, B로 고쳐 통과) · 사용자 test1 확인 "괜찮은 것 같아"(이동 모드까지, 맞춤·이름표는 아직 안 봄) · 회귀 시험 실패 0(12-09) · **커밋·master 태그 `supervisor-261209-move`·push 끝 · 집 서버 `261209-move` 배포 끝, test3는 아직** | `REF-move-mode.md` · `history/move-mode.md` |
| **이동 모드 뒤 고침(12-09 오후~저녁)** | ZL1a(이름표 보이는 변 우선) · ZL1b(이름표 모양) · CM4b(PC Alt+화살표 = 입력도 옮김, 터치 기기 제외) · **ZL2(이름표 바깥 우선: 위 바깥 -> 아래 바깥 -> 없으면 숨김, 안쪽 자리 없앰)** | 구현·시험 끝 · 사용자 test1·폰 확인 끝 · **커밋 `fix/move-mode-after` -> dev -> master 태그 `supervisor-261209-label` · 빌드 `261209-label`(+`-win`·home-update) 끝, 집 서버 배포(16:57)·test3 교체(17:01)·push 끝** | `REF-move-mode.md` · `history/move-mode.md` |
| **FD1a(터치 기기 레이어 없음, 12-09 저녁)** | 펼친 폴드 이동 깜빡임(FD1) 고침 = 터치 기기는 배율과 상관없이 보드 세 층 will-change 안 올림, PC는 늘 올림. 진단 코드 지움 | 구현·시험 끝 · **사용자 폰 확인 "좋은 것 같아, 부드러워"** · 위 묶음과 같이 커밋·빌드 | `REF-rest-flicker.md` "FD1"·"FD1a 고침" |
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
- 12-09 저녁 시험(Fable 직접, 전부 통과): typecheck · vitest 369 · `f3-tagfix` C1~C5·L1~L4 73/73 · `f3-layers SETTLE=1` 6/6 · `f5-zones` 전체 607/608(실패 1 = 낡은 overlap 두 손가락 이동) · `f6-gesture OWN=1` F·P 36/36 · `f3-tagfix` C5 4/4(ZL2 뒤)
- BACKLOG 낡은 시험(이번에도 실패, 손대지 않음): f7-frame 새 카드 자리 5·[축소] 단추 · f5-overlap 두 손가락 이동
- git: 12-08 밤 push 끝(GitHub master `ad8f046`·dev `7c485c8`·태그 panel·layer·focus). 12-09 이동 모드 = `feat/move-mode` -> dev -> master + 태그 `supervisor-261209-move`, push 끝(GitHub dev `80a6720`·master `882dfb0`). `apps/core/cmd/worker/log/`는 커밋하지 않음 · **12-09 저녁 = `fix/move-mode-after` -> dev(`8497e05`) -> master(`3f34666`) + 태그 `supervisor-261209-label`, push 끝**
- 빌드: 집 서버 = `261209-label`(12-09 16:57 배포) · test3 = `261209-label`(12-09 17:01 교체). `261209-move`는 되돌리기용, `261208-focus`는 보관 터미널 4개(`worker -hold`)가 아직 실행 중이라 지우면 안 됨. **`build/`는 최신 3벌만 남김(12-09 사용자): `261209-label`·`261209-move`·`261208-focus`(각 linux·`-win`·`home-update/`)** — 지움 = 261208-layer·panel·261207-spots·pinchrel·261206-pinch·261124-pin(+_win, 옛 `nexus-supervisor` 되돌리기용 → 그 서비스·`CURR/supervisor` 링크는 가리킬 파일 없음, disabled라 무해). 새 빌드 뒤에도 3벌 유지(쓰는 것은 `/proc/*/exe`로 확인 뒤)
- **타입 검사는 `npm run typecheck`(`tsc -b`)** — `tsc --noEmit -p .`는 앱 코드를 안 봄(12-09 빌드 때 오류 1건 늦게 발견)
- 감각 숫자(사용자가 바꾸자고 하면): 휠 `gesture.ts` `SLOW_LOG`·`FAST_LOG`·`V_SLOW`·`V_FAST` · `DECIDE_PX`(16) · `AREA_AXIS` 35° · 두 번 누름 `keyHold.ts` `TAP_GAP_MS` 350·탭 = 0.2초 안 · 길게 0.8초
- **웹 푸시 알림(보류, 12-08)**: 결정·질문 = `REF-user-env.md` "배경"·"웹 푸시 메모". N5(구독 주인) = 로그인 세션 정함. N2·N1·N4 답 대기(사용자가 꺼낼 때, Fable 전환 요청 먼저)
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

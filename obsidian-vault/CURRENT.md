# CURRENT

## 세션 시작 시 먼저 할 것 (12-12 밤 — 브랜치 dev, 코드 깨끗. V1(터미널 WebGL 오른쪽 빈 띠 없앰) 커밋·머지·태그 `supervisor-261212-stretch`, test3 교체 끝, 집 서버 묶음 준비(사용자 배포 대기), **dev·master·태그 push 전**. 모델 = Opus)
1. 없음 — 사용자 지시를 기다린다(FL·CT는 12-12 마감·`INDEX-desk-1211.md`로 접음)
2. 사용자가 며칠 H2를 써 봄(12-11 밤 "며칠써볼게") — 사용자가 꺼내면: 발열·깜빡임 결과 듣기 -> 바쁠 때 아직 늦으면 H1(포커스 없는 터미널 그리기 묶기, `BACKLOG.md`·`REF-term-latency.md` "고칠 후보") 계획 표 제시 / 문제 없으면 설정 "터미널 그리기" 스위치를 남길지·H2 파트 마감을 물음
- 결정(12-11): 폰 기본값도 WebGL 켬(사용자 폰 확인 "깜빡임 없음", W-D1 바꿈) · 설정 "이 브라우저에서만 > 터미널 그리기"(자동/켬/끔)는 **사용자가 며칠 써 보게 그대로 둠**("설정은 바꿀수있도록 계속 냅둬줘") · H1은 안 함(며칠 뒤 정함)
- 할 수 없는 것(12-11 확인): Claude in Chrome으로 집 서버 updater에 묶음 올리기 — 올리기 도구가 한 번에 10MB까지라 exe 28MB를 못 올림 + 사용자 크롬이 꺼져 있으면 연결 없음 -> 집 서버 묶음은 사용자가 올림
- 측정 도구(다시 쓸 때): `~/.cache/nexus-claude/ct/smoke/lt-pan.mjs`(`GPU=1 PREVIEW=1 TRACE=0 SEC=5 DIST=<빌드>`, 시험 포트 5051을 써서 e2e와 동시에 못 돌림 — 부하는 vitest 반복으로) · `gl-smoke.mjs`·`lt-cols.mjs` · 빌드 비교용 scratchpad `dist-lt`(전)·`dist-h2`(후)는 지워질 수 있음 · 사용자 성능 기록 `obsidian-vault/성능/*.json.gz`는 **커밋에 넣지 않음**(`git add obsidian-vault -- ':!obsidian-vault/성능'`)
- 결정(12-12, KC): 탁자 첫 종료 창 = 취소·종료하고 닫기·종료(강제 종료하고 닫기는 안 넣음, 사용자 "종료하고 닫기만") · 치운 종료 중 카드는 끝날 때까지 모아 보기 목록에 흐린 줄 + 상태 칩(서버 규칙 바꿈 → `REF-react-rework-s2.md` "닫기") · 종료 신호로 끝나도(143) 칩은 FAIL(그대로 둠)
- 교훈(12-12): **지금 화면 동작은 `REF-react-rework-*`와 코드로 확인** — 옛 보드 문서(`REF-process-kill`·`REF-board-close`)로 답해 "첫 창에 종료하고 닫기가 있다"고 틀리게 말함
- herdr 칸: 내 세션 `w7:pE` · `w7:pF`(G0 시험, 세션 닫음, 빈 셸) · `w7:pG`(`g3` Sonnet xhigh, 일 끝·쉬는 중 — 다시 쓰기 전 컨텍스트 확인)

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 취향 문제, 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

## 고치지 않고 모아 둔 문제
| 번호(이름) | 내용 | 고칠 곳 |
|---|---|---|
| GB3(폭 360 이동 모드 알약) | `f6-gesture` GB3: 오른쪽 틈 -6px(알약이 6px 넘침). FL이 바꾼 코드가 아님, 원인·언제부터인지 미확인 | `CameraTools.tsx` `CamPill` — 먼저 dev에서도 실패하는지 볼 것 |
- 시험에서 나와 고친 것(12-10, FL-B1~B3·FL-C1~C4) = 모두 커밋·배포 끝 → `REF-fling.md`·`REF-fling-area.md` "시험에서 나온 것"
- `f5-overlap` 두 손가락 이동 1건 = BACKLOG의 낡은 시험(그대로) · `f6-gesture` I 묶음(가장자리 카메라 밀기)은 흔들림(12-10 부하 7~13일 때 실패 항목이 매번 바뀜 · **12-11 부하 1~2에서도 I1 한 번 실패, 다시 돌리면 37/37** — 부하만의 문제가 아닐 수 있음, 원인 미확인)

## 하던 일 / 다음 한 걸음 (12-11 밤)
| 번호(이름) | 내용 | 상태 | 문서 |
|---|---|---|---|
| LT(터미널 지연 원인 파악) | 원인 확정(12-11 16:3x): **xterm DOM 그리기가 탭 메인 스레드를 채움**(사용자 성능 기록 2개: 안 움직여도 76~110%, keydown 처리 기다림 최대 264ms) + 끌기 땐 축소 지도가 프레임마다 카드 표시 전부를 다시 씀. 전송·서버·herdr·Claude·GPU 아님. 브라우저 PC = herdr·e2e PC = 이 PC | **끝(원인 파악)** → 고치기 = H2 줄 | `REF-term-latency.md` ↔ `history/term-latency.md` · `REF-term-latency-trace.md` ↔ `history/term-latency-trace.md` |
| H2(터미널 WebGL 그리기) | 터미널을 WebGL로(보이는 8개·화면 밖 10초면 뗌·잃으면 DOM·소프트웨어 GL은 DOM) + 칸 수는 DOM 칸 폭 + 설정 "터미널 그리기" + 축소 지도 끌기 비용(G7). 측정: 바쁠 때 탭 CPU 61~63% -> 24%(무거운 부하 98~102% -> 55~61%, 끌기 처리 4배) | **끝: master 태그 `supervisor-261211-webgl` push, test3·집 서버 배포(12-11 밤)**. 남은 것 = 사용자가 며칠 써 봄 · H1은 그 뒤 | `REF-term-webgl.md` ↔ `history/term-webgl.md` · `REF-term-webgl-build.md` ↔ `history/term-webgl-build.md` |
| V1(터미널 WebGL 가로 늘림, 12-12 밤) | 서피스 175% 오른쪽 빈 띠 신고 -> WebGL 화면을 DOM 폭만큼 scaleX | **끝: dev `98e1229` -> master `3ad0346`(태그 `supervisor-261212-stretch`), test3 교체(23:23), 집 서버 묶음 `build/home-update/261212-stretch` 준비. 사용자 test1 확인 "서피스·폰 괜찮"**. 남은 것 = 집 서버 배포(사용자)·배포 뒤 curl 확인·push(요청 때) | `REF-term-webgl-build.md` "V1" · `REF-home-deploy-updater.md` "12-12 밤" |
| KC(종료하고 닫기·목록 칩, 12-12) | 탁자 첫 종료 창에 "종료하고 닫기" + 모아 보기 목록 터미널 줄 끝 상태 칩 + 서버 "끝날 때까지 남김"(치운 종료 중 카드를 끝날 때까지 흐린 줄로) | **끝: dev `f19055a` -> master `4e5fac9`(태그 `supervisor-261212-killclose`, 12-12 push), test3 교체(12-12 13:11), 집 서버 배포 끝(12-12 13시대, 공개 해시 확인), 사용자 확인 "잘돼", dev·master·태그 push 끝(12-12)** |  `REF-react-rework-f3.md` "머리 띠·닫기" · `history/process-kill.md` "12-12" |
| 발열 | 계속 고치는 터미널을 다시 그리는 비용 | 조사만, 사용자가 꺼낼 때 | `REF-rest-flicker.md` "발열 조사" |
- **어기면 안 되는 것**:
  - 웹 푸시: 구독 endpoint 호스트 목록(SSRF 막기) 유지 · 구독 행 `session_id` CASCADE · 송신 키는 해시만 · 푸시 로그엔 호스트만 · 서비스 워커에 fetch 핸들러 넣지 않음 · VAPID 키는 git에 안 넣음(`dev.env`는 git에 있음), 한 번 만들면 안 바꿈
  - 간이 이동: `setDeskMode`의 포커스 해제는 (기본·간이) -> (이동·선택)일 때만(QM-A) · `stepDir`는 `watchModeKeys` effect 의존 — 바뀌지 않게(순서 의존)
  - FL(던져 맞추기)·CT(카드 터치)·ZM1·GT1(마감 12-12): 코드를 다시 건드리면 → `INDEX-desk-1211.md` "어기면 안 되는 것" 원문 · 각 REF "지킬 것"
  - H2(터미널 WebGL 그리기): 칸 수는 렌더러와 무관하게 글자 폭 그대로(W-D2 — WebGL 칸 폭으로 세면 폰·DOM 보는 쪽이 넘침) · headless 기본(SwiftShader)은 DOM으로 남겨 기존 e2e가 그대로 돌게(W-D4, `failIfMajorPerformanceCaveat`로는 못 거름) · 터치 기기도 자동 = 켬(12-11 밤 바꿈, 사용자 확인) · 뗄 때·터미널 없앨 때 WebGL 컨텍스트를 직접 놓음(애드온 dispose는 안 놓음 — 순서 = dispose 다음, `termGl.ts` 머리 주석) · 보드 좌표 층에 will-change 추가 금지는 그대로 → `REF-term-webgl.md`
  - 측정 때: e2e 묶음은 같은 포트(5051·5062)라 동시에 둘 못 돌림 · 사용자 PC에 부하를 거는 일(e2e·headless)은 알리고, 끄라면 바로 끔(12-11 "지금 느려")
  - 용어: "이동 모드" = 카메라 모드 + 위치 판(Alt 길게·두 번) · "간이 이동 모드" = Alt 누른 채 또는 [이동] 길게 누름(판 없음) · "포커스" = 고른 카드 푸른 테두리. 해석 확인 질문에 답이 없으면 다시 묻는다
  - 코드 수정은 명시 승인 뒤에만 · 시험 문제는 모아 보고 + 고칠 모델 물음 · 시험 칸이 headless를 돌리는 동안 `src`·시험 스크립트를 고치지 않음
  - `keyHold.ts` 순서 의존 → `REF-move-mode.md` "순서 의존" · 보드 세 층 will-change = 기기로만 → `REF-rest-flicker.md`
  - 폰 확인 부탁 전 test1(8011)이 새 코드를 내주는지 curl 확인 · 타입 검사는 `npm run typecheck`(`tsc -b`)
- 감각 숫자(사용자가 바꾸자고 하면): 두 손가락 크기 조절 가속 `gesture.ts` `SIZE_V_SLOW` 0.3·`SIZE_V_FAST` 1.2·`SIZE_GAIN_MAX` 2 · 휠 `gesture.ts` `SLOW_LOG`·`FAST_LOG`·`V_SLOW`·`V_FAST` · `DECIDE_PX`(16) · `AREA_AXIS` 35° · 두 번 누름 `keyHold.ts` `TAP_GAP_MS` 350 · 길게 0.8초 · 간이 이동 `quickPad.ts` `QUICK_HOLD_MS` 400·`QUICK_DRAG_PX` 16
- 개발 환경(12-11 10:1x 재부팅 뒤 다시 켬): 8022 개발 supervisor(`dev.env`, **VAPID 개발 키 없이** = 개발 푸시 꺼짐, 푸시 확인할 땐 `( . ~/.config/nexus/vapid-dev.env; ... go run . -env dev.env )`로 다시, 개발 DB goose v11) · 개발 worker(`-env local.env`, 로그 `cmd/worker/log/worker-dev.log`) · 8011 test1 vite(NL3·TR2·NL4·T-NL3a·T-TR2a 코드가 나감, 사용자 폰 확인 "동작 맘에든다") · 8021 vite는 안 켬 · 12:53 GT1-b 코드로 8022 다시 켬
- 공유 구역 크기 조절 뒤 칸 수 안 바뀜(12-08 신고) = 덮어둠 → `BACKLOG.md` ZQ1

## 운영 상태 (12-09 확인)
- 지금 코드 = `apps/core`(`cmd/supervisor` · `cmd/worker` · `cmd/updater`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [supervisor worker frontend-react updater] [--os windows]`(대상 생략 = supervisor worker frontend-react) → `REF-build-scripts.md` · 지금 태그 줄 = `SUPERVISOR-STRETCH-261212` · `WORKER-STRETCH-261212`(12-12 23시 `261212-stretch` 빌드, 다음 빌드 때 바꿀 것)
- **지금 떠 있는 것**: test3 8013 = **`nexus-supervisor` 서비스**(`build/supervisor.env`, DB `nexus_build_supervisor`, 빌드 **`build/261212-stretch` = master 태그 `supervisor-261212-stretch`(push 전), 12-12 23:23 교체**, goose v11) · `nexus-worker`(이 PC) = `261212-stretch/worker`, 집 서버 `wss://nexus.irony1090.app`에 붙음 · 보관 터미널 3개 = `261210-fling/worker -hold`로 돎(**`build/261210-fling` 지우지 말 것**, 재부팅하면 끝남) · 집 서버 = **`261212-killclose` 묶음(12-12 13시대 사용자 배포) — `261212-stretch` 묶음 준비됨(`build/home-update/261212-stretch`, 사용자 배포 대기)** · 개발 supervisor 8022(12-11 12:53 GT1 코드로 다시 켬) · 개발 worker(`-env local.env`) · test1 vite 8011. **`build/`** = `261212-stretch`·`261212-killclose`·`261210-fling`(각 linux·-win·home-update, `261211-webgl`은 12-12 밤 지움 — `261210-fling`은 보관 터미널이 써서 남김). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- 8022 다시 켜는 법 = PID로 `supervisor`와 부모 `go` 끄고(`/proc/<pid>/cwd`가 `cmd/supervisor`인지 확인) `cmd/supervisor`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/supervisor.log` · 개발 worker = `cmd/worker`에서 `go run . -env local.env`(8022가 다시 켜지면 스스로 다시 붙음) · 그 전 기록 = `history/current-archive-15.md`
- **git**: **평소 = 파트 브랜치 -> dev(`--no-ff`), push = dev만. master = 배포할 최종 빌드가 완성됐을 때만 dev 머지 + 태그**(MEMORY "git 브랜치"). **12-11 14:3x push 끝: dev·master + 태그 `supervisor-261211-nametag`**(해시는 `git log`로). 작업 폴더 = dev(코드는 깨끗함, vault는 15:1x 정리분 커밋 전), `feat/name-tag` 브랜치는 남아 있음. 원격 = ssh + `id_irony1090`(메모리 `git_remote_push`). 푸시는 요청 때만 · 커밋 제외 = `apps/core/cmd/irony/`·`cmd/worker/test.env`·`cmd/worker/log/`·user vault · **커밋 메시지는 제목 다음 줄을 비울 것** · `git merge`는 `-F -`가 안 됨(`-m` 두 번)
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/supervisor/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-supervisor`·옛 `-u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음 · 마이그레이션 번호는 착수 때 실제 다음 번호로
- **herdr 칸**: 12-11 재부팅 뒤 내 세션 = `w7:pE`, 시험 칸 = `w7:pF`(오른쪽, 12:52부터 `zm1` — `tr2`는 컨텍스트 62% 남아 `/exit` 뒤 새로 켬). 칸 지시문·임시 확인 스크립트는 **`~/.cache/nexus-claude/ct/`에 옮겨 둠**(scratchpad는 재부팅 때 사라짐: `td1-probe.mjs`·`smoke/nl1·tr1·nl3.mjs`·지시문 4개). 새로 켜는 법·대기 함정 = 메모리 `herdr_agent_usage.md`(칸 지시문은 scratchpad라 재부팅 때 사라짐, 다시 쓰기 전 `/exit` 뒤 새로 켬)
- 고치지 않고 모아 둔 것: vite 화면 JS 1.5MB 경고 · `dbTail`은 잘못된 바이트가 많으면 4096바이트를 조금 넘을 수 있음(`text` 칸이라 무해)
- **외부 접속**: test1 = https://test1.falinux.com(8011 vite) · test3 = 8013 · 8012 = 12-07 밤 비어 있음(옛 test2 개발 supervisor 자리, 지금 개발 supervisor = 127.0.0.1:8022) → `REF-external-access.md`
- **API 키가 든 파일(남에게 넘기지 말 것)**: `build/supervisor.env.bak-261123`(chmod 600) · `build/worker-261123.log`(평문 줄)
- 남은 흔적(임시 DB·확인용 노드·VM `nexus-win`, 정리 여부 사용자 미정) → `history/current-archive-15.md` 끝
- 열린 것(꺼낼 때만): 집 서버 Caddy `atcha` 도메인 → `REF-home-direct.md` "도메인 추가 절차"
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만)
- 옛 줄 원문: 12-07 밤 내린 11-02 운영 상태·옛 포인터·Vue 시절 유지 사항 → `history/current-archive-14.md` / 그 전 → `INDEX-current-archive.md`

## 현재 날짜
2026-12-11

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

# CURRENT

## 세션 시작 시 먼저 할 것 (12-12 낮 정리 — 브랜치 dev = 원격과 같음, 코드 깨끗. KC(종료하고 닫기·목록 칩·끝날 때까지 남김) 배포·push 끝: test3·집 서버 = `261212-killclose`, 사용자 확인 "잘돼". 모델 = Opus)
1. **Q-FLc(FL·CT 파트 마감)를 다시 묻는다**(네 번째 — 답이 없으면 그대로 두고 "MEMORY 10.3k자로 한도 넘음, 마감하면 접겠다"만 보고). 그 밖엔 사용자 지시를 기다린다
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
| Q-FL1(구현하며 정한 것) | "규칙에 없던 곳은 제가 정해서 넣었습니다. 생각과 다른 것이 있으면 알려 주세요"(FL-1~5의 FL-D1~D9, 12-10 낮) + FL-6에서 정한 FL-E1~E8(17시쯤 "영역이 좁으면 알림만 띄우고 그냥 놓임 · 영역 카드도 변을 끌어 크기를 바꿀 수 있고 그러면 영역에서 빠짐"만 말로 알림) | 사용자 규칙에 없던 곳을 내가 정함 — 다르면 서버 규칙·시험 값·프론트를 같이 고쳐야 해서 dev 머지 전에 확인 | 지금대로 두기 추천. 답이 없으면 한 번 더 묻고, 그래도 없으면 지금대로 머지 | `REF-fling.md` "구현하며 정한 것" · `REF-fling-area.md` "구현하며 정한 것" |
| Q-FL2(폰 확인) | "test1은 새 코드로 떠 있어 바로 써 보실 수 있습니다" + "위치 영역은 일부러 아주 흐리게 그렸습니다. 너무 안 보이면 진하게 하겠습니다" + (17시) "FL-B3(던지기 속도를 처리 시각으로 잼) 수정은 실제 기기에서 아직 확인 못 함" | 던지는 느낌·흐림 정도·FL-6 동작(머물러 맞추기·떼기·경계선·다시 등록)은 사용자 손으로만 확인됨. 12-10 오후 한 번 써 보고 FL-6을 요청함(그 뒤 고친 것은 아직 안 써 봄) | 지금 값으로 두고 사용자 말에 따라 `SpotAreas.tsx`·`feature/desk/fling.ts` 상수 조정 | `REF-fling-area.md` "확인" |
| Q-FL10(위치 화면에서 화면 끝 끌기) | "위치를 등록한 바로 그 화면에서는 영역 벽이 화면 끝과 같아, 카드를 화면 끝으로 끌면 카메라가 밀리지 않고 영역 맞춤이 걸립니다 … 화면 끝 동작은 지금대로 둘까요?"(12-10 18:20) | 사용자가 요청한 "엣지에서 자석 배치"의 결과지만 그 화면에서는 끌어서 카메라를 못 밈(시험 칸 실측: 1.5초 끌기, 위치 없음 tx 0 -> -539 / 있음 0 -> 0). 바꾸면 `zone.store.ts` `hoverSnap`의 영역 대상 판정과 시험이 같이 바뀜 | 지금대로(영역 맞춤 우선) 추천 / 화면 끝과 겹친 벽에서는 카메라 밀기 우선 | `REF-fling-area.md` "시험에서 나온 것" |
| Q-FLc(FL·CT 파트 마감) | (12-11 14:5x에 CT와 같이 다시 물음, 12-11 밤까지 답 없음) "FL 파트를 마감으로 볼지 정해 주시면 vault의 FL 줄을 색인으로 접겠습니다"(12-10 18:4x, 답 없음) | 마감이면 MEMORY·HISTORY의 FL 줄을 INDEX로 접음(MEMORY 9.8k자, 한도 근처) | 사용자가 써 본 뒤 마감 추천 — CT 마감 때 같이 물어도 됨 | `REF-fling.md` · `REF-fling-area.md` |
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
| RN·웹 푸시·간이 이동·배포(12-10까지) | 끝 — 원문 `history/current-archive-15.md`, 파트 = `INDEX-desk-1209.md` | 끝(배포 `261210-fling`에 포함) | `INDEX-desk-1209.md` |
| FL(던져 맞추기) | 카드를 던져 카메라 끝·공유 구역·위치 영역에 자석 배치 + FL-6(위치 영역을 구역처럼) | **끝: dev `f18951a` -> master `a271ab6`(태그 `supervisor-261210-fling`) push, test3·집 서버 배포(12-10 밤)**. 남은 것 = 사용자 폰 확인(Q-FL1·Q-FL2·Q-FL10)·파트 마감(Q-FLc) | `REF-fling.md` · `REF-fling-area.md` · `REF-home-deploy-updater-1209.md` "12-10 저녁" |
| CT(카드 터치 손질) | NL1·TR1·TD1·NL3·TR2·NL4 + 같은 배포의 ZM1(최대 배율 125%)·GT1(손님 터미널) | **끝: dev `2734a43` -> master 태그 `supervisor-261211-nametag`, test3(14:25)·집 서버(14:4x) 배포**. 남은 것 = 파트 마감(Q-FLc와 같이) | `REF-card-touch.md` · `REF-card-touch-nametag.md`(NL3·TR2·NL4·ZM1·GT1) · `REF-card-touch-td1.md` |
| LT(터미널 지연 원인 파악) | 원인 확정(12-11 16:3x): **xterm DOM 그리기가 탭 메인 스레드를 채움**(사용자 성능 기록 2개: 안 움직여도 76~110%, keydown 처리 기다림 최대 264ms) + 끌기 땐 축소 지도가 프레임마다 카드 표시 전부를 다시 씀. 전송·서버·herdr·Claude·GPU 아님. 브라우저 PC = herdr·e2e PC = 이 PC | **끝(원인 파악)** → 고치기 = H2 줄 | `REF-term-latency.md` ↔ `history/term-latency.md` · `REF-term-latency-trace.md` ↔ `history/term-latency-trace.md` |
| H2(터미널 WebGL 그리기) | 터미널을 WebGL로(보이는 8개·화면 밖 10초면 뗌·잃으면 DOM·소프트웨어 GL은 DOM) + 칸 수는 DOM 칸 폭 + 설정 "터미널 그리기" + 축소 지도 끌기 비용(G7). 측정: 바쁠 때 탭 CPU 61~63% -> 24%(무거운 부하 98~102% -> 55~61%, 끌기 처리 4배) | **끝: master 태그 `supervisor-261211-webgl` push, test3·집 서버 배포(12-11 밤)**. 남은 것 = 사용자가 며칠 써 봄 · H1은 그 뒤 | `REF-term-webgl.md` ↔ `history/term-webgl.md` · `REF-term-webgl-build.md` ↔ `history/term-webgl-build.md` |
| KC(종료하고 닫기·목록 칩, 12-12) | 탁자 첫 종료 창에 "종료하고 닫기" + 모아 보기 목록 터미널 줄 끝 상태 칩 + 서버 "끝날 때까지 남김"(치운 종료 중 카드를 끝날 때까지 흐린 줄로) | **끝: dev `f19055a` -> master `4e5fac9`(태그 `supervisor-261212-killclose`, 12-12 push), test3 교체(12-12 13:11), 집 서버 배포 끝(12-12 13시대, 공개 해시 확인), 사용자 확인 "잘돼", dev·master·태그 push 끝(12-12)** |  `REF-react-rework-f3.md` "머리 띠·닫기" · `history/process-kill.md` "12-12" |
| 발열 | 계속 고치는 터미널을 다시 그리는 비용 | 조사만, 사용자가 꺼낼 때 | `REF-rest-flicker.md` "발열 조사" |
- **어기면 안 되는 것**:
  - 웹 푸시: 구독 endpoint 호스트 목록(SSRF 막기) 유지 · 구독 행 `session_id` CASCADE · 송신 키는 해시만 · 푸시 로그엔 호스트만 · 서비스 워커에 fetch 핸들러 넣지 않음 · VAPID 키는 git에 안 넣음(`dev.env`는 git에 있음), 한 번 만들면 안 바꿈
  - 간이 이동: `setDeskMode`의 포커스 해제는 (기본·간이) -> (이동·선택)일 때만(QM-A) · `stepDir`는 `watchModeKeys` effect 의존 — 바뀌지 않게(순서 의존)
  - FL(던져 맞추기)·FL-6(위치 영역): 구역 맞춘 카드 칸 규칙 · 칸 식은 Go와 프론트 같이(`testdata/fling.json`) · `spotSnap.ts` `commit` 하나로 · 서버 `UpdateCardPlace`는 통째로 덮어씀 · 던지기 시각 = `evT` 하나 → `REF-fling.md` "지킬 것" · `REF-fling-area.md` "지킬 것"
  - CT(카드 터치): 이름표 누름은 `gripTarget`으로 머리 띠 누름으로 바꿈(이름표에 `data-board-item`을 붙이지 않음 — `Edges.tsx` 등이 그 속성으로 카드를 찾음) · TR1은 `sizeStart`가 `'size'`를 준 뒤에만 `resizeMove`·`resizeEnd` · 끄는 중엔 끄는 손가락(`dragPid`) 움직임만 카드를 옮김 · 크기 조절 중 첫 손가락 움직임을 `dragMove`로 보내지 않음(하나씩만) · TD1의 터치 리스너는 보드가 아니라 창에, touchstart는 막지 않음 · TR2: 크기 조절 고정점 = 잡은 쪽(오른쪽 위 이름표 = 오른쪽 위 고정) · 이름표 닫기 단추는 `data-board-grip` 상자 밖에, X 보일지 `tagClose` = renderItem 닫기 규칙과 같게(이동·선택 모드는 X 숨김) · NL4: 이름표 자리는 over 층 `--board-vl`·`vt`·`vr`로만(크기는 묶인 배율 `s`), 보드 좌표 층에 will-change 추가 금지 → `REF-card-touch.md` · `REF-card-touch-nametag.md`
  - ZM1: 탁자 배율 한도는 `feature/desk/deskZoom.ts` `DESK_ZOOM` 한 곳(판 엔진 `DEFAULT_ZOOM`은 그대로) · 위치 영역 크기는 `spotAreaRect`(저장된 배율) · GT1: 손님에게 여는 API는 `requireVisitor`로 일부러만(기본 거절), 손님은 언제나 보기(10) → `REF-card-touch-nametag.md` "ZM1·GT1"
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
- 지금 코드 = `apps/core`(`cmd/supervisor` · `cmd/worker` · `cmd/updater`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [supervisor worker frontend-react updater] [--os windows]`(대상 생략 = supervisor worker frontend-react) → `REF-build-scripts.md` · 지금 태그 줄 = `SUPERVISOR-KILLCLOSE-261212` · `WORKER-KILLCLOSE-261212`(12-12 13시 `261212-killclose` 빌드, 다음 빌드 때 바꿀 것)
- **지금 떠 있는 것**: test3 8013 = **`nexus-supervisor` 서비스**(`build/supervisor.env`, DB `nexus_build_supervisor`, 빌드 **`build/261212-killclose` = master 태그 `supervisor-261212-killclose`(12-12 push 끝), 12-12 13:11 교체**, goose v11) · `nexus-worker`(이 PC) = `261212-killclose/worker`, 집 서버 `wss://nexus.irony1090.app`에 붙음 · 보관 터미널 3개 = `261210-fling/worker -hold`로 돎(**`build/261210-fling` 지우지 말 것**, 재부팅하면 끝남) · 집 서버 = **`261212-killclose` 묶음(12-12 13시대 사용자 배포, 공개 해시 확인)** · 개발 supervisor 8022(12-11 12:53 GT1 코드로 다시 켬) · 개발 worker(`-env local.env`) · test1 vite 8011. **`build/`** = `261212-killclose`·`261211-webgl`·`261210-fling`(각 linux·-win·home-update, `261211-nametag`는 12-12 지움 — `261210-fling`은 보관 터미널이 써서 남김). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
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

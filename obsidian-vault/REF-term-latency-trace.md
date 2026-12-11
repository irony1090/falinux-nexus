# REF — LT 2차 측정: 사용자 실측·성능 기록·WebGL 실험 (12-11 15:3x~)

> → 이력 `history/term-latency-trace.md` · 본문(시작·증상·결론·고칠 후보) `REF-term-latency.md` · 측정 스크립트 `~/.cache/nexus-claude/ct/smoke/lt-pan.mjs`(git 밖) · 사용자 기록 파일 `obsidian-vault/성능/`(git에 넣지 않음)

## 탁자 이동 비용 — 코드 읽기 (12-11 15:4x, L7 뒤)
- 같은 배율 끌기: `Board.tsx` `setCam` → `applyCam`이 세 층 transform을 DOM에 바로 씀(카드 React 다시 그림 없음). PC는 세 층 늘 `will-change: transform`(`layered`) → 원래는 합성만 해야 함
- 프레임마다 도는 것: `Table.tsx` `onCamChange` → `camStore.set` → `ZoomSeg`·`MiniMap`(움직일 때 보이고 카드 그림)·`SpotPanel` 다시 그림, `ZoneLayer`는 선택자 · over 층 CSS 변수(`--board-s`·`viewVars`) 다시 씀 → 이름표 스타일 재계산 · 배경 점 transform 3개. URL 쓰기는 `CAM_WRITE_MS` 늦춤
- 읽기만으로 큰 비용은 안 보임 → 후보: MiniMap 다시 그림 / over 층 변수 재계산 / 배경 다시 칠함 / 회사 PC 해상도에서 합성·래스터 스레드(작업 관리자 CPU는 탭의 모든 스레드 합) — 성능 기록으로 갈라야 함

## L8 headless 끌기 측정 (12-11 16:xx, `~/.cache/nexus-claude/ct/smoke/lt-pan.mjs`)
- 짜임: 격리 서버, 1920x1080, 배율 1, 터미널 4개, 빈 곳 끌기 4초(60Hz) · 바쁨 = 터미널마다 초당 20번 30줄 다시 그림(TUI 흉내) · CPU = /proc 프로세스별(작업 관리자 "탭" 줄 = renderer) · headless라 GPU는 소프트웨어(gpu-process 값은 실제와 다름)
- production 빌드(임시 폴더 `vite build` + `vite preview` 5063, 성능 기록 끔): renderer **쉼 2% · 쉼+끌기 17% · 바쁨 81% · 바쁨+끌기 85%** / dev: 3% · 35% · 71% · 95% (dev React가 끌기 비용을 2배로 부풀림)
- 끌기 중 메인 스레드(dev 성능 기록): 대부분 React 다시 그리기(`camStore.set` → `MiniMap`·`ZoomSeg`·`SpotAreas`·`SpotPanel`가 프레임마다, MUI `sx` 포함). 카드·터미널은 다시 그리지 않음(`applyCam` 직접 씀 확인)
- 바쁨 값은 첫 회(`__term.input`으로 명령) 33~42%, 둘째 회(터미널 눌러 키보드 입력) 71~81%로 달랐음 — 원인 미확인(첫 회에 일부 터미널 명령이 안 들어갔을 가능성)
- 사용자 실측(L7 쉼+끌기 50~85%)이 headless prod(17%)보다 훨씬 큼 → 회사 PC 쪽 차이(GPU 가속 여부·화면 크기·탁자의 다른 카드)를 봐야 함
- 새 후보 H4(끄는 동안 도구 다시 그림 줄이기): 카메라 구독 컴포넌트가 프레임마다 그리지 않게(rAF 묶음·움직이는 동안 숨은 것은 안 그림 등). 결정 전

## 사용자 보충 (12-11 15:4x, L8 뒤)
- 회사 PC 실측 때도 Claude 세션들이 돌았고 회사 PC에서 Nexus를 같이 썼음 → 값이 튈 수 있음
- **바쁠 때는 화면을 안 움직이고 터미널만 봐도 에코·TUI 스크롤이 ~1초** 늦음. 그런데 그때 탭 CPU는 21~30%(포화 아님) → 1초는 브라우저 그리기로 설명이 안 됨. 의심 = 터미널 안 프로그램(Claude Code는 입력 처리와 화면 그리기를 한 Node 프로세스에서 함 · herdr 중계) 또는 worker 기계 부하. 갈라 볼 시험 = 느릴 때 Nexus의 맨 셸 카드 / herdr 맨 셸 칸 / Claude 입력칸 에코 비교
- **OS 맨 터미널로 같은 herdr를 보면 느리지 않음**(사용자) → herdr·Claude Code는 원인 아님 → Nexus 경로(herdr 클라이언트 출력 → 보관 worker → 주 worker → 집 서버 supervisor → 소켓 → 브라우저) 어딘가. 가설: 한 소켓에 모든 터미널 출력이 실려 에코가 다른 터미널 출력 뒤에서 기다림(줄 머리 막힘) — 출력량 측정 필요
- 짜임 확인: Nexus 터미널 카드 = 보관 worker(`build/261210-fling/worker -hold`) → bash → herdr 클라이언트. 조용할 때 herdr 클라이언트 출력 0~7KB/s
- **느릴 때는 Nexus 카메라 이동·배율 조정도 아주 느림**(사용자 15:5x) → 카메라는 네트워크를 안 거침 → 브라우저 쪽 막힘이 있음. 그런데 탭 CPU 21~30% → 메인 스레드 JS보다 **GPU 프로세스(화면 합성) 포화** 또는 **같은 PC의 다른 부하(e2e 크롬)** 의심. 확인 = `chrome://gpu` Compositing 줄 · 느릴 때 작업 관리자 "GPU 프로세스" 줄 · 브라우저 PC와 e2e·herdr PC가 같은지
- 사용자 답(15:5x): **브라우저 PC = herdr·e2e PC = 이 Linux PC**(같은 기계) · `chrome://gpu` Compositing·Rasterization 모두 Hardware accelerated · 작업 관리자의 GPU 프로세스는 "브라우저" 묶음 안에 있음
- 사용자 크롬: Nexus 탭 추정 renderer pid 12129(누적 CPU의 75%가 메인 스레드) · GPU 프로세스 8955 · 브라우저 8809. 조용할 때도 탭 25~39%, 메인 스레드 20~24%(headless 쉼 2%와 큰 차이 — 조용할 때도 세션 화면 갱신을 그림)
- **L9 실제 탭 기록(15:52~, 기록기 1초 단위)**: 사용자가 느리다고 할 때 **탭 메인 스레드 70~103%(포화)**, GPU 10~22%, 터미널 출력은 터미널당 1~35KB/s · 주 worker 송신 3~28KB/s(작음) → **전송·GPU 아님, 탭 메인 스레드가 원인**. e2e 시작(15:52:59) 전에도 이미 70~98%(사용자가 조작 중) → e2e 부하 자체보다 탭 안의 일이 무거움. headless(카드 4개, 끌기 17%)와 너무 달라서 사용자 탁자에 있는 무언가(카드 수·도구·오래 켠 탭 상태)가 의심 → 사용자 탭 성능 기록 필요
- 15:44 기록기 시작: `scratchpad/lt-sample.py`(1초마다 탭 메인 스레드·GPU 프로세스 + 터미널별 herdr 출력량·worker·claude·크롬 CPU, 30분 뒤 스스로 끝) → 로그 `scratchpad/lt-sample.log`(세션 임시 폴더, 지워질 수 있음)

## L10 사용자 성능 기록 분석 (12-11 16:1x, `obsidian-vault/성능/Trace-20261211T155507.json.gz` — git에 넣지 않음)
- 25초: 0~6초 탁자 끌기 · 7~11초 휠(TUI 스크롤) · 13~22초 타자. e2e가 같이 돎. DOM 노드 3.5만~5.9만(headless 카드 4개 = 480)
- **끌기 때 메인 86~102%, 그중 스타일 재계산이 초당 400~500ms**(60~80회, 회당 원소 ~730개, 4ms) → 끌기를 느리게 하는 주범
- 휠·타자 때 메인 20~79%, 칠하기가 초당 100~280ms(터미널 DOM 줄 다시 만들기 `renderRows`·`createRow`·`replaceChildren`) — 포화는 아님(이 기록에선)
- 확장 프로그램 content-script(`processLinks`)가 DOM 바뀜마다 링크를 훑음 ~1% (작음)
- headless에서 끌기 중 style·class 바뀌는 요소 감시(MutationObserver, 2초): **축소 지도 1416회**(카드마다 프레임마다) · over 층 236(NL4 변수 4개 x 프레임) · 배경 점 177 · world/under 59
- 원인: `CameraTools.tsx` `MiniMap`의 범위 `bounds([...cards, view, ...])`에 **지금 보이는 영역이 들어가서** 끌 때마다 배율 k·원점이 바뀜 → 모든 카드 표시의 style이 프레임마다 바뀌고, 카드마다 MUI `sx`(emotion)도 다시 계산 → 카드가 많은 사용자 탁자에서 스타일 재계산이 커짐
- 고칠 후보 H4a(축소 지도): 카드 표시를 한 묶음으로 두고 범위가 바뀌면 묶음 transform 하나만 바꿈 · 카드별 `sx`를 style로 · 보이는 영역 사각형만 프레임마다. H4b(이름표 변수, NL4 "over 층 변수만" 약속과 맞물림 — 측정 뒤 결정)

## L11 두 번째 사용자 기록 — 탁자 안 움직이고 타자·휠 (12-11 16:3x, `성능/Trace-20261211T162949.json.gz`, e2e + vitest 2줄 부하, 사용자 "두 프로젝트 동시보다 덜하지만 꽤 비슷")
- **메인 스레드 76~110%(포화), 끌기 없이도.** 9~25초 타자 구간 이름별: 칠하기 25% · 배치(Layout) 13% · 스타일 10% · 배치 정리(Layerize) 7% · JS(rAF 안 xterm 다시 그림) ~21%
- 칠하기: `xterm-screen` 하나(1307x869, 타자 치던 터미널)가 89회 1.9초 = **회당 21ms** · 문서 전체 140회 2.1초
- JS: xterm `_innerRefresh`→`renderRows`·`createRow`·`replaceChildren`(DOM 줄 다시 만들기) 16.5% · **`updateCompositionElements`→`getBoundingClientRect` 7.6%**(한글 입력 조합 위치를 잴 때 강제 배치 — DOM이 커서 비쌈) · 확장 프로그램 `processLinks` 1.7%
- 키 지연(EventTiming, 128건): keydown이 **처리되기까지 기다림 중앙 38ms · p90 121ms · 최대 264ms**, 다음 그림까지 중앙 55 · p90 167 · 최대 319ms. 에코는 여기에 왕복 + 다시 그림 기다림이 더해짐 → 출력이 더 많아지면(두 프로젝트) ~1초
- **결론: 원인 = xterm DOM 그리기(줄 DOM 다시 만들기·배치·칠하기)가 탭 메인 스레드를 채움.** 전송·서버·herdr·Claude Code·GPU는 아님. 끌기 때는 축소 지도(L10)가 더해짐
- 고칠 후보 순위(제안): H2 WebGL 그리기(터미널 DOM·배치·칠하기 자체가 없어짐, 효과 가장 큼 — 확대 흐림·컨텍스트 수 제한·컨텍스트 잃음·옛 확대 깜빡임 이력 때문에 설계 필요) > H1 포커스 없는 터미널 다시 그림 묶기 > H4a 축소 지도(끌기)

## L12 WebGL 비교 실험 (12-11 16:4x)
- 짜임: 분리 worktree(`scratchpad/wt-webgl`, detached HEAD 8b3bb15)에서 `term.store.ts` `attach`의 `term.open` 뒤에 `@xterm/addon-webgl@0.19.0`(xterm 6.0.0 짝, npm pack으로 임시 폴더에 받음)만 붙여 빌드(`dist-webgl`) ↔ 같은 HEAD 빌드(`dist-lt`). headless 크롬은 기본이 소프트웨어 GL이라 `--enable-gpu --ignore-gpu-blocklist --use-angle=vulkan --enable-features=Vulkan`(Intel Arc 실제 GPU)로 양쪽 같게. 부하 = 터미널 4개 x 초당 20번 30줄, **줄마다 색·굵게·밑줄·반전 6조각**(색 없는 부하는 DOM 비용을 과소평가 — 같은 조건 색 넣으니 2배)
- 결과(탭 renderer CPU, 2회): **DOM 바쁨 67~69% · 바쁨+끌기 72~73% · 바쁨+타자 67~69% / WebGL 22~26% · 32% · 24~25%** → 터미널 그리기 비용 약 1/3. 쉼·쉼+끌기는 같음(15~17%, 축소 지도 몫이라 WebGL과 무관)
- 걸리는 점: WebGL 첫 회에 25ms 넘는 프레임 22/263·keydown 다음 그림 p90 112ms(둘째 회는 6/292·0) — 흔들림 원인 미확인. 확대 125%·50% 화면 비교에서 글자 품질 차이는 눈으로 안 보임(headless 1x 화면)
- 화면 밖 터미널: 카메라를 밀어 카드가 다 나가자 바쁜 터미널 4개여도 renderer 3% → 화면 밖은 이미 안 그림(H3 확인됨)
- 설계 때 볼 것: WebGL 컨텍스트 수 제한(크롬 탭당 약 16 — 터미널 카드 수와 끌 때 사본), 컨텍스트 잃음 → DOM으로 돌아가기, 확대 흐림(캔버스는 devicePixelRatio 기준, CSS 배율로 늘림), 옛 확대 깜빡임 이력(`REF-term-zoom-flicker.md`·`REF-pinch-flicker.md`), 폰(터치 기기는 층 레이어 안 올림), 한글 조합(`xtermIme.ts`), 선택·복사

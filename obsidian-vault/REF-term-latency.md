# REF — LT(터미널 지연 원인 파악) (12-11~)

> → 이력 `history/term-latency.md` · 진행 `CURRENT.md` · 관련 `REF-rest-flicker.md` "발열 조사"(xterm 다시 그리기 비용, H1~H3 처음 나온 곳) · 측정 스크립트 `~/.cache/nexus-claude/ct/smoke/lt-echo.mjs`(git 밖) · **2차 측정(사용자 실측·성능 기록·WebGL 실험 L7~L12) = `REF-term-latency-trace.md`**

## 시작
- 사용자(12-11 오전): "소켓을 통하면 지연이 좀 있어 보이는데 더 빠른 프로토콜(WebRTC?)이 있나" -> 답(WebTransport = 통로만 바꿈, Safari·Caddy 확인 필요 / WebRTC는 supervisor 인가·라우팅과 충돌해 비추천) -> 사용자 "배포까지 하고 나서 원인 파악" -> 12-11 14:4x `261211-nametag` 배포 뒤 시작
- 원칙: **코드 수정 없이 구간별 측정부터**, 고칠 곳은 측정·보고 뒤 조율

## 사용자가 느끼는 증상 (Q-LT1 답 + 15:0x 설명)
- 주로 **회사 PC 브라우저**. herdr 4개를 켜 두고 그 안에서 Claude Code를 돌림. nexus·community 두 세션이 **하위 에이전트까지 쓰며 일할 때(특히 e2e)** TUI의 타자 에코·스크롤이 **둘 다** 느려짐. 아무 작업도 안 할 때는 못 느낌
- 폰은 스크롤만 씀(타자는 빨리 못 쳐서 모름)
- **스크롤 = Claude Code·herdr 안의 스크롤**(전체 화면 TUI가 마우스 휠 입력을 받아 화면을 다시 그림) -> **스크롤도 서버 왕복**. 내가 처음에 "스크롤은 서버를 안 거침"이라 한 것은 틀림(사용자 정정)

## 측정 (12-11, 이 PC)
| 번호 | 무엇 | 결과 |
|---|---|---|
| L1 경로 | 이 PC -> 집 서버(`nexus.irony1090.app`) | ping 평균 3.7ms · HTTPS 새 연결+첫 응답 27~38ms(TLS 포함) |
| L2 코드 경로(읽기) | 입력·출력이 지나가는 곳 | 아래 "코드 경로". **일부러 모아 보내는 대기·타이머 없음** |
| L3 에코(격리 서버 = 전부 이 PC, 개발 모드) | 글자 입력 -> 화면 그림 | 중앙 2.6~3.8ms · p90 4.3~5.5ms |
| L4 바쁜 터미널 대조 | 다른 터미널 3개가 화면을 초당 20번 고칠 때 에코 | 중앙 5.1~8.2ms · p90 14.4~14.5ms(약 3배) |
| L5 TUI 스크롤 흉내(`less --mouse`) | 휠 한 칸 입력 송신 -> 그 터미널 첫 출력 수신(CDP 프레임 시각) | 중앙 3.2ms(바쁜 터미널 3개여도 2.3ms) · 한 칸에 받는 양 약 0.8~1KB. "화면이 바뀐 시각"은 1회만 잡힘(53ms — 재는 방법 미완, 믿지 말 것) |
| L6 실제 사용 중 CPU(15:05) | `top` | 18코어 · 부하 1.5~4.6(포화 아님) · **크롬 렌더러 하나(사용자 브라우저의 Nexus 탭으로 추정, 미확인) CPU 30~70%**, 켜진 5시간 누적 72분. herdr·claude·worker는 각각 몇 % |
| L7 회사 PC Chrome 작업 관리자(사용자 실측, 15:3x, 터미널 4개) | Nexus 탭 CPU · 메모리 | 세션 쉴 때 타자만 4.5~14%(250~370MB) · **세션 쉴 때 탁자 이동(끌기)만 50~85%**(300~370MB) → 터미널 쓰기와 별개로 보드 이동 그리기 비용이 큼(새 후보, 원인 미조사). **세션 일할 때 가만히 21~30%(약 600MB) · 일할 때 탁자 이동 50~110%**(600~690MB, 코어 하나 포화) → 출력 그리기 몫 약 +15%p, 이동 몫이 더 큼. 메모리가 일할 때 2배 — 원인 미조사 |

- headless는 소프트웨어 그리기·개발 모드라 절대값은 참고. 스크롤 프레임 끊김은 headless에서 재현 안 됨(16.7ms)

## 결론 (12-11 16:3x 확정 — 근거 `REF-term-latency-trace.md` L9~L12)
- 원인 = **xterm DOM 그리기(바뀐 줄 DOM 다시 만들기·배치·칠하기)가 탭 메인 스레드를 채움**(사용자 기록: 탁자 안 움직여도 76~110%, keydown 처리 기다림 최대 264ms) → 출력이 많을수록(두 프로젝트 동시) 에코·TUI 스크롤이 ~1초. 끌기 때는 축소 지도가 프레임마다 카드 표시 전부를 다시 써서 더해짐(L10)
- 원인 아님(확인): 전송·서버(출력 터미널당 1~35KB/s, 에코 경로 3ms) · herdr·Claude Code(OS 터미널로 보면 빠름) · GPU(가속 정상, GPU 프로세스 10~22%) · 같은 PC 부하 자체(18코어)
- 브라우저 PC = herdr·e2e PC = 이 Linux PC. 사용자 Nexus 탭 = 크롬 renderer pid 12129(12-11 기준)
- 옛 추정(15:0x)에서 바뀐 것: "pid 12129 = Nexus 탭"은 같은 기계라 맞음 · "e2e 때 더 심함" = 테스트 로그 칸보다 탭 그리기 포화가 핵심

## 코드 경로 (L2)
- 입력: xterm `onData` -> `term.store.ts` `sendInput` -> 소켓 `PROCESS:INPUT`(JSON 글자 프레임, 데이터 base64) -> supervisor `input.go` `input`(권한: 주인이면 메모리, **주인 아니면 키마다 DB 조회** `perm.go` `processPerm` — 원인일 가능성 낮음, 기록만) -> `manager.go` `newWorkerInteractive` onWrite = `worker.Emit(MsgData)` -> worker -> 보관 프로세스(유닉스 소켓, `hold/client.go`) -> PTY
- 출력: 보관 서버 `hold/server.go`(PTY 읽기 -> `screen.Write` + 전송, 뮤텍스 안 = 순서 의존) -> worker `hold.go` `forward` -> supervisor `process.go` `output` -> `AgentInteractive.PushOutput`(SyncData cond 신호 = 대기 없음) -> relay(`bind.NewRelay`) -> 화면 ring + 구독 허브 -> 브라우저(이진 프레임 = base64 JSON) -> `term.store.ts` `onData` -> `writeLive` -> xterm `write`
- xterm = 6.0.0 **DOM 렌더러**(webgl·canvas 애드온 없음, 배율에서도 글자 선명해서 고른 것 — `REF-react-rework-board.md` R1)

## 고칠 후보 (결정 전 — 12-11 16:4x 순서 제안: H2 > H1 > H4a)
| 번호(이름) | 내용 | 난이도 · 모델 |
|---|---|---|
| H1(포커스 없는 터미널 그리기 묶기) | 지금 치는 터미널은 즉시. 나머지는 받은 출력을 모아 초당 몇 번만 `write`(순서 유지). `term.store.ts` `writeLive` 근처 — offset·resync 순서 의존 있음 | 상 · Opus 직접, 시험 Sonnet xhigh herdr 칸 |
| H2(WebGL 그리기) **추천** | 실험(L12): 터미널 그리기 탭 CPU 약 1/3. GPU로 그려 메인 스레드 부담 크게 줄임. 확대 흐림(최대 125%라 덜함)·브라우저 WebGL 개수 제한(약 16) | 최상 · Fable |
| H3(화면 밖 터미널 멈춤) | **확인됨: 이미 멈춤**(L12, 카드가 화면 밖이면 바쁜 터미널 4개여도 3%) — 할 일 없음 | — |
| H4a(축소 지도) | 끌 때 카드 표시를 한 묶음 transform으로(L10) | 중 · Opus 직접 |
- 버린 방향: 프로토콜 교체(WebTransport·WebRTC) = 경로가 원인이 아니어서 지금은 의미 없음

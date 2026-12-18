# REF — worker 화면 송출: VNC로 붙일 때 고칠 곳 (구현 그림)

> 2026-12-16 신설. **계획 단계 아님 — 사용자 "바로 진행하진 않을테니 색인해 줘, 나중에 할 수도 있어".** 코드 없음.
> 배경(방식 비교·구조·결정 SC1(VNC 서버 준비)·SC2(못 쓰는 장비)·12-16 배경 지식) → `REF-worker-screen.md` / 이력 → `history/worker-screen-plan.md` / 나중에 할 것 → `BACKLOG.md` "worker 화면 송출 + 조작"

## 전제 (2026-12-16 사용자 가정)
- 방식 = **VNC**(안 나(VNC 터널 + noVNC)), supervisor 경유
- **장비는 전원을 켤 때마다 화면에 한 번 로그인해 둔다**(잠금 화면이어도 됨 = 세션 있음). 로그인 전 접속(RDP)은 다루지 않음
- 이 가정에 따라 **VNC 서버는 데스크톱 세션이 스스로 띄워 상주**(아래 "장비 준비"), **worker는 `localhost:<포트>`에 붙어 중계만** 한다. 10-15 "생명주기(worker가 VNC 서버를 자식 프로세스로)"안은 worker 실행 방식(서비스·로그인 전 시작)에 묶여서 이 전제에선 쓰지 않음 → `REF-worker-screen.md` "생명주기"

## 지금 코드에서 확인한 것 (12-16)
- worker -> supervisor = **WebSocket 하나**(`cmd/worker/router/workerRouter.go` `dialer.Dial`), 터미널 출력·파일 전송(`router/transfer*.go`)이 모두 그 하나로 다님. supervisor 업그레이드 = `cmd/supervisor/router/supervisorRouter.go`
- 이 PC `nexus-worker` = **사용자 서비스**(`systemctl --user`, `Linger=yes`), 사용자 관리자 환경에 `DISPLAY=:0`·`WAYLAND_DISPLAY` 있음. 화면 = **Wayland**(x11vnc로는 데스크톱 전체 캡처 안 됨 -> GNOME 원격 데스크톱·wayvnc)
- `Linger=yes`라 worker는 로그인 전에 뜰 수 있음 -> worker가 VNC 서버를 직접 띄우면 화면 정보 없이 뜰 수 있음(위 전제에서 "상주 + 중계만"을 고른 이유)

## 연결 모양
```
browser(noVNC) --WS(new)--> supervisor --WS(new, worker dials)--> worker --TCP--> localhost:5900 (VNC server)
```
- 화면을 열 때마다 **새 WebSocket 두 개**(브라우저-supervisor, supervisor-worker). 기존 worker 소켓에 싣지 않음(터미널 출력이 밀림, `REF-realtime.md` Hub 큐 상한 없음)
- supervisor = 열 때 인가 1회 + 바이트 복사(해석 안 함. 예외 후보 = SC4(보기 전용을 어디서 막나))

## 장비 준비 (장비마다 한 번, X11 장비 예)
| 방법 | 내용 | 지속성 |
|---|---|---|
| ① 터미널에서 바로 | `x11vnc -display :0 -auth guess -localhost -rfbport 5900 -shared -forever` | 그 터미널 process 동안만, 시험용 |
| ② 사용자 서비스(추천) | `~/.config/systemd/user/x11vnc.service`(`After=`·`WantedBy=graphical-session.target`, ExecStart 위와 같음, `Restart=on-failure`) + `systemctl --user enable --now x11vnc` | 로그인할 때마다 |
| ③ OS 원격 데스크톱 | GNOME 설정 "원격 데스크톱"·`grdctl` | Wayland 장비 |
- Nexus에 알려 줄 것 = **포트 하나**(worker env, 기본 5900). `-localhost` = 장비 자신에서만 받음, VNC 비밀번호 없음(사람 인가는 supervisor)
- Windows = VNC 서버(TightVNC 등)를 자기 서비스 모드로 설치 — 서비스 worker(세션 0)와 무관하게 사용자 화면을 캡처함
- 나중 후보: ②의 unit 파일 작성을 Nexus 스크립트 노드로 대신(단 X11/Wayland 차이로 한 스크립트로 다 못 덮음)

## 고칠 곳 (번호-이름 대응표, 12-16 사용자에게 보인 표)
| 번호(이름) | 고칠 곳 | 내용 | 난이도 | 추천 모델 | 직접/에이전트 |
|---|---|---|---|---|---|
| W1(화면 가능 보고) | worker 등록 메시지·`internal/protocol` | 접속·재접속 때 `localhost:<VNC 포트>` TCP 접속 시험 -> "가능 / 불가 + 이유" 보고. SC2(못 쓰는 장비) 구현 자리 | 하 | Sonnet xhigh (herdr 칸) | 에이전트 |
| W2(터널 열기) | worker 라우터 | supervisor의 "터널 열기(id)" 받으면 VNC 포트에 TCP + supervisor 새 주소로 WS 하나 더 -> 양쪽 바이트 복사, 한쪽 닫히면 둘 다 닫음 | 최상(새 연결 모양·닫는 순서·동시성) | Fable(모델 전환) | 직접(S2와 약속을 한 사람이 쥠) |
| S1(가능 여부 저장·노출) | supervisor 레지스트리·장비 API | W1 결과를 인스턴스(`메인키#서브키`)마다 메모리에, 장비 응답에 실음 | 하 | Sonnet xhigh (herdr 칸) | 에이전트 |
| S2(터널 짝짓기) | supervisor 라우터 | ① 브라우저용 `/api/.../screen` WS(세션·권한 1회) ② worker에 "터널 열기(id)" ③ worker용 `/worker/tunnel` WS(API 키, id로 짝, 몇 초 안에 안 오면 실패) ④ 해석 없이 복사 | 최상(두 연결 짝짓기·제한 시간·정리 순서) | Fable(모델 전환) | 직접(W2와 묶음) |
| F1(화면 카드) | `apps/frontend-react` | 장비 [화면] 버튼(불가면 꺼짐 + 이유) + noVNC(`@novnc/novnc`) 카드 | 상 | Opus(직접) | 직접(탁자 카드 규칙 맥락) |
| T1(시험) | 새 시험 스크립트 | 이 PC `Xvfb` + x11vnc(설치 필요) -> headless로 화면 그려짐·클릭 들어감 확인 | 중 | Sonnet xhigh (herdr 칸) | 에이전트 |
- 규모 어림: Go 새 파일 2~3개 + 프론트 카드 하나
- **빠른 진행안**: W2·S2 약속(메시지 이름·id·주소·닫는 순서)을 먼저 문서로 정하면 ① W1·S1 ② F1 ③ T1을 에이전트 셋이 동시에(나누는 기준 = `apps/core` / `apps/frontend-react` / 시험 폴더), 대략 절반 단축. 비용 = 토큰 증가 + 합칠 때 등록 메시지 칸 이름·장비 API 모양 대조. W2·S2는 나누지 않음
- 착수 때 W2(터널 열기)·S2(터널 짝짓기) 앞에서 Fable 전환을 요청한다(전역 CLAUDE.md "최상")

## 먼저 정할 것 (열린 결정)
| 번호(이름) | 질문 | 메모 |
|---|---|---|
| SC3(누가 화면을 보나) | 장비 주인만? 지정 폴더 공유받은 사람도? | 지금 실행 권한 = 장비 주인 + 지정 폴더 공유받은 사람. 화면은 장비 전체라 폴더 단위 공유와 안 맞음 |
| SC4(보기 전용을 어디서 막나) | noVNC `viewOnly`(브라우저 설정, 우회 가능) vs supervisor가 브라우저->장비 방향 RFB 메시지 중 마우스·키만 버림 | 후자는 RFB 클라이언트 메시지 형식이 단순해 가능하나 "해석 안 함" 원칙의 예외 |
| SC5(카드 위치) | 화면 카드를 탁자 어느 종류 카드로 둘지 | 10-25 제안 = 장비 타일 ⋮ "화면 보기" -> 새 종류 `screen`(옛 Vue 기준) |
- 10-25부터 열린 것(대상 장비 형태·첫 시험 대상)도 그대로 → `REF-worker-screen.md` "VNC 서버 준비 방식 재논의"

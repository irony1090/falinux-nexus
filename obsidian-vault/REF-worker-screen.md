# REF — worker 화면 송출 (아이디어)

> 2026-10-15 신설. **아이디어 단계(사용자 "갑자기 떠오른 생각") — 계획·코드 없음, 파트 후보.** 이력 → `history/worker-screen.md` / 현재 진행 → `CURRENT.md`
> **12-16: VNC로 붙일 때 고칠 곳 표(W1(화면 가능 보고)·W2(터널 열기)·S1(가능 여부 저장·노출)·S2(터널 짝짓기)·F1(화면 카드)·T1(시험))·열린 결정 SC3(누가 화면을 보나)·SC4(보기 전용을 어디서 막나)·SC5(카드 위치) → `REF-worker-screen-plan.md`.** 이 파일 끝 "배경 지식(12-16)" = 그 전제가 나온 질의응답

## 요구 (2026-10-15 사용자)
- worker 장비의 **데스크톱 화면(GUI)** 을 브라우저에서 보기 + **조작(마우스·키보드)까지**
- 대상 장비 형태(모니터 있는 데스크톱 / 모니터 없는 서버·임베디드)는 미정

## 방식 비교
| 방식 | 동작 | 판단 |
|---|---|---|
| 가 스크린샷 주기 전송 | worker가 1~5fps JPEG 캡처 -> 지금 경로(worker -> supervisor -> 브라우저) | 보기 전용이라 조작 요구에 안 맞음 |
| **나 VNC 터널 + noVNC(추천)** | worker 장비 VNC 서버(x11vnc 등)로 가는 TCP를 worker 연결로 터널링 -> 브라우저 noVNC | 조작 포함, 변경 영역만 전송. 필요: VNC 서버 설치·설정 + TCP 중계(터널) 기능 신설 |
| (나 보충) | 브라우저는 TCP 직접 연결 불가 -> noVNC가 RFB를 JS로 처리하고 WebSocket으로 받음. 보통 중간에 `websockify`(WebSocket <-> TCP) — Nexus는 browser -> supervisor -> worker -> `localhost:5900`으로 바이트를 해석 없이 넘기는 터널이 그 역할 | |
| 다 영상 인코딩(H.264) / WebRTC | ffmpeg 인코딩 스트림 또는 브라우저-worker 직접 연결 | 가장 부드럽지만 가장 복잡, WebRTC는 NAT 넘을 때 TURN 필요할 수 있음 |

## 스트리밍(다)으로 조작까지 할 때 (2026-10-15 사용자 "스트리밍 방식으론 안되나?")
- 스트리밍은 **화면 방향만** — 조작은 **입력 채널을 따로**: 브라우저 마우스·키 이벤트 -> 기존 소켓 또는 WebRTC DataChannel -> worker가 OS에 주입(Linux XTest/uinput, Windows `SendInput`). VNC는 둘이 한 프로토콜에 묶여 있음

| 비교 | 나 VNC 터널 + noVNC | 다 스트리밍(H.264) + 입력 채널 |
|---|---|---|
| 화면 전송 | 바뀐 영역만 | 영상 압축 스트림(30~60fps) |
| 맞는 화면 | 정적 데스크톱(설정·터미널·문서) | 움직임 많은 화면(영상·3D·애니메이션) |
| 지연 | 보통 | WebRTC 낮음(대략 0.1초 이하) / WebSocket + WebCodecs·MSE는 더 김 |
| worker 부담 | 낮음 | 인코딩 CPU(GPU 있으면 낮음) — 저사양 임베디드엔 부담 |
| 구현 | VNC 서버 + TCP 터널 | 캡처 + 인코더(ffmpeg/GPU) + 전송(WebRTC = Go Pion, NAT 넘으면 TURN) + 입력 주입 |

- 판단: 일반 데스크톱 관리 = 나(간단·충분) / 움직임·반응 속도가 중요 = 다(WebRTC). 어느 쪽이든 Hub와 다른 경로

## 어느 방식이든 걸리는 것
- **캡처 권한**: worker를 서비스로 띄우면 사용자 데스크톱 세션에 접근 못 함. Linux Wayland = 사용자 동의(PipeWire portal), X11 = 비교적 쉬움, 모니터 없는 서버 = 송출할 화면 없음. Windows 서비스(세션 0)도 사용자 화면 캡처 불가
- **터미널 출력과 같은 길**: Hub 출력 큐 상한 없음(`REF-realtime.md` "발견") -> 큰 데이터를 같은 소켓으로 보내면 터미널 출력이 밀림 -> 별도 소켓 또는 프레임 버리기 규칙
- **권한**: 공유 단계와 맞춤 — 보기(10) = 보기만, 조작(20) 이상 = 입력 허용
- Windows worker(`REF-windows-worker.md`)와 겹침: Windows VNC 서버(TightVNC 등) 또는 DXGI 캡처

## 정리된 구조 (2026-10-15 대화)
```
browser(noVNC) --WS(tunnel)--> supervisor --WS(tunnel)--> worker --TCP--> localhost:<port> (VNC server)
                               auth once, then copy bytes   copy bytes
```
| 구성 | 하는 일 | 바이트 해석 |
|---|---|---|
| 브라우저(noVNC) | RFB 처리 — 화면 그리기, 마우스·키를 RFB 메시지로 | 예(유일) |
| supervisor | ① 터널 열 때 **인가 1회**(장비 공유 단계 — process 출력의 "인가 = DB 1회 / 전달 = 메모리"와 같은 원칙) ② 해당 worker로 전달 | 아니요 |
| worker | 받은 바이트를 `localhost:<port>`로, 읽은 바이트를 supervisor로 | 아니요 |
| VNC 서버(x11vnc 등) | **worker와 별개 프로그램** — 캡처·입력 주입 | 예 |
- **터널마다 별도 WebSocket**(브라우저-supervisor, supervisor-worker 모두) — 기존 소켓에 얹으면 터미널 출력이 밀림

## 생명주기 (worker가 VNC 서버를 자식 프로세스로)
> 12-16 전제(장비는 켤 때 한 번 로그인)에서는 이 안 대신 **VNC 서버 상주 + worker 중계만**을 씀(worker가 로그인 전에 뜨면 화면 정보가 없음) → `REF-worker-screen-plan.md` "전제"
| 시점 | worker | x11vnc 예 |
|---|---|---|
| 첫 열기 요청 | 서버 없으면 실행, 빈 포트 + 루프백만 | `-localhost -rfbport <port> -display :0 -shared -nopw` |
| 다른 브라우저도 열기 | 같은 서버에 터널만 추가 | `-shared` |
| 마지막 브라우저 닫음 | 유예 뒤 종료(새로고침 대비, 탭 보관 60초와 같은 생각) | 종료 신호 |
| worker 죽음 | 고아 안 남게 같이 정리 | 프로세스 그룹 종료 또는 `-once` |
- VNC 비밀번호 없음(`-nopw`): 루프백 전용 + 사람 인가는 supervisor 터널 열 때
- 후보: 새 실행 종류(예: `SCREEN`)로 process 모델(상태 전이·끊김/재접속·kill 정책)을 재사용 — 출력이 터미널 대신 터널
- 바로 안 되는 경우: x11vnc = X11만(Wayland = `wayvnc`·GNOME 원격 데스크톱, 동의 창) / worker가 그 데스크톱 세션 사용자로 실행돼야 함(`DISPLAY`·`XAUTHORITY`, 서비스로 띄우면 없음) / Windows VNC 서버는 보통 서비스 상주 — 요청마다 띄우기 확인 필요

## 결정 (2026-10-15 사용자)
| 번호(이름) | 결정 |
|---|---|
| SC1(VNC 서버 준비) | **장비에 설치 전제**(가). 동봉(나)·worker 내장(다)은 장비가 많아져 설치가 번거로우면 재검토 |
| SC2(못 쓰는 장비) | worker가 **화면 기능 가능 여부를 보고** → 불가면 화면 공유 버튼 **비활성화**(+ 이유 표시) |

SC2(못 쓰는 장비) 세부(제안, 시작할 때 확정):
- 판정 = 설치 여부만이 아니라 **실제로 쓸 수 있는지**: ① VNC 서버 실행 파일 있음 ② 화면 세션 접근 가능(X11 `DISPLAY` + 권한, Wayland면 지원 서버 있음) → 이유를 나눠 보고(`설치 안 됨` / `화면 세션 없음`)
- 시점 = 등록 때 + 재접속 때(설치·로그인 상태가 바뀔 수 있음). 주기 재검사는 필요해지면
- 단위 = **worker 인스턴스**(`메인키#서브키`) — 같은 메인키의 인스턴스끼리 다를 수 있어 버튼 상태는 고른 인스턴스 기준(장비 고르기 흐름 재사용). 보고 자리는 Windows worker WW5(OS 표시)의 등록 메시지 확장과 같음

## 시작할 때 정할 것
- 대상 장비 형태 / VNC 서버를 worker가 띄울지(설치 전제) 사용자가 미리 띄워 둘지 / 터널을 기존 worker 소켓에 얹을지 별도 연결로 할지 / 화면 타일을 노드 트리 어디에 둘지(장비 단위)

## VNC 서버 준비 방식 재논의 (2026-10-25, 결론 보류)
- 사용자: 장비마다 환경이 다르니 웹에서 worker에 맞는 VNC를 내려받고 설치까지 하게 하면? -> SC1(VNC 서버 준비) 재검토 질문
- 이 PC = Wayland 세션, VNC 서버 없음(`Xvfb`만) -> x11vnc 바로 시험 불가

| 단계 | 난이도 | 이유 |
|---|---|---|
| ① 맞는 VNC 고르기 | 쉬움 | worker가 OS·아키텍처·화면 종류 보고 -> 웹이 고름(SC2(못 쓰는 장비) 보고 자리와 같음) |
| ② 장비로 내려보내기 | 쉬움 | 파일 전송 경로 재사용. 설치 파일을 supervisor에 두면 라이선스(GPL 소스 안내) 확인 |
| ③ 설치 실행 | 어려움 | root·관리자(UAC) 필요, 패키지 관리자 제각각(apt/dnf/opkg), 오프라인 의존성, 원격 root 설치 경로 = 보안 |
| ④ 설치해도 안 됨 | 어려움 | Wayland는 데스크톱마다 서버 다름(GNOME 자체·wlroots만 wayvnc) + 동의 창 |

- 설치 없는 대안: 동봉(설치 없이 실행되는 VNC 서버를 worker 빌드에 넣음 — Windows TightVNC·UltraVNC 단일 실행 파일, Linux x11vnc 정적 빌드) / worker 내장(Go로 캡처 + RFB 서버 + 입력 주입, 구현량 최대, Wayland 동의 창은 그대로)
- 제안(미확정): ①② 안내 + 내려받기로 시작 -> 장비가 늘면 동봉. ③ 원격 자동 설치는 비추천
- 사용자: "쉽진 않네, 나중에 정하자" — 다시 시작할 때 SC1 방향부터 정하고, 이어서 대상 장비 형태·첫 시험 대상(Xvfb + x11vnc / Windows VM `nexus-win` + TightVNC / 실제 장비)·진입점(장비 타일 ⋮ "화면 보기" -> 새 종류 `screen` 제안)

## 배경 지식 (2026-12-16 질의응답, 사용자는 VNC를 잘 모름)
| 질문 | 답 요지 |
|---|---|
| noVNC는 서버 없이 브라우저로 바로? | noVNC = 브라우저 VNC 클라이언트(JS), WebSocket만 받음 -> WebSocket<->TCP 바꾸는 단계가 늘 필요. 브라우저가 장비에 닿으면(같은 망) 장비의 websockify로 직접, **Nexus 장비는 NAT 뒤라 supervisor 경유**(supervisor·worker가 websockify 역할) |
| NAT | 공유기가 안->밖 패킷의 출발지를 공인 IP:포트로 바꿔 적고 변환표에 둠. 밖에서 먼저 시작한 연결은 표에 없어 버려짐 -> worker가 먼저 supervisor에 접속하는 이유. 예외 = 포트 포워딩(집 서버 iptime 443) |
| WebSocket으로 VNC를 따라가나 | 됨. 머리글 2~14바이트. 속도는 망·압축·noVNC 해석·같은 소켓 섞임이 정함. VNC는 **클라이언트가 요청해야 다음 화면**을 보냄 -> 느리면 큐가 쌓이지 않고 fps가 줆 |
| 여럿이 볼 때(사용자 해석 A) | 직접이든 VNC 터널이든 worker가 보는 사람 수만큼 보냄(VNC는 클라이언트마다 상태가 달라 중간 복사 불가). **영상 스트리밍(안 다)이면 worker 한 번 + supervisor가 N명에게 복사** -> 여럿·움직임 화면은 서버 경유가 오히려 유리 |
| 직접 연결이 낫나 | 지연은 한 구간(가까우면 수 ms, 돌면 수십 ms) 늘지만, 직접은 NAT 뒤 장비에서 안 되고 인가가 흩어짐 -> 경유 유지 |
| 로그인한 사용자가 있어야 | 로그인 화면에 머묾 = 세션 없음(VNC 불가) / **잠금 화면 = 세션 있음**(VNC로 비번 쳐서 풂) / 자동 로그인 = 됨 |
| 집 Windows는 로그인 안 해도 원격 됐는데 | RDP(`mstsc`) = 접속 때 세션을 만들거나 다시 붙음(로그인 = RDP 안에서). VNC = 있는 화면 캡처. RDP 서버는 Windows Pro 이상. 브라우저로 RDP = 보통 Guacamole(guacd) 변환 서버, 또는 WASM 클라이언트(IronRDP 등) |
| RDP 브라우저 성능 | 업무 화면은 원래 클라이언트와 큰 차이 없음. Guacamole = guacd가 RDP를 이미지로 다시 인코딩 -> **세션마다 supervisor 옆 CPU**, 움직임 많으면 대역폭·끊김 |
| VNC 성능 | 픽셀 전송이라 RDP보다 대역폭 많음, 해석 = 브라우저라 **supervisor 부담 거의 없음**, x11vnc는 화면 비교 CPU 조금(wayvnc·GNOME은 OS가 바뀐 영역 알려 줌). 약점 = 요청-응답이라 RTT가 fps 상한(RTT 50ms ~ 20fps), continuous updates 확장은 양쪽 지원 필요 |
| RDP로 로그인 후 VNC | Windows = 원격 세션에서 `tscon <세션번호> /dest:console`(관리자)로 모니터 쪽으로 옮기면 VNC가 봄 / GNOME 원격 로그인 = 모니터 없는 별도 세션(모니터 VNC로 안 보임, 확인 필요) / xrdp = 설정에 따라 세션이 Xvnc. **더 간단한 대안 = 자동 로그인 + 로그인 직후 잠금 + VNC로 풂** |
- 위 성능 수치·체감은 일반적으로 알려진 수준, 착수하면 이 PC·`nexus-win`으로 직접 잴 것
- 결론 흐름: 사용자 "VNC로, 장비는 켤 때 한 번 로그인" 가정 -> `REF-worker-screen-plan.md`

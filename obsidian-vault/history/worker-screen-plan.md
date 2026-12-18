# history — worker 화면 송출: VNC 구현 그림

> → `REF-worker-screen-plan.md` / 배경 이력 → `history/worker-screen.md` / 현재 진행 → `CURRENT.md`

## 2026-12-16
- 사용자 질의응답(배경 지식은 `history/worker-screen.md` 같은 날) 끝에 "VNC로 진행한다고 치고, 장비는 전원 켤 때 한 번 로그인해 둔다는 가정이면 worker·supervisor에 무엇을 고치나?"
- 코드 확인: worker 소켓 하나(`workerRouter.go` `dialer.Dial`), 전송도 같은 소켓 / 이 PC `nexus-worker` = 사용자 서비스·`Linger=yes`·`DISPLAY=:0`·Wayland
- 답: VNC 서버는 세션이 상주로 띄우고 worker는 중계만 + 고칠 곳 W1(화면 가능 보고)·W2(터널 열기)·S1(가능 여부 저장·노출)·S2(터널 짝짓기)·F1(화면 카드)·T1(시험) 표(난이도·모델) + 먼저 정할 것 SC3(누가 화면을 보나)·SC4(보기 전용을 어디서 막나)·SC5(카드 위치) + 빠른 진행안
- 사용자 "바로 진행하진 않을테니 색인해 줘, 나중에 할 수도 있어" -> 이 파일 쌍 신설, BACKLOG 줄 갱신

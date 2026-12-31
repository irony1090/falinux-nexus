# BACKLOG — 나중에 할 것 (색인)

> **세션 시작 시 읽지 않는다.** 다음 파트를 고를 때 / 사용자가 요청할 때 연다. → `CURRENT.md` / `MEMORY.md`
> 한 항목 = 한 줄: **이름** · 미룬 날 · 다시 볼 조건 · 상세 위치. 상세는 REF 본문에 두고 여기는 포인터만.
> 착수하면 CURRENT로 올리고 여기서 지운다. 해결되면 지운다(이력은 history에).

## 파트(카드 라벨·포커스 기록)에서 미룬 것
- **TP2 폰 확인** · 12-31 · 사용자가 이상하다고 할 때 · 좁은 화면 이동·선택 모드에서 전송 칸 숨김은 headless로만 확인(폰 답 없음) → `INDEX-card-nav.md`
- **Q9(경계 넘으면 켤지)** · 사용자가 꺼낼 때만 · 50% 경계를 넘으면 핀치 중에도 이름표를 켤지, 지금 = 안 켬(폰 확인 끝) → `REF-pinch-flicker.md`

## 파트(에이전트 자리 도구)에서 미룬 것
- **PF9(폴더 목록 두 손가락 끊김)** · 12-30 · 폰에서 폴더 카드 목록 위 두 손가락 확대·축소가 불편할 때 · PF8과 같은 끊김, 고치면 목록 스크롤을 앱이 맡아 느낌이 바뀔 수 있음(난이도 상, Opus 직접) → `REF-agent-place.md` "PF9"
- **PF6·PF8 기기 확인 남은 것** · 12-30 · 사용자가 이상하다고 할 때 · 넘치는 터미널 한 손가락 가로 쓸기(폰)·iPad는 따로 답이 없었음(폰 축소는 확인됨) → 같은 문서 "PF8"

## 파트(React 탁자 프론트)에서 미룬 것
- **알약 포커스에서 확인 안 된 것** · 12-25 · 사용자가 이상하다고 할 때 · 실제 Alt+Tab · Windows Alt 메뉴 · 한글 입력기(왼쪽 Shift 쌍자음) · 실제 폰(배포는 끝, 사용자에게 봐 달라고 했으나 따로 답은 없었음) → `REF-pill-focus.md` "화면 시험 결과"
- **`f2-desk`·`f3-term` 새 기본 키로 안 돌림** · 12-24 · 다음에 프론트 시험을 돌릴 때 · 시험 계정에 `moveKey=AltLeft`를 저장하게 고치고 문법만 검사함 → 같은 곳
- **SK5(600칸 화살표 지연)** · 12-24 · 배포 빌드에서 느리다고 느낄 때 · 큰 폴더에서 화살표 한 번에 0.55~0.78초(개발 빌드 headless), 칸 memo 없음이 추정 원인 → `REF-shortcuts.md` "시험에서 나와 고친 것"
- **SK4(빠른 F8+화살표)·SK6(고정 목록 빠진 키)** · 12-24 · 사용자가 꺼낼 때 · F키를 0.2초 안에 화살표와 누르면 카드 안 포커스가 움직임 / 고정 단축키 목록에 Ctrl+누름·끌기·S 없음 → 같은 곳
- **찾음-F5-4(사람 목록 통째 바꾸기)** · 12-03 · 구역 사람이 자주 바뀌거나 빠지는 일이 생기면 · `PUT /zones/:id/members`가 목록 통째라 링크로 막 들어온 사람이 빠질 수 있음, 한 명씩 바꾸는 API 필요 → `REF-react-rework-f5-build.md` "찾은 것"
- **F7 목록 상태 저장 통일** · 12-03 · 사용자가 새로고침 뒤 목록 탭·검색이 남길 바랄 때 · 내 장비·관리자 = 이 브라우저, 업데이트 = 안 남음, 옛 Vue = 주소 → `REF-react-rework-f7.md` "F7-2·F7-3·F7-4 결과"
- **업데이트 글 편집기(CodeMirror 없음)** · 12-03 · 문법 색·줄 번호·찾기가 아쉬우면 · React에 편집기 라이브러리가 없어 textarea → 같은 곳
- **탁자 알림(옛 "위치 알림" 종 다시 설계)** · 12-03 · F7 마감 뒤 조율(최상 = Fable) · 옛 = 타일 자리 이벤트 `TILES:NOTICE`, desk 서버엔 없음 -> 탁자에서 무엇을 알릴지부터 → `REF-react-rework-f7-7.md` ②
- **F7 공용 부품 합치기·작은 것** · 12-03 · 관리 화면을 더 손볼 때 · 이름 입력 창·검색칸·쪽 넘김·`parts` 두 벌 · 다른 곳에서 회원을 지우면 회원 카드가 바로 안 닫힐 수 있음(실측 안 함) · 폰 새 카드 오른쪽 4px(서버 탁자도 같은 규칙) → `REF-react-rework-f7.md` "F7-5(시험) 결과"
- **다른 장비 worker 새로 바꾸기(뿌리 밖 거절)** · 12-04 · 손님(초대 링크)을 받기 전 · 이 PC(`nexus-worker`, 12-04 22:09)·집 서버 Windows(배포 15)는 새 worker. 나머지 장비(보드 등, 집 서버 장비 5개 중 linux 4)는 각 장비에서 바꿔야 함 → `REF-react-rework-m.md` "worker 호환"
- **갈아탄 뒤 정리(test3·집 서버)** · 12-04 · M-5(옛 코드 지우기) 끝남(12-04 밤), 이건 사용자가 "지워도 된다"고 할 때 · 집 서버 `C:\Nexus`의 `supervisor.env.bak-desk-d15`(되돌리기가 씀)·`deskmove.exe` · 옛 DB 집 `nexus` 지우기(test3 쪽 `nexus_build`·`261124-pin`·옛 서비스는 12-10 RN O1에서 지움) · 집 서버 `irony` 권한 도로 빼기(`ALTER ROLE irony NOCREATEDB`, 선택) · `build/261204-desk/web`의 옛 해시 파일 → `REF-react-rework-m.md` "M-4a" · `-m-home`
- **테마 남은 것** · 12-04 · 거슬리면 · JS 실행 전 빈 화면은 시스템 밝기 · 탁자를 줄였을 때 카드 이름표가 갈색 도는 주황 · 폰 설정 탭 테마 설명 두 줄 · 어둡게에서 로고 네모 테두리가 흐림 → `REF-react-rework-theme.md`
- **로고 뒤 안 돌린 시험** · 12-04 · 다음에 프론트 시험을 돌릴 때 · 손님 알약(로고만 남으면 화면 읽기 이름 없음)·`f2-desk`·`f5` 묶음 → `REF-react-rework-theme.md` "고침 + 로고"
- **낡은 시험 6건(작업B 회귀에서 봄)** · 12-05 · 다음에 프론트 시험을 손볼 때(시험 쪽만, Sonnet high) · `f4-cards` viewer 터치 핀치·끌기 4(F5-Q8 두 손가락 = 탁자) · `f4-barat` "바깥 누름" 좌표 (1400,880)이 계정 버튼 · `f7` frame 옛 `축소` 버튼(배율 칸으로 바뀜) → `history/root-devices.md` 12-05 시험 결과
- **갈아탄 뒤 넣을 것** · 12-04 · 집 서버 갈아탄 뒤 · 설정 "앱 단축키 끄기"(`pages/Table.tsx` TODO) · 탁자 알림(위 줄) — M-Q2에서 "테마만 먼저"로 정함
- **시험-F4-7(`f2-desk` 멈춤)** · 12-02 · 다시 멈추면 · 기계 부하가 높을 때 `cam` 묶음이 출력 없이 멈춰 5분 제한에 걸림(재현 2/6) → `REF-react-rework-f4-test.md` "고친 것"
- **집 서버 재부팅 뒤 404 화면(재현 안 됨)** · 12-05 · 다시 나면 · PC에서 `nexus.irony1090.app` 접속 때 영어 404(기억 흐림), 쿠키 지우고 다시 로그인하니 풀림. 그 뒤 재부팅해도 정상. 서버 응답은 정상(200·최신 해시), 앱엔 영어 404 화면이 없음(없는 주소 = `/`로 보냄, 탁자 404 = 한글 "탁자를 찾을 수 없습니다"). 다시 나면 화면 캡처·주소·F12 네트워크(빨간 줄의 주소·상태)를 받아 볼 것

- **찾음-E3(끄는 표시 색)** · 12-06 · 선택 모드에서 같이 끄는 동안 손가락 꺾쇠·점이 파랑(보드 누름 표시 `look.press`) — 초록으로 맞출지는 사용자가 꺼낼 때 · `REF-select-mode.md` "구현 진행"
- **낡은 시험 3건(f5-overlap·f7-frame)** · 12-06 · `f5-overlap` "두 손가락을 같이 옮기면 탁자 이동"(멈추지 않고 떼서 두 손가락 관성이 더해짐 -> 멈춤 구간 넣기) · `f7-frame` 새 카드 자리 5개(작업D "카메라 쪽" 뒤 기대값) · `f7-frame` `button[aria-label="축소"]`(배율 알약 바뀜) — 다음에 그 스크립트를 돌릴 때 맞춤 · `REF-camera-mode.md` "맞춤 여백 줄이기 — 작업H" 끝

## 파트(업데이트 app)에서 미룬 것
- **updater 웹 자동 교체** · 2026-11-02 · updater를 바꿀 일이 잦아지거나 장비가 늘 때 · 새 updater 접속 실패 시 되돌릴 주체 필요(설계-10(자기 교체) 10-3) → `REF-update-deploy.md` "자기 교체"
- **updater 재부팅 단계** · 2026-11-02 · 재부팅이 필요한 배포가 생길 때 · P3는 updater 재시작 = 실행 중 단계 중단 + 배포 멈춤, 이어 가려면 단계 표시(`"reboot": true` 등) 필요 → `REF-update-p3.md` "합의한 해석"
- **updater 백업 타일** · 2026-11-02 · P3 뒤 · 시안 ③의 백업 목록(위치·덮어쓴/새 파일 수·최근 3회) → `REF-update-p3.md` "P3에 안 넣음"
- **Updater 확인용 샘플 데이터** · 2026-11-02 · 사용자가 다시 원할 때 · 개발 DB `nexus`에 시안 구성(장비 3·빌드·잠긴 빌드·공용 2·스크립트·worker 바이너리) + 가짜 `updaters` 행 여부는 사용자 답 대기 → `history/update-p1.md` 11-02 밤
- **`steps.json` 시각 편집 UI** · 2026-11-02 · P1(원문 편집 + 검증) 뒤 · 저장 형식은 JSON 그대로, 폼이 모르는 필드는 보존 → `REF-update-redesign.md`
- **서브키 파일 계층 구현** · 2026-11-02 · P1은 자리만, 구현은 나중 · 서브키 재발급(`state.json` 소실) 시 파일이 주인을 잃는 문제 → `REF-update-redesign.md`
- **worker·supervisor 실행 중 빌드 표시** · 2026-11-02 · 필요해지면(옛 설계 `//go:embed env` + `RegisterRequest.Build`는 이 파트에서 폐기) → `history/update-rules.md` 2026-10-30 엔트리
- **DeepSeek 키 재발급 · `ds.sh` 인자 노출 개선** · 2026-11-03 · 사용자 판단 대기 · 키가 `curl -H` 인자라 프로세스 목록·`pgrep -af`로 보임(11-03 세션 출력에 노출됨). 키 재발급 + `-H @파일`/stdin 설정으로 넘기도록 고칠지 → `~/.claude/tools/ds.sh` · `history/update-files-tile.md` 교훈
- **Nexus 안 타일 간 끌어 오기(Files 타일로)** · 2026-11-03 · 필요해지면 · 이번엔 PC 탐색기 끌어 놓기만(결정-4(끌어 놓기 출처)). 장비 파일 목록에서 끌어 오려면 `transfers.store`와 연결 → `REF-update-files-tile.md`
- **시험 기록 정리** · 2026-11-03 · 시험을 자주 해 쌓이는 게 보일 때 · 단독 실행 기록(`update_step_runs.deployment_id NULL`)과 `logs/<id>.log` 지우는 코드 없음(질문-3(기록 쌓임)) → `REF-update-trial.md` "시험-1(서버 조회) 구현"
- **Files 타일 끌기 안내 말풍선 위치** · 2026-11-03 · 사용자가 원할 때 · 목록이 짧으면 시안 ③(푸터 바로 위)과 달리 목록 바로 아래에 뜸(sticky) → `REF-update-files-tile.md` 단위-나 구현 결과
- **갈아치우기 — 공용 묶음·서브키 폴더** · 2026-11-03 · 필요해지면 · 이번엔 메인키 탭 폴더만(결정-11(적용 범위)) → `REF-update-files-tile.md`
- **시안 보정 반영 범위** · 2026-11-02 · 사용자 판단 대기 · DeepSeek v2에 찰떡 보정 미반영 / Files 범위 탭·Run·Log deploy-rollback도 안 C로 통일할지 → `REF-design-chaltteok.md`


## 다음 파트 후보 (기능)
- **메일 관리 보강** · 2026-11-23 · 회원이 늘거나 발송 문제가 생기면 · 관리자 화면에 발송 실패 표시·회원 목록에 이메일 표시 · 이메일 변경 시 옛 주소에 알림 → `REF-email.md` "열린 질문"
- **updater 웹 자기 교체** · 2026-11-04 · 수동 교체가 번거로워질 때 · 교체 단계(새 exe + `.old` 남김 + 예약 작업·systemd 재시작) + 지켜보는 스크립트(N분 안에 접속 표시 없으면 `.old`로 되돌림) + 보완-1(자기 폴더 보호) 예외 → `REF-home-deploy-updater-setup.md` "11-04 최신 배포 계획" · `REF-update-deploy.md` 설계-10-3
- **타일 ESC로 닫기** · 2026-10-27 · **사용자가 먼저 꺼낼 때만**(11-24 사용자 "말을 꺼내기 전까진 기록만", 다음 파트로 제안하지 않음) · 타일별로 ESC 등 키를 누르면 그 타일을 끄는 동작. 착수 때 조율: ① 터미널 타일 안 ESC = 프로그램 입력(vim 등)과 충돌 ② "끄다" = 닫기인지 최소화인지 ③ "등" = 다른 키도? ④ 어느 타일이 대상인지(active 타일만?) ⑤ 앱 단축키 규칙(`appShortcutsOff` 검사 맨 앞, MEMORY "앱 단축키") · REF 없음, 착수 때 신설
- **업로드 한계 보강** · 2026-10-23 · 필요해지면 · 대기 파일 목록 표시·탭 닫은 뒤 이어 올리기·폴더째 올리기(Q26)·worker 간 폴더 전송(Q36, → `REF-transfer-down.md`) → `REF-transfer-ext.md` "알려진 한계"
- **SFTP 접근** · 2026-10-22 · **진행할 작업이 전혀 없을 때 이야기**(2026-10-23 Q21) · supervisor SFTP 서버로 `/{메인키}/{서브키}/...` 접근, 답 3개 대기 → `REF-worker-dir.md` "나중에"
- **worker 화면 송출 + 조작** · 2026-10-15 아이디어(2026-10-25 재논의 보류, **2026-12-16 VNC 구현 그림 색인** — 사용자 "바로 진행 안 함, 나중에 할 수도") · 다시 볼 조건 = 사용자가 꺼낼 때 · 12-16 가정 = VNC + 장비는 켤 때 한 번 로그인 -> VNC 서버 상주·worker 중계만, 고칠 곳·열린 결정 SC3(누가 화면을 보나)·SC4(보기 전용을 어디서 막나)·SC5(카드 위치) → `REF-worker-screen-plan.md` / 그 전: 다시 시작하면 SC1(VNC 서버 준비) 방향부터(제안 = 안내 + 내려받기 -> 동봉, 원격 자동 설치 비추천) · 나(VNC 터널 + noVNC) 추천 → `REF-worker-screen.md` "VNC 서버 준비 방식 재논의"
- **process 단독 공유 UI** · 지금 서버 API만, 두면 받는 쪽 진입점 = 기본 루트 터미널 탭 → `REF-tile-binding-rework.md` R3(경로 없는 process)
- **닉네임 따로 받기** · 2026-10-26 · 회원-Q12(닉네임) = 지금은 닉네임 = 아이디(관리자 화면 아이디 확인용 임시 방편), 닉네임 변경·표시 이름이 필요해지면 → `REF-member.md`
- **타일 판 통째 공통화(B안)** · 2026-10-26 · 파트(회원 관리)에서 A안(계약 `PagerBoard`만)으로 함 · 세 번째 타일 판을 만들 때 · 배치(pack)·스크롤·URL·패널까지 공통 모듈로, 보드 고유 동작(전체보기·Grid별 칼럼 수·미리보기)이 걸림 → `REF-member-ui-impl.md` "판 계약"
- **보드 Grid N×M 자동 계산** · 2026-10-26 · 파트(회원 관리) 관리 페이지에서 먼저 써 보고 보드에도 원하면 · 지금 보드 = 최대 2×2(`capacity`), 저장된 타일 크기 0.5·1의 뜻이 "칸 수"로 바뀌는 게 핵심 비용 → `REF-member-impl.md` "시안 2판"
- **보드 미리보기 다른 안** · 마감한 시안 E 말고 A(카드 줄)·B(보드 타일)·C(출력 축소본)·D(헤더 메뉴 확장) 보류 → `REF-board-preview.md`
- **사용자가 하려던 기능 추가** · 2026-10-16 · 내용이 기억나지 않아 보류, 떠오르면 다시



- **worker "전부 종료" 수단** · 2026-10-22 · 파트(process 살려 두기)에서 기본 = 살려 둠(K4), 끌 때 process까지 정리하는 명령(예: `worker -stop-all`)은 필요해지면 → `REF-process-keep.md`

## 확인만 남은 것
- **웹 푸시 아이폰 확인** · 12-09 · 아이폰 생기면(Safari 홈 화면에 추가 → 설치한 앱에서 받기, iOS 16.4+) · `REF-web-push.md`
- **아이폰 터치 확대 막기** · 2026-10-25 · 아이폰으로 Nexus를 열 일이 생기면(사용자 "괜찮을 것 같다", 미확인) · 핀치·더블탭이 막히는지 → `REF-mobile-viewport.md` 7절
- **시연 순서 점검** · 2026-10-16 · 브라우저로 irony + test3 동시, Nexus 경유 실행 미확인(xterm.js 한글 정렬·24bit 색 사진, worker 카메라) → `REF-demo.md` "시연 순서"
- **iPhone 실기기 확인** · 2026-10-01 · iPhone이 생기면(헤드리스로 iOS 키보드 재현 불가) → `REF-node-ui-overview.md` "모바일 가상 키보드"
- **Windows 미확인 항목** · 2026-10-19 · `.py` 실행·EDIT 저장 CRLF·TEMP 경로 공백 → `REF-windows-worker.md`
- **PC 갑작스러운 재부팅** · 2026-10-21 13:03:43 · **다음 진행할 작업이 없을 때 다시 확인**(사용자 2026-10-22). 경고 없이 끊김(journal "uncleanly shut down"), OOM·커널 패닉·하드웨어 오류 기록 없음, 앱 버퍼 원인 아님. 직전 1초 RustDesk 정시 재시작·gnome-shell 커서 drm 오류만 -> 전원·하드웨어·GPU 멈춤 추정

## 알려진 한계 · 보안 (지금 손대지 않음)
- **패널 창 버튼이 빈 2번 타일** · 2026-10-28 · 다시 보이면(증상 상태를 그대로 두고 그 탭을 Claude in Chrome으로 읽기) · 사용자 브라우저에서만, 새로고침 뒤에도, 헤드리스 재현 못 함 → `REF-pager-head-btns.md` "미해결"
- **Windows 터미널 출력 줄 빠짐** · 2026-10-26 · 원인 좁히기 중(번호 줄 시험 결과 대기) · 집 서버 `check.ps1` 3번 실행 중 2·3번째에서 5번 항목(`Get-ChildItem` 한꺼번에 약 20줄)이 화면·스크롤에 없음, 빠진 범위가 매번 다름 · 유력 = ConPTY가 한 프레임에 화면 높이 넘게 지나간 줄을 버림(`REF-windows-worker.md` 63행 "ConPTY 출력 = 다시 그린 화면") → `REF-windows-worker.md`
- **서브키 위조** · RS6(위조 검증) 보류 · key-subkey 결속 검증 없음, 명부를 인가에 안 쓰는 동안 보류 → `REF-node-label.md`
- **supervisor 레지스트리 영속** · registry 메모리 -> PostgreSQL 미착수
- **Hub 막힘 남은 한계** · 막힘 최대 약 25초, 줄이려면 write deadline / 소켓별 송신 큐 → `REF-realtime.md` "발견"
- **고아 스크립트 남은 한계** · 스크립트가 HUP를 피하고 worker가 crash하면 남음 -> 안 마(시작 시 청소) 후보 → `REF-worker-orphan.md`
- **저장 충돌 검사 없음** · 스크립트 내용 저장 때 나중에 저장한 쪽이 남음, 막으려면 백엔드 버전 검사 → `REF-node-ui-link.md`
- **같은 메인키 worker 2개의 보관 소켓 폴더 공유** · 2026-10-22 · test1·test3이 `/tmp/nexus-hold-1000/<메인키>/`를 같이 씀. 지금은 sqlite 목록이 달라 무해, 폴더를 훑는 정리 코드를 넣거나 두 빌드를 계속 나란히 둘 때 다시 → `REF-process-keep.md` "test3 재배포"
- **PTY 환경에서 `CLAUDE*` 빼기** · 2026-10-22 · Claude가 띄운 worker의 변수가 터미널로 넘어가 그 안의 Claude가 transcript 저장 안 함. worker가 PTY 환경을 만들 때 `CLAUDE*` 제거(코드 위치 미조사). 다음에 worker 실행 코드를 고칠 때 → `REF-build.md` "Claude가 띄운 빌드본"
- **hold 실행 경로 = /proc/self/exe** · 2026-11-23 · 실행 중인 worker의 빌드 폴더를 지우면 새 process가 `fork/exec ... no such file`(11-12·11-23 두 번). Linux에서 `router/hold.go` spawn을 `/proc/self/exe`로 실행하면 지워져도 동작 · 사용자 판단 대기 → `history/build.md` "11-23"
- **SendFile abort 구분** · 정상 중단 sentinel 에러는 필요해지면 → `REF-transfer.md`
- **집 서버 Cloudflare Access** · 2026-10-25 미룸(사용자) · (2026-10-28) 직통 전환으로 Cloudflare를 안 거치므로 **Access는 걸 수 없음** — 막는 것 = 회원 로그인 + worker API 키. 더 막으려면 Caddy 쪽(basic auth·IP 제한)으로 다시 볼 것 · (2026-10-26) 파트(회원 관리)의 worker API 키가 배포되면 가짜 worker 등록은 막히므로 필요성 다시 볼 것(`REF-member.md`) · 집 서버를 다른 사람에게 알리기 전 / `/worker` 무인증이라 열어 둔 동안 가짜 worker 등록 가능 · 걸 때 회사 worker용 `/worker` 경로 예외 필요 · → `REF-home-server.md` "코드 쪽 확인 결과"
- **터치 끊김 = 카드 놓기(pointercancel -> drop)** · 12-05 · 다시 볼 조건 = 폰에서 카드가 엉뚱한 자리에 놓였다는 신고 · `board/core/gesture.ts` `end()`가 끄는 중 `pointercancel`에도 `drop()`을 부름(카메라 모드 확인 시험 중 발견, 그전부터 있던 동작). 취소면 제자리로 돌릴지 판단 필요 → `REF-camera-mode.md`

## 보류한 설계 · 정리
- **낡은 headless 시험 3개(RN T1·T2에서 찾음)** · 12-10 · 프론트 시험을 손볼 때 · dev 코드에서도 같게 실패 = 기능 변화를 시험이 못 따라감: `f1-login` "오른쪽 위 닉네임"(닉네임·로그아웃이 계정 알약 메뉴로 옮겨짐) · `f4-cards` viewer 핀치·끌기 4건(제스처-1(두 손가락 = 어디서든 탁자)과 안 맞음) · `f4-barat` "후보가 많을 때"(바깥 누름 좌표 (1400,880)이 계정 알약 위, 추정) · 상세 → `history/rename-supervisor.md`
- **로그인 자동완성 B·C** · 2026-11-13 · 공용 PC에서 Edge 저장 계정 목록(②)이나 "저장할까요?" 창(③)이 문제될 때 · 지금 A(`off`만), B = 무작위 `name` + 누르기 전 `readonly`, C = `type="text"` 점 가림(한글 IME 부작용) → `REF-account.md` "로그인 자동완성 끄기"
- **확인 스크립트 되돌리기 기대값 낡음** · 2026-11-07 · 다음에 `scripts/check` 손댈 때 · `updater-deploy.py`의 "되돌리기 다시 = 가능"·"백업이 지워진 배포 되돌리기 = fail" 2건이 11-04 `800336c`(이미 되돌린 배포 거절) 전 기대값이라 FAIL → `REF-tile-frame.md` "단계-1 결과"
- **cloudflared 삭제** · 2026-10-28 · **2026-10-29 써 보고 문제없으면(사용자)** · 관리자 PowerShell `cloudflared service uninstall` + Zero Trust 터널 삭제(지금 Stopped·Disabled) · 보드 `imx8mp-f24` online 확인은 안 함(사용자: 신경 끔) → `user/home-server/주소-전환-명령.md` "5(cloudflared 정지)" · `REF-home-direct.md`
- **주소 목록 3개 상한이 지금 주소를 밀어냄** · 2026-10-26 · 사용자 판단 대기 · "저장만"을 3번 넘게 하면 지금 붙어 있는 supervisor 주소가 목록에서 지워져, 새 주소가 다 실패하면 돌아올 곳이 없음(주소-1 "3개 넘으면 꼴찌 삭제") · 후보 = 지금 붙은 주소는 지우지 않기 → `REF-device-move.md` "확인"
- **Label 모듈** · 2026-10-12 · 다시 볼 조건 → `REF-node-label.md` "Label 모듈"
- **드래그 인프라(DraggableSession/useDragGhost)** · 2026-10-12 · 드래그 UX(아래 분할 UX 등)를 넣을 때 → `REF-util-drag.md`
- **SNAPSHOT worker 쪽 이전** · 2026-07-16 검토 → `REF-process-snapshot.md` "worker-side 이전 옵션"
- **소켓-8(kind 이름 접두어 제각각)** · 프론트 동시 수정 비용 때문에 보류 / 소켓-9(worker·presence push 없음) = 기능 변경 후보 → `REF-refactor-socket.md`
- **정돈-9(프론트 공용 유틸 미사용)** · 유지 결정 → `REF-refactor-cleanup.md`
- **단축키 키 조합** · 5 공유에서 뒤로 미룸
- **`register.go` 주석 SendBuffer 테스트** · 옛 정리 잔여
- **`history/transfer.md` 분할** · 11.5k자, 다음에 고칠 때

## 열린 질문 (node 타일 UI, 번호 유지)
- **1(분할 UX)** · 버튼 메뉴 vs 드래그 드롭(VSCode류). 시안은 실행/새 타일 버튼
- **3(라우팅 스킴)** · 옛 `/nodes/:parentId?`가 타일 모델에 맞는지
- **5(네이밍)** · 전체 개념 "그리드" vs "타일링", `Band`(가칭). 작업 공간 화면 이름은 "보드"로 확정(2026-10-07)

## 사용자 답 대기
- **`1ef8a97` 커밋 메시지 형식** · 2026-10-22 · 제목·본문 사이 빈 줄이 빠져 `--oneline`에 본문까지 나옴(내용은 정상). 고치려면 master·`refactor/tile-kinds` rebase 필요(push 안 해서 가능) — 고칠지 사용자 답 대기. 이후 커밋은 빈 줄 확인
- **파트(파일 전송) 이름 정정** · 2026-10-21 제안 · 내부 전송 모듈 검증·수정까지였으니 "파일 전송 검증(내부 모듈)"로 바꾸자고 함. 답 받으면 MEMORY·HISTORY·CURRENT·INDEX 반영
- **PowerShell 단계 스크립트 공부 이어 가기** · 2026-11-04 · 사용자가 다시 꺼낼 때 · `00-stop.ps1` 줄 단위 분석·Get-CimInstance·Where-Object·`$_` 속성 보기까지 대화로 답함. 남은 질문 = 분석을 vault에 기록할지 · 다음 `01-dbdump.ps1`로 넘어갈지(답 없음) · 스크립트 = `build/home-update/261105-board-close/nexus-steps/`
- **찾음-C(거절된 재배포 뒤 첫 배포를 못 되돌림)** · 12-04 · 다시 볼 조건 = 집 서버 갈아탄 뒤 업데이트 app 손볼 때 · 성공 뒤 같은 묶음을 다시 배포 -> `precheck` 거절 -> `r0-guard`의 일부러 실패가 "되돌리기 실패"로 남아 순서 판정이 막힘. 고칠 곳 = 서버(백업 없는 배포는 되돌리기 순서 판정에서 제외). 그 전엔 같은 묶음 재배포 금지 → `REF-react-rework-m-home.md` "리허설 결과"
- **닫히는 카드가 사라지는 연출 동안 다시 마운트됨** · 12-05 · `Board.tsx` 빠진 항목 사본(`gone`, F5 `7beb64c`부터)이 카드 몸통 ReactNode를 다른 자리에서 다시 그려 장비 카드가 목록을 한 번 더 요청(지워진 장비면 404·409). 눈에 보이는 문제 없음 · 다시 볼 조건 = 닫을 때 오류 알림·요청 폭주가 보이면 · 상세 `history/root-devices.md` 12-05 밤

## 탁자 손질 12-06~07에서 미룬 것
- **키보드 연 채 머리 띠 끌면 키보드 닫힘** · 12-07 · 사용자가 불편을 말할 때 · 누르기는 포커스를 지키지만(JQ5 안 A) 끌면 끄는 중 포커스가 풀림(작업J 전부터, 원인 미확정) → `REF-kb-cam-memo.md` JQ5
- **ZQ1(크기 바꾼 탭이 크기 주인 가져가기)** · 12-08 · 여러 기기를 오가다 구역·카드 크기를 바꿔도 터미널 칸 수가 안 바뀐다는 신고가 다시 오면 · 12-08 신고는 다른 기기가 크기 주인이었던 것으로 정리(사용자 "덮어두자"), 지금 규칙 = 주인 탭 끊김 15초 뒤 넘김·머리 띠 단추로 가져오기 → `REF-size-take.md`
- **카드 머리 한 번 누름 뒤 긴 작업** · 12-08 · 시험 칸이 본 0.25~0.49초 긴 작업(맨 위 아닌 카드, 카드 올림 뒤 다시 그리기 추정), 다른 작업공간 e2e로 부하 높을 때만 두 번 탭을 놓침 — 실제 기기에서 두 번 탭이 씹힌다는 신고가 오면 · 두 번 탭 판정은 처리 시각 기준(`gesture.ts` `isDbl`, e.timeStamp 아님)
- **이름표 작은 흠 3건(NL 시험 약속 밖)** · 12-11 · 사용자가 불편을 말할 때 · ① 최소 크기 터미널 카드는 30%에서 상태 칩이 이름표 닫기 단추를 10px 가림(20%에서 42px, X는 눌림) ② 폰에서 윗변이 화면 맨 아래 40px 안인 카드는 이름표가 하단 바에 가려 안 눌림 ③ 진단용 `scripts/check/f3-tags.mjs`가 이름표를 옛 모양으로 찾음(`f3-tagfix.mjs`처럼 `data-name-tag`로) · `REF-card-touch-nametag.md`
- **`f6-gesture` I1(가장자리 밀기) 전체 실행에서만 실패** · 12-11 · 시험을 손볼 때 · 전체 실행에서 위·아래 밀기 0, I 묶음만 돌리면 37/37 = 앞 묶음과의 순서 영향 추정(부하 문제만은 아님) · `CURRENT.md` "고치지 않고 모아 둔 문제"
- **낡은 시험 `f7-admin` frame 6건** · 12-11 · 시험을 손볼 때 · 새 카드 자리 4건·카메라 이동 1건·`축소` 단추(12-05 없어짐) 1건 — 12-05·06 변경 뒤 안 고친 시험(배율·손님 변경과 무관, 옛 코드로 돌려 확인은 안 함) · `REF-card-touch-nametag.md` 시험 결과 줄
- **폰 WebGL 기본값** · 12-11 · H2 배포 뒤 사용자가 폰에서 스위치 `on`으로 써 보고 깜빡임 없음·발열 줄어듦을 확인하면 · `REF-term-webgl.md` W-D1
- **H1(포커스 없는 터미널 그리기 묶기)** · 12-11 · H2 효과를 본 뒤에도 느리면(12-11 밤 사용자 "며칠써볼게" — H2 배포 뒤 며칠 써 보고 다시 물음) · `REF-term-latency.md` "고칠 후보"
- **한글 조합 위치 재기의 강제 배치**(xterm `updateCompositionElements` -> `getBoundingClientRect`, 타자 구간 7.6%) · 12-11 · H2 뒤에도 타자가 늦으면(DOM이 줄면 같이 싸질 것) · `REF-term-latency-trace.md` L11
- **집 서버 DB 이름 `nexus_desk` -> `nexus`(또는 `nexus_supervisor`)** · 12-15 · 사용자가 꺼낼 때(12-15 "나중으로") · 12-04 M 갈아타기 때 `deskmove`가 `nexus`를 `nexus_desk`로 복사, 12-10 RN에선 집 env 값이라 그대로 둠. 바꾸려면 DB 이름 바꾸기 + 집 env `DB_NAME` + 보관소 표시 `.nexus-db` 정리 + 재시작(되돌리기 까다로움), 옛 `nexus` DB가 아직 남았는지 먼저 확인 → `REF-react-rework-m-home.md`
- **공개 안내 `/page/push`에 herdr 한계 한 줄** · 12-15 · 사용자가 꺼낼 때 · herdr 칸 안 셸은 서버를 띄운 카드의 `NEXUS_PUSH_LINK`를 물려받음, 우리는 도우미 `~/.claude/tools/nexus-push-link.py`로 고름(크기 같은 카드 둘은 못 가림) → `REF-push-jump.md` "herdr 칸"
- **낡은 시험 `f1-login` 로그아웃·`f9-userenv` check 8건** · 12-30 · 시험을 손볼 때 · 로그아웃이 계정 메뉴로 옮겨짐 · 12-14 `NEXUS_` 이름 허용(`ef79c84`)을 f9가 안 따라감 → `history/dir-marks.md`
- **외부 AI·서비스가 API 키로 Nexus 터미널에 접근(E1)** · 12-30 · 터미널 간 통신(T1)이 끝난 뒤 · 같은 도구에 키로 들어오는 길만 추가. 먼저 물을 것 MC-Q3(붙일 AI·서비스 = 인증 방식이 정해짐, OAuth만 받는 곳이 있을 수 있음) → `REF-agent-mcp.md`
- **계정 알약이 이동 모드 알약과 6px 겹침(폭 360·600)** · 12-31 · 아래 줄 알약을 다시 손볼 때 · 전송이 없어도 생김(전부터), 알약 폭 합이 화면보다 큼 → `~/.cache/nexus-claude/kb3-report-1231.md` 4번
- **낡은 시험: 화살표 도착 배율(KL5) 뒤 `f19-tapfocus` 62·`f14-quick` 10·`f11-spots` 1·`f6-gesture` 3** · 12-31 · 시험을 손볼 때 · 화살표로 간 카드가 기준 배율(50%)이 되고 십자키가 52px 위로 감, 앱 문제 아님(배율 100% 복사본으로 확인) → `~/.cache/nexus-claude/kw7-report-1231.md` "낡은 시험"

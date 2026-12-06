# CURRENT

## 세션 시작 시 먼저 할 것 (12-06 저녁, 작업F·G 마감)
1. **다음 = 작업D(새 카드 자리 = 카메라 쪽) 구현 + 같은 때 작업E(선택 모드) 시안** — 결정은 모두 추천대로(아래 "하던 일"). 새 브랜치에서 시작
2. 집 서버 묶음 `build/home-update/261206-userenv`(작업C) = 사용자 배포 대기. "배포 했어" 하면 curl로 공개 `index.html`이 `index-25_waYaE.js`인지 확인하고 `REF-home-deploy-updater.md` "12-06 저녁 환경 변수 프리셋 묶음" 결과 줄 채움. 작업F·G는 그 뒤 묶음에(배포는 작업E까지 끝나고 한 번). 푸시 안 함(요청 때)
3. 대화 모델 = Opus

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q1(두 번 탭 방향) | 두 번 탭 후 처음 10px 방향이 세로 20° 안이면 확대, 밖이면 영역 — "한번 써보고 확인" | 판정 각도·거리가 폰 손맛에 맞는지. 답에 따라 `AREA_AXIS`·`DECIDE_PX` 조정(새 브랜치에서) | 그대로 추천 — 사용자 폰 확인 대기(급하지 않음, 사용자가 꺼낼 때) | `REF-camera-mode.md` 결정 표 Q1 |

## 하던 일 / 다음 한 걸음 (12-06 저녁)
- **작업 순서 확정(12-06 저녁, 사용자 "이대로")**: 1 작업F(폰 키보드 다시 뜸) -> 2 작업G(터치로 터미널 안 끌기) -> 3 작업D(새 카드 자리 = 카메라 쪽) + 같은 때 작업E 시안 -> 4 작업E(선택 모드 + 길게 눌러 토글). 작업마다 브랜치·test1 확인 뒤 커밋·머지, 배포는 다 끝나고 한 번(사용자가 따로 말하면 그때). 결정 = 작업D P1~P4 · 작업E M1~M4·G1~G4 · 작업G T1~T3 **모두 Claude 추천대로**. 사용자 "진행"(12-06 18시) -> **작업F 커밋 `bfb3e7b`(`fix/kb-refocus`) · 작업G 커밋 `854e031`(`feat/term-touch-drag`), 사용자 test1 폰 확인("동작 잘돼"·"크기변경 잘돼") 뒤 master `--no-ff` 머지**. 상세 = `REF-mobile-viewport.md` 9절 · `REF-term-touch.md` "작업G". 다음 = 작업D
- **작업G(터치로 터미널 안 끌기) 받음**(12-06 저녁 사용자): herdr 분할선을 마우스로 끌어 크기 조절하듯 터치로도. 지금 = 한 손가락 세로 쓸기 = 스크롤(마우스 모드 앱엔 합성 `WheelEvent`, `feature/process/util/touchScroll.ts` `bindTouchScroll`), 가로 = 브라우저. 가능 = 됨(합성 마우스 이벤트 down·move·up을 `.xterm-screen`에 — 휠과 같은 방식). 제안 = 터미널 앱이 마우스 모드일 때만 **길게 누른 뒤 끌기 = 마우스 끌기**(쓸기 = 지금처럼 스크롤), 길게 눌림 표시. 물을 것 T1(시작 몸짓)·T2(마우스 모드 아닐 때)·T3(표시). 카드 몸통 길게 누르기는 탁자 메뉴가 안 뜸(`menuFor` 항목 = [])
- **작업F(폰 키보드 다시 뜸) 버그 받음**(12-06 저녁 사용자): 폰에서 터미널 키보드를 띄웠다가 내린 뒤 카메라 모드로 가면 키보드가 다시 뜸. 기대 = 안 뜸. 코드 읽기만 함: 카메라 모드 켤 때 포커스 되돌리기(`CameraTools.tsx` `giveBack`)는 마우스일 때만이라 1순위 아님 / 가설 = 키보드를 내려도 터미널 textarea 포커스가 남고(안드로이드 뒤로 버튼 등) 어딘가에서 다시 focus 또는 카메라 모드 첫 터치를 xterm이 받아 focus. 사용자 답: F1(내린 법) 뒤로 버튼 · F2(켠 법) 아래 알약 카메라 단추 · F3(뜨는 때) 켤 때·끌 때 둘 다 · F4(기기) 안드로이드 Edge. **원인 추정(미확정)**: 뒤로 버튼은 키보드만 내리고 터미널 textarea 포커스는 남김 + 알약 단추들 `keepFocus`(`CameraTools.tsx:80`, onMouseDown preventDefault = 포커스를 안 뺏음, PC에서 입력 중 터미널 지키려고 넣음) -> 안드로이드 Chromium은 편집칸에 포커스가 있는 채 탭이 일어나면 키보드를 다시 띄움(기억에 기댄 동작, 기기 확인 필요). F5(다른 단추 확인) = 사용자 "+나 -를 눌러도 다시 뜸" -> **원인 확정**(keepFocus + 뒤로 버튼으로 남은 포커스). 고칠 방향 안 = 터치 기기에서 **키보드가 닫혀 있으면**(Board `onKeyboard`·Table `kbOpen`) 단추가 포커스를 지키지 않고 터미널 포커스를 풂(blur), 열려 있으면 지금처럼 지킴
- **작업D(새 카드 자리 = 카메라 쪽) 조율 중**(12-06 저녁 사용자): 지금 새 카드는 부모 오른쪽 -> 아래 -> 왼쪽 -> 위 고정 순서. 사용자 = 부모 기준 지금 카메라 중심 쪽으로. 계획(Opus 직접 서버·프론트, 시험 Sonnet high herdr 칸, 병렬 이득 없음)·질문 P1~P4는 위 열린 질문 표. 사용자 "진행" 뒤 새 브랜치
- **작업E(여러 카드 골라 같이 옮기기) 받아 둠**(12-06 저녁 사용자 "가능하다면"): 기본 모드에서 두 번 탭 뒤 위아래가 아닌 방향으로 끌면 카드 여러 장 고르기 -> 고른 카드 헤더를 잡고 한꺼번에 이동. 가능 판단 = 됨(Board 선택 모드 GP9 재사용, 서버는 여러 장 옮기기 한 번에 = 새 API 또는 PATCH 여러 번). **사용자 12-06 저녁: 카메라 모드와 별도인 `선택 모드`로 이름 붙임, 켜면 카메라 모드처럼 아래 가운데 알약이 모양을 바꾸고 색으로도 구분(카메라 = 파랑, `REF-camera-mode.md` Q5(배치) C안)** · **사용자 "모두 추천대로"(M1~M4, Claude는 작업D P1~P4도 추천대로로 알아들음 — 사용자 정정 없으면 그대로)** · **사용자: Alt(카메라)·Shift(선택)를 토글로, 조금 길게 누르면 바뀌고 누르는 동안 아래 물방울에 전환 게이지를 실시간으로** -> Claude 제안 G1(게이지 시간 0.2초 뒤 보이기·0.8초에 전환)·G2(누르는 동안 마우스를 쓰면 지금처럼 누르는 동안만, 게이지 취소)·G3(물방울이 모드 색으로 차오름 + 글자)·G4(켜진 모드도 같은 길게 누름으로 끔, 게이지 거꾸로) 답 대기 -> 답 뒤 시안. 지난 물음 M1(들어가는 법)·M2(모드 안 몸짓)·M3(알약 모양·색)·M4(나가기), 답 뒤 시안. 앞서 적은 것 = S1(고르는 몸짓: 두 번 탭 옆 끌기 = 사각형, 걸친 카드도? PC는?) · S2(고른 상태: 풀기·더하기 빼기) · S3(같이 옮길 때 구역 맞춤·칸 맞춤 끔?) · S4(구역 넘을 때 카드마다 놓인 구역 따름?)
- **작업C 마감**: 브랜치 `feat/user-env` -> 커밋 `68ca40e` -> master `--no-ff` 머지 `e35d7d8`(사용자 test1 확인 뒤 "커밋 머지 배포까지"). 빌드 `build/261206-userenv`(test3) · `build/261206-userenv-win` · 묶음 `build/home-update/261206-userenv`(169개, 마이그레이션 00008은 desk 시작 때 goose 자동)
- 개발 desk 8022 = 작업C 서버 코드로 재시작(goose v8 적용, 12-06 15:4x), desk worker(`cmd/worker` `go run . -env desk.env`, 로그 scratchpad `dev/desk-worker.log`)도 새 코드. 8022 재시작 = PID로 desk와 부모 `go` 끄고 `cmd/desk`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/desk.log`
- 시안 = https://claude.ai/artifact/QNziEYSMwwoEp3b2xCApvj (사용자 "시안대로")
- 이전 마감(작업A·B) = `INDEX-desk-1205.md`

### 그 전 (12-05 낮)
- **마감(12-05)**: 카메라 모드(`d3ce868`·머지 `c75627f`) · 터미널 글꼴 고정(`fix/term-font` 머지 — 14px + Cousine 내장, 사용자 test1 PC·폰 확인) → `INDEX-desk-1205.md`. 다음 파트는 사용자가 정함(후보 = `BACKLOG.md`)
- 빌드 태그 = `cmd/desk/env` `DESK-USERENV-261206` · `cmd/worker/env` `WORKER-USERENV-261206`(다음 빌드 때 바꿀 것)
- 지금 코드 = `apps/core`(`cmd/desk` = supervisor · `cmd/worker` · `cmd/updater` · `cmd/deskmove`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [desk worker frontend-react updater deskmove] [--os windows]`(대상 생략 = desk worker frontend-react) → `REF-build-scripts.md`
- **git**: GitHub master·dev = 12-06 push(`06fa1f5` = 작업A·B 머지 + vault 배포 기록 머지까지), 태그 `desk-261204`(= `3e7df26`). 원격 = ssh + `id_irony1090`(저장소 `core.sshCommand`, 메모리 `git_remote_push`). 푸시는 요청 때만, 할 때는 master·dev 둘 다
- **지금 떠 있는 것**: test3 8013 = `nexus-desk` 서비스(DB `nexus_build_desk`, 빌드 `build/261206-userenv` = 작업C 머지본, 12-06 16:25 사용자 요청으로 교체, goose v8) · 옛 `nexus-supervisor` = disabled·꺼짐(DB `nexus_build` 보관) · `nexus-worker`(이 PC) = `261206-userenv/worker`(12-06 16:25 재시작), 집 서버 `wss://nexus.irony1090.app`에 붙음 · 옛 `261124-pin/worker`는 보관 터미널 4개가 아직 씀(지우지 말 것, `261204-desk`도 22:09 뒤 연 터미널이 쓸 수 있으니 지우기 전 `/proc/<pid>/exe` 확인) · 집 서버 = desk **`261206-rootdev` 묶음(12-06 배포 끝)**(공개 해시 `index-qChWG_Dd.js` 확인), 다음 = `261206-userenv` 묶음(사용자 배포 대기) · `261206-rootdev/worker`도 16:25 전에 연 터미널이 쓸 수 있으니 지우기 전 `/proc/<pid>/exe` 확인 · `261205-camfont/worker`도 12-06 전에 연 터미널이 쓸 수 있으니 지우기 전 `/proc/<pid>/exe` 확인 · 개발 desk 8022 · test1 vite 8011(22:40경 꺼져 있어 다시 띄움, 로그 scratchpad `dev/vite-8011.log`). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/desk/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음
- **herdr 칸**: w7:p6 = 작업C 칸(프론트 Opus -> 시험 Sonnet xhigh -> 다시 시험 Sonnet high, 매번 `/exit` 뒤 새로 켬). 옛 w7:p4·p5는 없음. 다시 쓰기 전 free space 확인 또는 새로 켬(지시문 파일 경로를 프롬프트로)
- 고치지 않고 모아 둔 것: vite 화면 JS 1.5MB 경고 · `dbTail`은 잘못된 바이트가 많으면 4096바이트를 조금 넘을 수 있음(`text` 칸이라 무해)

## 현재 날짜
2026-12-06

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

---

## ⚠️ 다음 세션 시작 시
- (12-04 밤) **React 탁자 프론트 마감** → `INDEX-react-rework.md`. 진행 블록 원문 → `history/current-archive-11.md`
- **(2026-11-30) test3 = systemd 사용자 서비스로 옮김**(12-04부터 `nexus-desk`가 8013을 맡음, `nexus-supervisor`는 disabled / `nexus-supervisor`·`nexus-worker`, `build/CURR/` 링크 -> `261124-pin`, postgres15 `unless-stopped`). 확인 끝. 이 PC worker = 12-04 15:17 test3로 옮겼다가 21:37 집 서버로 되돌림, 22:09 새 실행 파일(맨 위 "지금 떠 있는 것"). **열린 것**: `swap.sh` 고칠지(재부팅 자동 시작은 12-02 재부팅 때 확인됨) → `REF-test3-service.md`
- **(2026-11-27) 집 서버 Caddy에 `atcha.irony1090.app` -> `localhost:8012` 추가**(Nexus 아님, 인증서 발급 끝·뒤 서버 아직 안 떠서 502). 포트 8012는 미정 값 → `REF-home-direct.md` "도메인 추가 절차"
- 옛 마감 파트 포인터 줄(11-24 인증번호 ~ 10-29 영상 Range·보드 worker 교체·옛 archive 목록) → `history/current-archive-9.md` "12-02 밤 내려보냄"
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만, 11-24)

## 운영 상태 (2026-11-02 확인)
- **(옛 기록 — `apps/frontend`·`cmd/supervisor`는 M-5에서 지움, 지금 개발 화면은 맨 위 "지금 떠 있는 것")** **개발 화면(11-08 확인 뒤 사용자 요청으로 끔)**: test1(8011) vite · test2(8012) dev supervisor 둘 다 꺼짐(11-08 잠깐 켰음), dev worker도 꺼져 있음. 개발 DB `nexus` 마이그레이션 `00019`까지. 다시 띄우는 법 → `REF-test-env.md` "환경"(test1 = `apps/frontend`에서 `VITE_API_URL=https://test2.falinux.com npm run dev`, test2 = `apps/core/cmd/supervisor`에서 `go run . -env dev.env`). test3(8013)는 켜져 있음
- 옛 운영 줄(11-06 "지금 떠 있는 것", `build/` 11-08·11-11·11-12 추가 줄) → `history/current-archive-8.md`(11-24 내려보냄). 주의는 남김: 보관 프로세스 59860 실행 파일 = `build/261103_updater`(그 터미널을 닫기 전엔 지우지 말 것) · test3 `build/261112-account/web.bak-*` 있음
- **`build/`(11-24 추가)**: `261124-pin/`(**12-04 11:33까지 test3 supervisor — 지금은 꺼 둔 옛 것, 되돌리기용이라 지우지 말 것**, 11-24 사용자 교체), 11-30부터 `CURR` 링크로 서비스 실행·`261124-pin_win/`·`home-update/261124-pin/`(집 서버 묶음, 키 파일 없음) · `261124-dropped/`(옛 test3 supervisor)·`261124-dropped_win/`·`home-update/261124-dropped/`. **test3 worker(pid 1550330)는 11-24 저녁 확인 때 `261124-dropped/worker`**(앞 기록 `261123-email`에서 바뀜), 보관 프로세스는 `261123-email`·`261124-dropped` 둘 다에서 돎 → **두 폴더 모두 지우지 말 것**(INDEX-deploy "옛 빌드 폴더 정리"). 8012는 11-24 현재 community 프로젝트 node가 씀(끄지 말 것)
- **`build/`(11-23 추가)**: `261123-email/`(옛 test3)·`261123-email_win/`·`home-update/261123-email/`(집 서버 묶음, 배포 끝, **`nexus-steps/mail.env`에 API 키** — 남에게 넘기지 말 것)·`supervisor.env.bak-261123`(메일 3줄 넣기 전, chmod 600). test3 worker를 `261123-email/worker`로 바꿈(11-23, 11-24 `261124-dropped/worker`로 또 바뀜; 11-23 18:50 Claude가 `CLAUDE*` 빼고 setsid로 재시작, 로그 `build/worker-261123.log`(API 키 평문 줄 있음) → `history/build.md` "11-23". 보관 프로세스 38265는 옛 파일로 계속 돎)
- **git**: master = (11-24) 인증번호 파트·배포 기록까지, origin과 같음(11-24 저녁 사용자 push). **파트 브랜치 `feat/react-desk`(12-01 사용자 요청으로 땀)**: 11-27~30 집 서버·test3 기록 커밋 + React 탁자 프론트 vault 커밋. **12-03 저녁 F5 마감 = 브랜치에 커밋 한 번(S1~S5·F0~F5 전부, 사용자 "브랜치에 커밋만")**. push·master 머지 안 함(머지 = 파트(React 탁자 프론트) 마감 때 `--no-ff`). 머지 = `--no-ff`. 커밋 제외 = `apps/core/cmd/irony/`(사용자 스크래치)·`cmd/worker/test.env`·user vault 전체. 커밋은 파트 단위. 옛 머지 목록·남은 로컬 브랜치 줄 → `history/current-archive-8.md`(11-24 내려보냄) **12-04: F7 마감 커밋 `1a39c1e`, 그 뒤 테마·로고·`cmd/deskmove`·빌드 스크립트는 커밋 전(맨 위 "커밋 안 된 것")**
- 남은 판단: 임시 DB `nexus_fv_tmp`·`nexus_member_tmp`·`nexus_api_tmp`도 있음(11-02 목록에서 봄, 안 건드림)
- 빌드 = 태그(`apps/core/cmd/*/env` 첫 줄) 바꾸고 `scripts/build.sh <폴더명> [대상...] [--os] [--arch]`(11-04 대상별로 나눔, 태그 출력·같은 태그 경고) → `REF-build-scripts.md`
- 남은 흔적(정리 여부 사용자 미정): test1용 DB `nexus_keep` · `build/keep`의 env·sqlite · `nexus_build`의 `smoke…` 계정 2개(폴더 233·스크립트 234) · DB `nexus_td_tmp`·`nexus_vv_tmp`. 보관 프로세스 일괄 종료 `pkill -f 'worker -hold'`는 **이 Claude 세션도 죽으니 금지**
- 두 빌드를 나란히 띄우는 법(env 분리·DB 복사) → `REF-build.md` "두 빌드 나란히" / 테스트·확인 준비(헤드리스, 격리 = 임시 DB + 5051, 함정) → `REF-test-env.md`
- **최근 마감 파트**(전체 목록·순서 = `HISTORY.md` "마감 파트"): 젤리·관리 기록 `INDEX-jelly`(10-27) · 회원 관리 `INDEX-member`(10-26) · supervisor 주소 실시간 변경 `INDEX-supervisor-move`(10-26) · 빈 곳 길게 누르기 `INDEX-press-pager`(10-25) · 목록 아이콘 보기 `INDEX-dir-grid`(10-24) · 타일 머리 줄 버튼 `INDEX-tile-head`(10-24)
  - 남겨 둔 것: 확인용 노드 irony `test`/`ctrl-alt-test`(225)·`scroll-test`(215)·`scroll-test.ps1`(216) / VM `nexus-win`(`docker start/stop nexus-win`, 화면 `127.0.0.1:8006`) + VM worker `win-dev` → `REF-windows-vm.md` "VM 실행"
- **시연 데이터(2026-10-16) → `REF-demo.md`**: irony 계정 폴더 `시연-생산지그`(id 200) + test1 편집·test2 조작·test3 보기 공유. 코드 변경 없음
- **외부 접속 설정 사용 중**: 프론트 https://test1.falinux.com(8011) · supervisor https://test2.falinux.com(8012) · worker -> localhost:8012 → `REF-external-access.md`(로컬 전용으로 되돌리는 법도 거기)
- 남은 주의: 개발 DB에 테스트 계정 `active-<시각>` 3개(폴더 11개씩) / 개발용 로그인 기본값 = `apps/frontend/.env.development.local`(git 제외) / worker는 종료 정책 이후 빌드여야 force를 앎
- 역할 분담(2026-09-29 개정): node 타일 UI·process 작업은 코드 대부분을 Claude가 작성하고, 로직 구조는 사용자와 먼저 맞춘 뒤 쓴다

---

## 유지 사항 (항상)
- 색 규칙: Vuetify 테마 색 이름 의존, hex 금지 → `REF-frontend.md` "색 규칙" / `position_x/y` 사용 중단(DB 컬럼 유지) / 외부 레이아웃 라이브러리 안 씀 / 트리 드래그 device_key 재상속 이슈 → `REF-node-label.md`
- EXEC 실행 방식 = A(직접 실행, shebang 필수) 현상 유지 확정(2026-10-12) / kill 정책 → `REF-process-kill.md` "확정"
- 마이그레이션 번호는 착수 때 실제 다음 번호로(`00005`는 `process_subscribers` 제거에 씀)
- 모바일 키보드 주의: `appWindown.store.ts`의 `size.inner`(visualViewport)에 판정을 연결하면 안 됨 → `REF-node-ui-overview.md`

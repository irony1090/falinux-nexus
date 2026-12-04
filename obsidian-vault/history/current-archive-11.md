# CURRENT 보관 11 (12-04 밤~)

> → `CURRENT.md` · 앞 보관 = `history/current-archive-10.md`

## 12-04 밤 React 탁자 프론트 마감 때 내려보냄 — CURRENT "하던 일" 블록 원문
## 하던 일 / 다음 한 걸음
- **지금 = M(옮기고 갈아타기·옛 것 지우기)** → `REF-react-rework-m.md`(단계·옮김 규칙·도구·test3) · `-m-home`(집 서버 묶음) · `-m-apply`(집 서버 적용 기록) · `-m-survey`(조사) · `-theme`(테마·로고) · 이력 `history/react-rework-m.md`
  | 단계 | 상태(12-04 낮) |
  |---|---|
  | M-0(조사) · M-1(옮김 규칙) · M-2(옮김 도구 `apps/core/cmd/deskmove`) · M-3a(빌드 스크립트) | 끝 |
  | M-4a(test3 갈아타기) | **끝(11:33)**, 사용자 확인("로그인과 노드는 그대로야") |
  | 테마(밝게·어둡게) + 로고 | 구현·시험 끝(실패 0), 새 화면 test3·집 서버 묶음에 넣음. **커밋 전** · 사용자 눈 확인 대기 |
  | M-3b(집 서버 묶음 `build/home-update/261204-desk/`) | 만듦(`web/` 포함) · 집 서버 미리 보기 `CHECK OK`(사용자가 `ALTER ROLE irony CREATEDB` 함) · Linux 리허설 끝(12:07, 찾음-A~E — **찾음-A 고치기 전엔 적용 금지**) · ps1은 Windows에서 안 돌려 봄(M-Q10 = 안 돌리고 적용) |
  | M-4b(집 서버 갈아타기) | **끝(12-04 21:23, 배포 15)** — 배포 14는 문법 오류로 `precheck` 실패 후 고침. 사용자 확인 끝 · **파트 마감 커밋(12-04 밤, `git log` "집 서버 갈아탐")** |
  | M-5(옛 것 지우기) | 남음 — 집 서버까지 갈아타고 안정된 뒤(BACKLOG) |
- **이번 대화에서 정한 것(어기면 안 됨)**
  - M-Q3(타일·공유 옮기기) = **안 A(복사만)**: 옛 보드·타일·폴더 공유·process 공유는 안 옮김(test3·집 서버 둘 다). 구역-Q18도 이것으로 끝
  - M-Q4(갈아타는 방식) = **안 1**: desk가 옛 supervisor의 주소·포트를 그대로 물려받음. 옛 DB는 손대지 않고 보관
  - M-Q5(순서) = test3 -> 곧바로 집 서버(써 보는 기간 없음) · 집 서버 적용 = 오늘 되면 회사에서(집 서버 Nexus 화면으로 접근됨), 안 되면 사용자가 집에서
  - 테마-Q1 = `system`|`light`|`dark`(기본 system) · 테마-Q2 = 두 겹 저장 · 테마-Q3 = 터미널 색 그대로
  - 집 서버 묶음: desk를 `supervisor.exe` 이름으로 · `autoRollback` 켬 · `precheck`·`backup`을 `stop`보다 앞 + rollback 첫 단계 `guard`(이유 = `REF-react-rework-m-home.md` "왜 이 순서인가")
  - 버린 방법: 안 B(타일·공유 자동 변환 = 공유 -> 구역 권한을 자동으로 만들다 틀리면 보안 문제, 옮길 양이 작음) · 안 2(다른 주소로 나란히 = 장비 주소를 다 바꿔야 함) · superuser가 새 DB를 미리 만들어 두기(다시 배포 때 `-drop` 뒤 CREATE가 막힘)
- **지금 떠 있는 것**: test3 8013 = **`nexus-desk` 서비스**(DB `nexus_build_desk`, 빌드 `build/261204-desk`, 화면 `index-cI2d1HVk.js`) · 옛 `nexus-supervisor` 서비스 = disabled·꺼짐(DB `nexus_build` 보관, 되돌리기 = `systemctl --user disable --now nexus-desk && systemctl --user enable --now nexus-supervisor`) · `nexus-worker` 서비스 = **12-04 21:37 사용자가 다시 집 서버(`wss://nexus.irony1090.app`, 이제 desk)로 옮김**(주소 목록 = 집 서버 -> `ws://localhost:8013` -> `direct`. test3에는 15:18에 받아들인 터미널 3개의 기록이 장비 꺼진 채 남음) / 앞서 12-04 15:17 주소 옮기기로 test3(`ws://localhost:8013`)에 붙였었음(껐다 켜지 않음, 실행 파일은 옛 `261124-pin/worker` 그대로. worker 주소 목록 = `ws://localhost:8013` -> `wss://nexus.irony1090.app` -> `wss://direct.irony1090.app`, 8013이 죽으면 집 서버로 돌아감. 15:18 test3 화면에서 미등록 터미널 3개 받아들임) -> 집 서버를 갈아타도 이 PC 터미널·Claude 세션은 안 끊김 · 개발 desk 8022 · desk worker · test1 vite 8011(12-04 10:00 재부팅 뒤 다시 띄움, 로그 scratchpad `dev/`). **8013·systemd 서비스·기존 worker를 끄지 않는다**
- **커밋(12-04 12:30)**: `8c92139` = 테마·로고·`cmd/deskmove`·빌드 스크립트·`cutover.py`·vault(브랜치 `feat/react-desk`, push·master 머지 안 함, 머지 = 파트 마감 때 `--no-ff`). 그 뒤 안 1 표시·`cutover.py`·vault = **파트 마감 커밋(12-04 밤)에 들어감**
- **빌드본**: `build/261204-desk/`(Linux: desk·worker·deskmove·`web/` — web은 로고 고침 뒤 새 파일을 덮어 넣어 옛 해시 파일도 남아 있음) · `build/261204-desk-b/web`(로고까지) · **`build/261204-desk-c/web`(12:40, 안 1 표시 포함 `index-DSkuiTCg.js` — test3와 집 서버 묶음에 넣음)** · `build/261204-desk_win/`(Windows exe) · `build/home-update/261204-desk/`(집 서버 묶음) · `build/desk.env`(600). embed env `cmd/desk/env` = 태그 `DESK-261204`, `cmd/worker/env` = `WORKER-DESK-261204`
- **herdr 칸**: w7:p5 = `cutover2`(끝 12:42) · w7:p4 = `rootmark`(끝 12:28) — 다시 쓰기 전 free space 확인 / 옛 줄: w7:p5 `cutover2`, 앞서 `cutover`(끝 12:07) · w7:p4 = **`rootmark`(Sonnet xhigh, 12:35 시작 — 안 1 표시, 보고 jsonl = `~/.claude/projects/-home-jh-bae-irony-nexus-apps-frontend-react/` 최신)** · 앞서 w7:p4 = `fix-logo`(끝남 — 다시 쓰기 전 free space 확인, 앞서 같은 칸에서 `theme`(Opus)·`theme-test` 끝). `herdr agent start`는 "timed out waiting for agent startup"이라고 나와도 에이전트는 뜸 · 칸 보고 = 그 칸 cwd의 프로젝트 폴더 jsonl(`~/.claude/projects/-home-jh-bae-irony-nexus-apps-frontend-react/` 또는 `-home-jh-bae-irony-nexus/`) 마지막 assistant 글
- **scratchpad(재부팅 때 사라짐)** `/tmp/claude-1000/s/478938239935/scratchpad/`: `theme-agents/`(지시문 theme·theme-test·fix-logo, 스크린샷 `shots/`, 찍는 스크립트 `shots.mjs`·`zoom.mjs`·`label.mjs`) · `m3b/rehearse.md`(리허설 지시문) · `m0/`(조사 임시 파일·리허설용 env) · `dev/`(개발 서버 로그)
- **고치지 않고 모아 둔 것**: JS 실행 전 빈 화면은 시스템 밝기(테마) · 손님 알약 로고·`f2-desk`·`f5` 묶음은 로고 뒤 안 돌림 · 폰 알약은 로고만 남아 화면 읽기 이름이 없을 수 있음(손님 알약) · desk 시작 로그 `Loaded {…}` 줄에 DB 비밀번호 평문(옛 supervisor와 같음, `journalctl -u nexus-desk` 출력을 그대로 붙이지 말 것) → BACKLOG
- **앞 단계(끝·커밋)**: F7(관리·업데이트·계정 화면) `1a39c1e` → `REF-react-rework-f7.md`·`-f7-7` · F6(모바일 키보드) `a4c0eef` · F5 `7beb64c`. F7에서 정한 것(관리 전용 탁자·주소 `?t=` 저장 등)과 코드 지도 원문 = `history/current-archive-10.md` "12-04 낮 /vault 내려보냄"
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(폰 확인을 부탁하기 전에 `ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `env -u CLAUDE*·HERDR_* PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만(`ONLY=묶음`), 프론트 시험은 5051·5062를 써서 동시에 못 돌림 · 개발 worker를 herdr 칸 안에서 띄우면 `HERDR_*` 변수를 물려받음 · 서버 빌드 확인 = `go build -o /dev/null ./cmd/desk/` · desk 다시 띄우기 = PID로 내림 -> `cd apps/core/cmd/desk && env -u CLAUDE… setsid go run . -env dev.env > log/desk.log 2>&1 &` · 새 worker 배포 전엔 손님의 링크 거절이 안 걸림(손님을 받기 전 배포)

## 같은 때 — CURRENT "다음 세션 시작 시"의 React 파트 진행 블록 원문
- **(2026-12-03 저녁) 진행 중 파트(가칭 "React 탁자 프론트") — 서버 S0 ~ S5 끝 / 프론트 F0 ~ F5 끝(F5 마감 커밋 `7beb64c`). 남은 단계 = F6(모바일 키보드)·F7(관리·업데이트·계정 화면)·M(옮기고 갈아타기·옛 것 지우기). 코드는 Claude가 씀**
  - **방향(확정)**: RR1(카드 방식 뜻 = 자유 배치 + 카메라) · RR2(React로 새로) · RR3(옛 것 그대로·새 것 따로 = 지금 supervisor + Vue는 얼려 두고 별도 supervisor + React, DB 따로, worker 그대로) · RR4(보드 유틸 = community 복사) · RR5(MUI) · RR6(배율 = 자유 확대·축소) · **RR7(새 supervisor = 복사: `cmd/desk`·DB `nexus_desk`, 다 되면 옛 supervisor·Vue 지움, 경계 규칙 = desk는 옛 supervisor 패키지 import 금지)** → `REF-react-rework.md`("옛 것 지우기")
  - **요구** → `REF-react-rework-wants.md`(원함-1(공유 구역) 구역-1~21 · 원함-2(카드 종류) · 원함-3(새 카드 자리와 이음선) · 원함-4(카드 약속): 12-02 약속-6(카드 위 휠)·약속-7(터미널 카드 단축키 끄기) 더함)
  - **시안** → `REF-react-rework-mock.md` · 링크 user vault `user/links.md`: 채택 = 시안 가(타일 그대로) v3 + 짧은 꺾쇠
  - **서버 로직(12-01 전부 확정)** → `REF-react-rework-server.md`(서버-1(저장 단위)·서버-2(카드 종류 표)) · `REF-react-rework-server-rules.md`(서버-3(카드를 넣는 주체) ~ 서버-6(실시간 알림 범위), **프로세스 카드만 각자 닫음**)
  - **계획** → `REF-react-rework-plan.md`: S0(desk 뼈대) -> S1(탁자 저장) -> S2(프로세스 카드)·S3(카드로 판정) -> S4(구역·방문자) / F0(프론트 뼈대) -> F1(공통 기반) -> F2(탁자·카드 틀) -> F3(터미널 카드)·F4(폴더·장비·이미지·영상 카드) -> F5(구역·방문자 화면)·F6(모바일 키보드)·F7(관리·업데이트·계정 화면) / M(옮기고 갈아타기). 진행 방식 = 빠른 진행안(12-01 사용자)
  - **구현 상태(12-02 낮)** — 상세 이력 `history/react-rework-build.md`(~12-01) · `history/react-rework-cards.md`(12-02~)
    | 단계 | 상태 | 시험 | 문서 |
    |---|---|---|---|
    | S0(desk 뼈대) · F0(프론트 뼈대) · F1(공통 기반) | 끝 | 빌드·경계·headless 로그인 | `REF-react-rework-desk.md` · `-front` |
    | S1(탁자 저장) | 끝 | `scripts/check/desk/cards.py` 450 · 447 · 건너뜀 3 | `-s1` |
    | S2(프로세스 카드) | 끝 | `procs.py` 180 · 176 · 건너뜀 4 | `-s2` |
    | S3(카드로 판정) | 끝(시험-5(보기 단계의 복사) = 그대로 둠, 12-02 사용자) | `zones.py` 1,339 · 1,337 · 건너뜀 2 | `-s3`(약속) · `-s3-build` |
    | S4(구역·방문자) = 초대 링크·손님·누가 와 있나 | **끝(12-02 밤)** — S4-1(링크 거절)~S4-5(다시 돌리기), 찾은 것 시험-S4-1~3 고침. 남은 것 = 새 worker 배포 전엔 링크 거절이 안 걸림 | `links.py` 340 · `invites.py` 441 · 다시 돌리기 10개 실패 0 | `-s4`(약속) · `-s4-build` |
    | F2(탁자·카드 틀) | 끝(12-02 아침) | `f2-desk.mjs` 157/157 | `-front` "F2"·"F2 시험" |
    | **F3(터미널 카드)** | **끝(12-02 낮)**: 찾은 문제 넷 고침. 카드 이름 바꾸기도 끝 | tsc · vitest 131 · `f3-term.mjs` 185 · 184 · 건너뜀 1 · `f2-desk.mjs` 157/157 · `procs.py` 182 · 178 · 건너뜀 4 · 실제 Claude Code 확인 | `-f3`(약속) · `-f3-build`(구현·고친 것·시험) |
    | F4(폴더·장비·이미지·영상 카드) | **끝(12-02 밤)** — F4-1(공용 바탕) -> F4-2~4 herdr 칸 셋 -> 공용 고침 1~8 -> F4-5(끌기)·미룬 9 -> F4-6(시험) `f4-cards.mjs` 422 · 421 · 건너뜀 1 · 실패 0, 찾은 것 시험-F4-1(끄는 동안 느림) ~ 6 고침, 7(`f2-desk` 멈춤) = BACKLOG | `f4-cards` 421 · `f2-desk` 216 + 고친 거름 | `-f4`·`-f4-build`·`-f4-test` |
    | S5(서버 보강) · F5(구역·방문자 화면) | **끝·마감(12-03 저녁, 커밋 `7beb64c`)**: F5-1 ~ F5-7 + 시험 고침(시험-S5-2~4·시험-F5-1~6·찾음-F5-1·2·3·5) + 사용자 요청 구역 카메라(카메라-1~4). 시험 = `zones.py` 1743·`invites.py` 468·`f5-zones.mjs`(422, 고친 묶음 layer 82·overlap 41) 실패 0, vitest 201 | `REF-react-rework-f5.md` · `-f5-build` |
    | F6(모바일 키보드) | **끝·커밋(12-03 밤)**: 키 줄 · 카메라 방식·띄우기(머리 띠에서 고름) · 전체 화면 버튼 | `f6-keyboard.mjs` 420 · 419 · 건너뜀 1 · vitest 206 · 실기기 확인 | `-f6` · `-f6-test` |
    | F7(관리·업데이트·계정 화면) | **F7-1 ~ F7-7 끝·커밋(12-04 `1a39c1e`)**: 관리 탁자(주소 저장) · 내 장비·관리자·업데이트 카드 · 계정 창 · F7-6(실기기) 통과 · F7-7(설정·계정 창 보강) 실기기 통과 | `f7-admin.mjs` 448/448 + settings 82·건너뜀 1 · barat 54/54 · `f2-desk` 217/217 · vitest 238 | `-f7` · `-f7-7` |
    | M(옮기고 갈아타기) | **test3 갈아탐(12-04 11:33)** · 집 서버 묶음 준비·리허설 중 · 남은 것 = 집 서버 적용·M-5(옛 것 지우기) | `deskmove` 임시 DB 확인 · test3 실제 전환 | `-m`·`-m-home` |
  - **떠 있는 것(12-03 낮 기준 — 12-04부터 test3 8013 = `nexus-desk` 서비스, 맨 위 "지금 떠 있는 것"이 최신)**: desk 8022(`cmd/desk`에서 `go run . -env dev.env`, `CLAUDE*` 변수 지우고 setsid, 로그 `cmd/desk/log/desk.log`) · desk worker(`cmd/worker`에서 `-env desk.env`, 장비 `desk-dev`) · vite 8021(`apps/frontend-react` `npm run dev`) · test3 8013 = systemd(**끄지 않음**) · 계정 `deskadmin`(비밀번호 `apps/frontend-react/.env.development.local`). 원문(띄우는 정확한 명령) → `history/current-archive-10.md`
  - **지킬 것(이 파트 작업 중)**: `pkill`·`killall` 금지(PID로만) · 띄울 때 `CLAUDE*` 변수 지움 · API 키를 찍지 않음(`pgrep -af` 금지, `cmd/worker/desk.env`에 키) · 8013·systemd 서비스·기존 worker를 끄지 않음 · 에이전트는 vault·git 금지 · 커밋은 파트 마감 때 한 번 · herdr 칸을 기다리는 백그라운드 작업엔 최대 시간
  - **대화 모델**: 12-04부터 Fable(사용자가 `/model`로 바꿈, 기본값 저장 — M 단계용). M이 끝나면 Opus로 돌아가자고 말함
  - **다음 할 것**: 맨 위 "하던 일 / 다음 한 걸음"의 **다음** 줄을 따름(F5 마감 끝 -> 다음 단계 고르기)

> 다음 보관 = `history/current-archive-12.md`

# CURRENT

## 세션 시작 시 먼저 할 것 (12-04 12:30 — 리허설 끝·찾음 5개, 묶음 고치기 전)
1. **열린 질문 M-Q12 · M-Q13 · M-Q14를 다시 묻는다**(아래). 답을 받기 전엔 묶음·서버 코드를 고치지 않는다
2. **안 1 칸(`rootmark`) 결과를 읽는다**: 구역 위 "내 루트" 폴더 카드에 주인에게만 "손님에게 안 보임" 표시(Sonnet xhigh herdr 칸, 지시문 scratchpad `rootmark/task.md`). 끝났으면 시험 숫자 보고 -> 새 화면 빌드에 넣음
3. 그 뒤 = 찾음-A 고침 -> 리허설 다시(`cutover.py`, Sonnet high 칸) -> 새 화면(안 1 포함) 묶음에 넣기 -> **M-Q11(집 서버 지금 적용)** 한 번 확인 -> 사용자가 업데이트 app으로 배포. 배포 뒤 확인 = 공개 주소 `index.html`의 js 이름 · `/mail-logo.png` · **다시 로그인**(찾음-B) · 노드 그대로 · 실행 중 터미널 4개가 카드로 · 업데이트 app 보관소 켜짐
4. 대화 모델 = **Fable**. **M(집 서버까지)이 끝나면 Opus로 돌아가자고 말한다**

## 열린 질문 (답을 못 받은 것)
- **M-Q12(리허설에서 찾은 것 고칠 모델·범위)**: "찾음-A(보관소 표시 파일)는 묶음 ps1 2개 + `cutover.py` sh 단계를 고쳐야 집 서버에 올릴 수 있습니다. 누가 고칠까요? 찾음-C(거절된 재배포 뒤 못 되돌림)·찾음-E(로그 4KB 자르기)는 이번에 같이 고칠까요, 미룰까요?" · 의도 = 구현 뒤 테스트 규칙(문제 모아 보고 -> 모델 묻기). 찾음-A 없이는 갈아탄 집 서버에서 업데이트 app이 503 -> 다음 배포를 못 함 · 추천 = 찾음-A = Fable 직접(묶음은 내가 썼고 되돌리기 순서에 걸림) / 찾음-C·E = BACKLOG로 미룸(이번 갈아타기엔 해당 없음, "성공 뒤 같은 묶음 재배포 금지"만 지킴) · 맥락 = `REF-react-rework-m-home.md` "리허설 결과"
- **M-Q13(다시 로그인 받아들이기)**: "갈아타면 로그인이 풀립니다(desk 쿠키 이름 `desk_sid` ≠ 옛 `sid`). 받아들일까요(안 1), desk 쿠키 이름을 `sid`로 바꿔 다시 빌드할까요(안 2)?" · 의도 = 회사에서 집 서버를 갈아타면 집 서버 계정 비밀번호를 알아야 함. 안 2는 서버 다시 빌드 + 이어지는지 확인 필요, test3는 이미 `desk_sid`로 로그인돼 있어 또 풀림 · 추천 = 안 1(비밀번호를 아시면) · 맥락 = `cmd/desk/router/supervisorRouter.go:77`
- **M-Q14(test3 보관소 켜기)**: "test3도 업데이트 보관소·이미지 사본이 꺼져 있습니다. `build/update-store/.nexus-db`·`build/view-cache/.nexus-db`를 지우고 `nexus-desk`를 재시작할까요(끊김 몇 초, 터미널은 유지)?" · 의도 = 8013·systemd 서비스는 사용자 요청 없이 안 끔 · 추천 = 함(옛 서버로 되돌릴 땐 두 파일을 다시 지워야 함)
- (다음에 물을 것) **M-Q11(집 서버 지금 적용)**: 찾음-A 고침·리허설 다시가 끝나면 적용 직전에 한 번 확인. 사용자 뜻 = "시간이 된다면 오늘 회사에서 다 끝내고 안된다면 집에서 직접 배포"(12-04)
- **답 받은 것(12-04 12:20)**: M-Q10(PowerShell 스크립트 Windows 확인) = **바로 집 서버에 적용**(VM 확인 안 함 — 리허설 칸이 본 위험: `deskmove`가 성공 때도 표준 오류에 8줄, PowerShell 5.1이 오류로 다루면 `move` 실패 -> 자동 되돌리기에 기댐) · Q-커밋 = **커밋**(함) · Q-눈확인 = "맘에들어" · Q-루트카드 = **안 1(규칙 그대로 + 주인에게 표시)**(S3-Q2(루트 목록을 보는 폴더 카드) 규칙은 그대로)

## 하던 일 / 다음 한 걸음
- **지금 = M(옮기고 갈아타기·옛 것 지우기)** → `REF-react-rework-m.md`(단계·옮김 규칙·도구·test3) · `-m-home`(집 서버 묶음) · `-m-survey`(조사) · `-theme`(테마·로고) · 이력 `history/react-rework-m.md`
  | 단계 | 상태(12-04 낮) |
  |---|---|
  | M-0(조사) · M-1(옮김 규칙) · M-2(옮김 도구 `apps/core/cmd/deskmove`) · M-3a(빌드 스크립트) | 끝 |
  | M-4a(test3 갈아타기) | **끝(11:33)**, 사용자 확인("로그인과 노드는 그대로야") |
  | 테마(밝게·어둡게) + 로고 | 구현·시험 끝(실패 0), 새 화면 test3·집 서버 묶음에 넣음. **커밋 전** · 사용자 눈 확인 대기 |
  | M-3b(집 서버 묶음 `build/home-update/261204-desk/`) | 만듦(`web/` 포함) · 집 서버 미리 보기 `CHECK OK`(사용자가 `ALTER ROLE irony CREATEDB` 함) · Linux 리허설 끝(12:07, 찾음-A~E — **찾음-A 고치기 전엔 적용 금지**) · ps1은 Windows에서 안 돌려 봄(M-Q10 = 안 돌리고 적용) |
  | M-4b(집 서버 갈아타기) | 남음(사용자가 업데이트 app으로 배포) |
  | M-5(옛 것 지우기) | 남음 — 집 서버까지 갈아타고 안정된 뒤(BACKLOG) |
- **이번 대화에서 정한 것(어기면 안 됨)**
  - M-Q3(타일·공유 옮기기) = **안 A(복사만)**: 옛 보드·타일·폴더 공유·process 공유는 안 옮김(test3·집 서버 둘 다). 구역-Q18도 이것으로 끝
  - M-Q4(갈아타는 방식) = **안 1**: desk가 옛 supervisor의 주소·포트를 그대로 물려받음. 옛 DB는 손대지 않고 보관
  - M-Q5(순서) = test3 -> 곧바로 집 서버(써 보는 기간 없음) · 집 서버 적용 = 오늘 되면 회사에서(집 서버 Nexus 화면으로 접근됨), 안 되면 사용자가 집에서
  - 테마-Q1 = `system`|`light`|`dark`(기본 system) · 테마-Q2 = 두 겹 저장 · 테마-Q3 = 터미널 색 그대로
  - 집 서버 묶음: desk를 `supervisor.exe` 이름으로 · `autoRollback` 켬 · `precheck`·`backup`을 `stop`보다 앞 + rollback 첫 단계 `guard`(이유 = `REF-react-rework-m-home.md` "왜 이 순서인가")
  - 버린 방법: 안 B(타일·공유 자동 변환 = 공유 -> 구역 권한을 자동으로 만들다 틀리면 보안 문제, 옮길 양이 작음) · 안 2(다른 주소로 나란히 = 장비 주소를 다 바꿔야 함) · superuser가 새 DB를 미리 만들어 두기(다시 배포 때 `-drop` 뒤 CREATE가 막힘)
- **지금 떠 있는 것**: test3 8013 = **`nexus-desk` 서비스**(DB `nexus_build_desk`, 빌드 `build/261204-desk`, 화면 `index-cI2d1HVk.js`) · 옛 `nexus-supervisor` 서비스 = disabled·꺼짐(DB `nexus_build` 보관, 되돌리기 = `systemctl --user disable --now nexus-desk && systemctl --user enable --now nexus-supervisor`) · `nexus-worker` 서비스 그대로(집 서버에 붙어 있음) · 개발 desk 8022 · desk worker · test1 vite 8011(12-04 10:00 재부팅 뒤 다시 띄움, 로그 scratchpad `dev/`). **8013·systemd 서비스·기존 worker를 끄지 않는다**
- **커밋 안 된 것(12-04 낮)**: 테마(`src/theme/*`·`feature/settings/*`·`main.tsx`·`index.html` 등) · 로고(`public/favicon.*`·`mail-logo.png`·`src/assets/logo.svg`·`DeskFooter.tsx`·`AdminDesk.tsx`) · `apps/core/cmd/deskmove/` · `scripts/build.sh`·`scripts/build/desk.sh`·`deskmove.sh`·`frontend-react.sh` · `scripts/check/desk/cutover.py`(리허설 칸) · `f7-settings.mjs` · vault. 마지막 커밋 = F7 마감 `1a39c1e`(브랜치 `feat/react-desk`, push·master 머지 안 함, 머지 = 파트 마감 때 `--no-ff`)
- **빌드본**: `build/261204-desk/`(Linux: desk·worker·deskmove·`web/` — web은 로고 고침 뒤 새 파일을 덮어 넣어 옛 해시 파일도 남아 있음) · `build/261204-desk-b/web`(깨끗한 새 화면) · `build/261204-desk_win/`(Windows exe) · `build/home-update/261204-desk/`(집 서버 묶음) · `build/desk.env`(600). embed env `cmd/desk/env` = 태그 `DESK-261204`, `cmd/worker/env` = `WORKER-DESK-261204`
- **herdr 칸**: w7:p5 = `cutover`(리허설, 위 1번) · w7:p4 = `fix-logo`(Sonnet xhigh, 끝남 — 다시 쓰기 전 free space 확인, 앞서 같은 칸에서 `theme`(Opus)·`theme-test` 끝). `herdr agent start`는 "timed out waiting for agent startup"이라고 나와도 에이전트는 뜸 · 칸 보고 = 그 칸 cwd의 프로젝트 폴더 jsonl(`~/.claude/projects/-home-jh-bae-irony-nexus-apps-frontend-react/` 또는 `-home-jh-bae-irony-nexus/`) 마지막 assistant 글
- **scratchpad(재부팅 때 사라짐)** `/tmp/claude-1000/s/478938239935/scratchpad/`: `theme-agents/`(지시문 theme·theme-test·fix-logo, 스크린샷 `shots/`, 찍는 스크립트 `shots.mjs`·`zoom.mjs`·`label.mjs`) · `m3b/rehearse.md`(리허설 지시문) · `m0/`(조사 임시 파일·리허설용 env) · `dev/`(개발 서버 로그)
- **고치지 않고 모아 둔 것**: JS 실행 전 빈 화면은 시스템 밝기(테마) · 손님 알약 로고·`f2-desk`·`f5` 묶음은 로고 뒤 안 돌림 · 폰 알약은 로고만 남아 화면 읽기 이름이 없을 수 있음(손님 알약) · desk 시작 로그 `Loaded {…}` 줄에 DB 비밀번호 평문(옛 supervisor와 같음, `journalctl -u nexus-desk` 출력을 그대로 붙이지 말 것) → BACKLOG
- **앞 단계(끝·커밋)**: F7(관리·업데이트·계정 화면) `1a39c1e` → `REF-react-rework-f7.md`·`-f7-7` · F6(모바일 키보드) `a4c0eef` · F5 `7beb64c`. F7에서 정한 것(관리 전용 탁자·주소 `?t=` 저장 등)과 코드 지도 원문 = `history/current-archive-10.md` "12-04 낮 /vault 내려보냄"
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(폰 확인을 부탁하기 전에 `ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `env -u CLAUDE*·HERDR_* PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만(`ONLY=묶음`), 프론트 시험은 5051·5062를 써서 동시에 못 돌림 · 개발 worker를 herdr 칸 안에서 띄우면 `HERDR_*` 변수를 물려받음 · 서버 빌드 확인 = `go build -o /dev/null ./cmd/desk/` · desk 다시 띄우기 = PID로 내림 -> `cd apps/core/cmd/desk && env -u CLAUDE… setsid go run . -env dev.env > log/desk.log 2>&1 &` · 새 worker 배포 전엔 손님의 링크 거절이 안 걸림(손님을 받기 전 배포)

## 현재 날짜
2026-12-04

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

---

## ⚠️ 다음 세션 시작 시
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
- **(2026-11-30) test3 = systemd 사용자 서비스로 옮김**(12-04부터 `nexus-desk`가 8013을 맡음, `nexus-supervisor`는 disabled / `nexus-supervisor`·`nexus-worker`, `build/CURR/` 링크 -> `261124-pin`, postgres15 `unless-stopped`). 확인 끝. 이 PC worker는 **집 서버에 붙여 쓰는 중(의도, 11-30 사용자)**. **열린 것**: `swap.sh` 고칠지(재부팅 자동 시작은 12-02 재부팅 때 확인됨) → `REF-test3-service.md`
- **(2026-11-27) 집 서버 Caddy에 `atcha.irony1090.app` -> `localhost:8012` 추가**(Nexus 아님, 인증서 발급 끝·뒤 서버 아직 안 떠서 502). 포트 8012는 미정 값 → `REF-home-direct.md` "도메인 추가 절차"
- 옛 마감 파트 포인터 줄(11-24 인증번호 ~ 10-29 영상 Range·보드 worker 교체·옛 archive 목록) → `history/current-archive-9.md` "12-02 밤 내려보냄"
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만, 11-24)

## 운영 상태 (2026-11-02 확인)
- **개발 화면(11-08 확인 뒤 사용자 요청으로 끔)**: test1(8011) vite · test2(8012) dev supervisor 둘 다 꺼짐(11-08 잠깐 켰음), dev worker도 꺼져 있음. 개발 DB `nexus` 마이그레이션 `00019`까지. 다시 띄우는 법 → `REF-test-env.md` "환경"(test1 = `apps/frontend`에서 `VITE_API_URL=https://test2.falinux.com npm run dev`, test2 = `apps/core/cmd/supervisor`에서 `go run . -env dev.env`). test3(8013)는 켜져 있음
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

# CURRENT

## 세션 시작 시 먼저 할 것 (12-04 밤 /vault — 파트 사이, 다음 기능 대기)
1. 없음 — 사용자 지시를 기다린다. 사용자가 마지막에 "추가 기능 몇 개 더 만들고 (집 서버 배포) 진행해도 되나?" -> Claude "된다, 추가할 기능을 말해 주면 조율부터". **다음 메시지 = 사용자가 말하는 새 기능 -> 바로 만들지 말고 이해 되짚기·표·질문으로 조율**(전역 규칙)
2. 대화 모델 = Opus(12-04 밤 사용자가 Fable -> Opus로 되돌림). 새 기능이 "최상" 난이도(새 설계·동시성·데이터 모양)면 시작 전에 Fable 전환을 요청

## 열린 질문 (답을 못 받은 것)
- 없음. 12-04 밤에 닫힌 것: M5-Q1(옛 API 시험) = desk로 옮김 · M5-Q2(`cmd/desk` 이름 바꾸기) = 안 바꿈(BACKLOG) · M5-Q3(git 밖 파일) = 지움 · M5-Q4(M-5 커밋·머지) = 함 · Q-손질커밋 = 커밋·머지·push 함 · "모델을 바꿀까?" = 안 바꿈 · "갈아탄 뒤 정리" = 조금 더 써 본 뒤(BACKLOG) · 집 서버에 서버 수정 넣기 = 다음 기능 배포 때 같이(BACKLOG)

## 하던 일 / 다음 한 걸음 (12-04 밤)
- **보드 제스처 손질(12-04 밤, 브랜치 `fix/board-gesture`, 커밋 전)**: 핀치 뒤 튕김 · Ctrl+휠 양 · 휠 버튼/Alt 끌기 · 터미널 위 Ctrl+휠 구현·시험 PASS → `REF-board-gesture-fix.md` · `history/board-gesture-fix.md`. Q5(40 경계) = 추천대로 고침(이어지는 공식). Alt+휠 추가 완료(사용자 확인 '괜찮다' 뒤). 두 손가락 끌기 관성(Q6·Q7) + 두 손가락 판정 고정(Q8~Q10: 이동만/확대·축소만) 구현·시험 PASS, 사용자 폰 확인 "매우 맘에 든다". 커밋·master 머지 완료(push 안 함 — 요청 때 master·dev 둘 다). 집 서버에는 다음 기능 배포 묶음 때 같이 -> 괜찮으면 커밋은 요청 때 **다음 = 사용자가 test1(https://test1.falinux.com, 8011 vite, 작업 트리 그대로)에서 실제 마우스·터치패드·폰으로 확인** -> 문제 있으면 모아서 받고, 괜찮으면 커밋은 사용자 요청 때
- **지금 = 파트 사이**(React 탁자 프론트 마감 → `INDEX-react-rework.md`). 12-04 밤에 끝낸 것: M-5(옛 것 지우기) · 파트 마감 정리(INDEX 접기) · 이 PC worker 새 실행 파일(22:09) · "갈아탄 뒤 손질"(찾음-E `dbTail` + 시작 로그 비밀값 가림, 시험 전부 PASS) · GitHub push. 상세 → `history/react-rework-m.md` 끝 줄들 · `REF-react-rework-m.md` "M-5 결과"
- **다음 한 걸음**: 사용자가 말할 새 기능 조율. 그 뒤 기능이 쌓이면 **집 서버 배포 묶음**(BACKLOG "집 서버에 서버 수정 넣기": 새 이름, `261204-desk` 재배포 금지(찾음-C), 옮기기 단계 없이 stop -> dbdump -> backup -> copy -> start -> prune, 단계 출력 짧게 — 그 배포는 아직 찾음-E가 있는 옛 서버가 받음)
- 지금 코드 = `apps/core`(`cmd/desk` = supervisor · `cmd/worker` · `cmd/updater` · `cmd/deskmove`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [desk worker frontend-react updater deskmove] [--os windows]`(대상 생략 = desk worker frontend-react) → `REF-build-scripts.md`
- **git**: master `9b625a9` = GitHub master·dev(같은 커밋), 태그 `desk-261204`(= `3e7df26`). 원격 = ssh + `id_irony1090`(저장소 `core.sshCommand`, 메모리 `git_remote_push`). 푸시는 요청 때만, 할 때는 master·dev 둘 다
- **지금 떠 있는 것**: test3 8013 = `nexus-desk` 서비스(DB `nexus_build_desk`, 빌드 `build/261204-desk` — 찾음-E 고침 전 빌드) · 옛 `nexus-supervisor` = disabled·꺼짐(DB `nexus_build` 보관) · `nexus-worker`(이 PC) = 새 `261204-desk/worker`(22:09), 집 서버 `wss://nexus.irony1090.app`에 붙음 · 옛 `261124-pin/worker`는 보관 터미널 4개가 아직 씀(지우지 말 것) · 집 서버 = desk(배포 15, 찾음-E 고침 전) · 개발 desk 8022 · test1 vite 8011(22:40경 꺼져 있어 다시 띄움, 로그 scratchpad `dev/vite-8011.log`). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/desk/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-desk` 출력을 그대로 붙이지 않음(test3는 아직 `Loaded` 줄에 DB 비밀번호 — 고친 빌드 전) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음
- **herdr 칸**: w7:p4 `m5-check`(끝) · w7:p5 `fix-test`(끝) — 다시 쓰기 전 free space 확인 또는 새로 켬(지시문 파일 경로를 프롬프트로)
- 고치지 않고 모아 둔 것: vite 화면 JS 1.5MB 경고 · 빌드 태그 `DESK-261204`가 기존 빌드와 같다는 경고(다음 배포 빌드 때 `cmd/desk/env`·`cmd/worker/env` 첫 줄 태그를 바꿈) · `dbTail`은 잘못된 바이트가 많으면 4096바이트를 조금 넘을 수 있음(`text` 칸이라 무해)

## 현재 날짜
2026-12-04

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

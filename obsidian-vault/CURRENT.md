# CURRENT

## 세션 시작 시 먼저 할 것 (12-07 저녁 — 탁자 손질 12-06~07 마감, test3·집 서버 배포 끝)
1. **마감(12-07 저녁)**: 작업I·작업K·L·M·N·작업J·작업O → `INDEX-desk-1207.md`. master = 작업O 머지 `161141a` + vault 마감 머지(push 안 함)
2. **test3 교체 끝(12-07 17:04) · 집 서버 배포 끝(12-07 저녁, 공개 해시 `index-BYroRkL3.js` 확인)**: 태그 `DESK-SPOTS-261207`(이름 바꾸기 전 빌드)·`WORKER-SPOTS-261207` · test3용 `build/261207-spots`(web `index-BYroRkL3.js`) · `build/261207-spots-win` · 집 서버 묶음 `build/home-update/261207-spots/`(169개 50M, `261207-pinchrel` 단계 그대로) → `REF-home-deploy-updater.md` "12-07 저녁 화면 글자 등록 묶음". test3 = 사용자 요청으로 교체 끝(8013 `index-BYroRkL3.js`·swap 401·worker 다시 붙음) · 집 서버 = **묶음 다시 안 만들어도 됨**(집 서버는 이미 `supervisor.exe` 이름, 이름 바꾸기와 무관) 업로드·배포 = 사용자, 끝나면 Claude가 공개 해시 curl 확인
3. **작업P(desk -> supervisor 이름 바꾸기) = 12-07 저녁 끝**(브랜치 `refactor/supervisor-name`): `cmd/desk` -> `cmd/supervisor`, 빌드 대상·바이너리 `supervisor`, 태그 `SUPERVISOR-`. PQ1(test3 운영 이름) = 안 A(서비스 `nexus-desk`·`desk.env`·`CURR/desk` 링크 이름 그대로, 옛 supervisor 되돌리기 보존) · PQ2(빌드 이름) = 바꿈 · PQ3(안 바꿀 것) = `cmd/deskmove`·`feature/desk`·`scripts/check/desk`·DB 이름. **다음 test3 교체 = `ln -sfn ../<새 폴더>/supervisor desk`**(링크 이름 desk, 대상 supervisor) · 집 서버 묶음 = `supervisor.exe` 그대로 넣음(이름 바꾸는 단계 없음) → `REF-build-scripts.md` "작업P". 그 밖 다음 파트 후보 = `BACKLOG.md`
4. 12-07 진행 줄 원문(작업J·O 조율·시험 경과, 작업K·L·M·N 끝낸 것) → `history/current-archive-13.md`

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 12-07 사용자 "추천대로"(측정 뒤 정함). 측정 결과 이름표 래스터는 작아 깜빡임과 무관 = 취향 문제. 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

## 하던 일 / 다음 한 걸음 (12-07)
- **작업I(폰 핀치·카메라 깜빡임) 마감(12-07)**: 1차(12-06, `fa94101`, 집 서버 배포 끝) + 2차(12-07, 커밋 `79b5de4`·머지 `e3956e5` = 세 층 늘 레이어 + 점 서서히, 사용자 폰 "안 깜빡여"·"글자 선명해") · 빌드 `261207-pinchrel` · test3 교체 끝 · 집 서버 배포 끝(12-07) → `REF-pinch-flicker.md`·`history/pinch-flicker.md`. 2차 진행 줄 원문 → `history/current-archive-12.md` "12-07 내려보냄"
- 개발 supervisor 8022 = **12-07 17:19 `cmd/supervisor`에서 다시 띄움**(작업P 폴더 이동, 로그 `cmd/supervisor/log/desk.log`), 개발 worker는 안 붙어 있음(터미널 확인 때 `cmd/worker`에서 `go run . -env desk.env`, 시험 칸이 쓸 땐 직접 띄우고 끔). 8022 재시작 = PID로 `supervisor`와 부모 `go` 끄고 `cmd/supervisor`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/desk.log`
- 12-06 마감한 작업C·D·E·F·G·H 줄(커밋·머지 해시, REF 포인터) → `history/current-archive-12.md` / 파트 색인 `INDEX-desk-1205.md`·`REF-select-mode.md`

### 그 전 (12-05 낮)
- **마감(12-05)**: 카메라 모드(`d3ce868`·머지 `c75627f`) · 터미널 글꼴 고정(`fix/term-font` 머지 — 14px + Cousine 내장, 사용자 test1 PC·폰 확인) → `INDEX-desk-1205.md`. 다음 파트는 사용자가 정함(후보 = `BACKLOG.md`)
- 빌드 태그 = `cmd/supervisor/env` `SUPERVISOR-SPOTS-261207` · `cmd/worker/env` `WORKER-SPOTS-261207`(다음 빌드 때 바꿀 것)
- 지금 코드 = `apps/core`(`cmd/supervisor` = supervisor · `cmd/worker` · `cmd/updater` · `cmd/deskmove`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [desk worker frontend-react updater deskmove] [--os windows]`(대상 생략 = desk worker frontend-react) → `REF-build-scripts.md`
- **git**: GitHub master·dev = 12-06 push(`06fa1f5` = 작업A·B 머지 + vault 배포 기록 머지까지), 태그 `desk-261204`(= `3e7df26`). 원격 = ssh + `id_irony1090`(저장소 `core.sshCommand`, 메모리 `git_remote_push`). 푸시는 요청 때만, 할 때는 master·dev 둘 다
- **지금 떠 있는 것**: test3 8013 = `nexus-desk` 서비스(DB `nexus_build_desk`, 빌드 **`build/261207-spots` = master `161141a`, 12-07 17:04 교체**, goose v8) · 옛 `nexus-supervisor` = disabled·꺼짐(DB `nexus_build`·`CURR/supervisor` -> `261124-pin` 되돌리기용 보관, 이름 바꾸기 파트 SQ1(옛 supervisor) 때 정함) · `nexus-worker`(이 PC) = `261207-spots/worker`(12-07 17:04 재시작), 집 서버 `wss://nexus.irony1090.app`에 붙음 · **보관 터미널 3개가 `261207-pinchrel/worker`로 돎(지우지 말 것)** · 집 서버 = desk **`261207-spots` 묶음(12-07 저녁 배포 끝)** · 개발 desk 8022 · test1 vite 8011(로그 scratchpad `dev/vite-8011.log`). **`build/` = 12-07 17:0x 정리**: 남김 `261207-spots`·`261207-pinchrel`·`261206-pinch`(각 -win·home-update 묶음) + `261124-pin`(_win, 옛 supervisor 되돌리기), 지움 = userenv·rootdev·camfont·gesture·261204-desk(+_win·-b·-c), 지우기 전 `/proc/*/exe` 확인(쓰는 것 없음). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/desk/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음
- **herdr 칸**: w7:p9 = 시험 칸(12-07 오후 작업O 시험, Sonnet xhigh, 쉬는 중) · w7:p7·p8은 닫힘. 옛 w7:p6 없음. 다시 쓰기 전 free space 확인 또는 `/exit` 뒤 새로 켬(지시문 파일 경로를 프롬프트로)
- 고치지 않고 모아 둔 것: vite 화면 JS 1.5MB 경고 · `dbTail`은 잘못된 바이트가 많으면 4096바이트를 조금 넘을 수 있음(`text` 칸이라 무해)

## 현재 날짜
2026-12-07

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

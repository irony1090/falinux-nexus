# CURRENT

## 현재 날짜
2026-11-24

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

---

## ⚠️ 다음 세션 시작 시
- **(2026-11-24) 내려 둠(DROPPED) — 마감·test3 배포 끝**(`fix/dropped-process` 커밋·master `--no-ff` 머지): 옮겨 간·끊긴 worker의 강제 종료 = 이 supervisor DB 행만 DROPPED, 30초 안 재접속이면 강제 종료 이어 보냄, 시작 30초 뒤 훑기. 시험 `scripts/check/dropped/dropped.py`(run.sh 끝, run.sh 전체 통과) · 경합 1c 수정 전 90회 중 5 → 수정 후 70회 0. 시험 = herdr 탭 에이전트 `drop-test`(Sonnet, 11-24 끝나고 창 닫음). test3 = `build/261124-dropped`(node 241 행 DROPPED 확인) · 집 서버 묶음 `build/home-update/261124-dropped` = **사용자 배포 끝**, 공개 `index-Dzq3rzfK.js` 확인(nexus·direct) → `REF-process-kill.md` "내려 둠" · `REF-home-deploy-updater.md` "11-24 내려 둠(DROPPED) 묶음"
- **(2026-11-23) 파트(이메일 인증·찾기) — 마감·배포 끝**(사용자 "마감해도돼"), `feat/email` 커밋·master `--no-ff` 머지. 시험 = `scripts/check/run.sh` 실패 0 + 실제 Gmail(인증·재설정·아이디 메일). 배포 = 집 서버 묶음 `build/home-update/261123-email`(단계 `mailenv`가 서버 env에 키 넣음, 사용자 배포·인증 성공) · test3 = `build/261123-email/supervisor`(사용자가 터미널에서 시작, 로그는 그 터미널). 되돌림 대상 `261112-account`(11-23 저녁 폴더 지워짐 → test3 worker를 `261123-email/worker`로 옮김, 아래 `build/` 줄). 미룬 3개 → `BACKLOG.md` → `REF-email.md` · `history/email.md` · `REF-home-deploy-updater.md` "11-23 이메일 묶음"
- **(2026-11-13) 로그인 자동완성 끄기 — 마감**(사용자 "이정도로 마감"), `fix/login-autocomplete` 커밋·master `--no-ff` 머지. 로그인·가입·비밀번호 변경 칸 = `autocomplete="off"`(방법 A). 확인용 8011·5051 끔. B·C는 `BACKLOG.md` → `REF-account.md` "로그인 자동완성 끄기" · `history/account.md` "11-13". **빌드·배포 = 아래 줄**
- **(2026-11-13) 로그인 자동완성 빌드 — web만**: test3(8013) = `build/261112-account/web`을 새 web(`index-C_I6HIQo.js`, 원본 `build/261113-login-autocomplete/web`)으로 Claude가 교체(재시작 없음, 옛 것 = `web.bak-1141`) · 집 서버 = 묶음 `build/home-update/261113-login-autocomplete`(web + web 전용 steps, 재시작 없음) **사용자 배포 끝**, 공개 `index-C_I6HIQo.js` 확인(nexus·direct) → `REF-home-deploy-updater.md` "11-13 로그인 자동완성 묶음"
- (2026-11-12) test3 worker 교체·알림 찰떡 빌드·알림 마감·계정 빌드·파트(계정) 마감 줄 → `history/current-archive-8.md`(11-23 내려보냄)
- (2026-11-07) 파트(공용 타일 틀) 마감 줄·test3/집 서버 11-07 빌드 줄 → `history/current-archive-7.md`(11-08 내려보냄)
- (2026-11-08) 파트(설정 두 겹) 마감·배포 줄 → `history/current-archive-7.md`(11-12 내려보냄)
- (2026-11-11) 미니맵 진행도·칼럼 흐름 마감·빌드 줄 + 11-12 푸터 배지 줄 → `history/current-archive-8.md`(11-12 내려보냄)
- **다음 파트** = `BACKLOG.md`에서 고름(사용자 예정 "타일 ESC로 닫기")
- master push 끝(2026-11-13 사용자, origin과 같음)
- **(2026-11-04) 집 서버 최신 배포 — 끝(14:33)** · supervisor·worker·web = updater 배포 #2 성공(빌드 `supervisor-url-261104` 잠김), updater = Nexus 디렉토리 타일에서 `setup.ps1` -> `UPDATER-FILES-261104` online. 남은 것 = `C:\Nexus\updater-new\` 삭제(사용자) → `REF-home-deploy-updater-setup.md` "11-04 최신 배포 계획"
- 11-04 빌드 스크립트·로컬 updater 시험(주소 순위·되돌리기) 마감 줄 + 11-03 파트(업데이트 app) 진행 블록 원문 → `history/current-archive-7.md`(11-05 내려보냄). 구현 지도: `REF-update-p1.md`~`-p4.md` · 설계 `REF-update-deploy.md` · 규칙 `REF-update-rules.md` · `REF-build-scripts.md`
- **(2026-11-02) 10-30 작업 점검·수정 마감** — `fix/member-drag-review` master 머지. 코드 항목 수정 + 사용자 실기기 확인 끝 → `REF-review-1030.md` · `history/review-1030.md`. 확인 스크립트 = `scripts/check/run.sh`
  - **아직 안 한 것**: 새 빌드로 색인 금지 배포(코드-6(색인 금지 미배포)) = 사용자. **(11-03 사용자) 파트(업데이트 app)가 끝난 뒤 한 번에 배포**(updater 마이그레이션 `00016`~ 함께). `cmd/*/env` 태그를 바꿔 빌드, 집 서버 묶음은 worker 포함. 8013·집 서버는 지금 옛 빌드(10-30 이후 수정 없음)
- (2026-10-30) 파트(내 장비·관리자 타일 이동) 마감 → `INDEX-member-drag.md`. 남은 것 = `openParent`가 자식 묶음 중간에 낄 수 있음(옛 동작, 안 고침)
- (2026-10-29) 파트(타일 끌기) 마감 → `INDEX-tile-drag.md`
- (2026-10-29) 파트(영상 Range) 마감 → `INDEX-video-view.md`
- **(2026-10-29 저녁) 집 서버 drag 묶음 배포 완료**(`build/home-update/nexus-drag.zip`, 태그 `DRAG-HOMESERVER-261029`) → `REF-home-deploy.md` "drag 배포 묶음"
- **(2026-10-29) 보드 `fa24-PID`(192.168.40.228) worker = `VIEWER_IMAGE-261028`** → `REF-build.md` "보드 worker 교체"
- 옛 CURRENT 줄 원문 → `history/current-archive-6.md`(11-02 내려보냄: 업데이트 app 10-30 설계 상태·11-02 재검토 중 줄), 그 전 = `-5`(10-29 파트 마감·떠 있는 포트 표·build 흔적), 그 전 = `-4`(10-27 ~ 10-28)·`-3`·`-2`·`-1`·`current-archive.md`
- **그다음 파트 후보** = `BACKLOG.md`(사용자 예정 "타일 ESC로 닫기")
- 파일 편집기·보기 타일·영상·타일 끌기·내 장비 다섯 파트 = 11-03 INDEX로 접음(`INDEX-file-view`·`-view-tile`·`-video-view`·`-tile-drag`·`-member-drag`)

## 운영 상태 (2026-11-02 확인)
- **개발 화면(11-08 확인 뒤 사용자 요청으로 끔)**: test1(8011) vite · test2(8012) dev supervisor 둘 다 꺼짐(11-08 잠깐 켰음), dev worker도 꺼져 있음. 개발 DB `nexus` 마이그레이션 `00019`까지. 다시 띄우는 법 → `REF-test-env.md` "환경"(test1 = `apps/frontend`에서 `VITE_API_URL=https://test2.falinux.com npm run dev`, test2 = `apps/core/cmd/supervisor`에서 `go run . -env dev.env`). test3(8013)는 켜져 있음
- **지금 떠 있는 것(11-06)**: 개발 test1(8011)·test2(8012)·worker `devtest-pc` = **11-06 사용자 요청으로 끔**(다시 띄우는 법 → `REF-test-env.md` "환경" 개발 화면 띄우기, 개발 DB에 계정 `devtest`·장비 `devtest-pc`·폴더 233 남음 — 비밀번호는 세션 스크래치라 사라짐, 다시 쓰려면 새 계정). 회사 PC Chrome = 11-05 Claude가 다시 켬. test3(8013) = supervisor **`build/261108-settings-account`**(태그 `SUPERVISOR-SETTINGS-ACCOUNT-261108`, 11-08 11:06 Claude가 그 폴더 `swap.sh`로 교체, 실패 시 `261107-tile-shell`로 되돌리게 함, 로그 = `build/261108-settings-account/supervisor.log`, `nexus_build` 마이그레이션 `00019`까지) · 직전 = `build/261107-tile-shell`(태그 `SUPERVISOR-TILE-SHELL-261107`, 11-07 21:48 교체) · 그 전 = `build/261106-socket-reconnect`(태그 `SUPERVISOR-SOCKET-RECONNECT-261106`, 11-06 20:58 사용자 요청으로 Claude가 교체 — 그 폴더 `swap.sh`로 옛 것 끄고 새 것 켬, 실패 시 `261105-board-close`로 되돌리게 함. `setsid`로 띄워 터미널 없음, 로그 = `build/261106-socket-reconnect/supervisor.log`, 다시 켜기 = `build`에서 `./261106-socket-reconnect/supervisor -env ../supervisor.env`. 직전 = `261105-board-close`(11-05 같은 방식)) · worker = `build/261104-files`(코드 변경 없음, 그대로)(DB `nexus_build` 마이그레이션 `00018`까지, 보관소 = `build/261104-files/update-store`). 보관 프로세스 하나(59860)는 실행 파일이 `build/261103_updater/worker` — 그 터미널을 닫기 전엔 지우지 말 것. 개발 DB `nexus` 마이그레이션 `00018`까지, 보관소 = `apps/core/cmd/supervisor/update-store`(git 제외). 5051·3001은 꺼져 있음. 옛 줄 원문 → `history/current-archive-7.md`
- **`build/`(11-24 추가)**: `261124-dropped/`(**지금 test3 supervisor** — 14:10 사용자가 터미널(pts/0)에서 다시 켬, 로그 = 그 터미널, `swap.sh`)·`261124-dropped_win/`·`home-update/261124-dropped/`(집 서버 묶음, 키 파일 없음). **test3 worker는 아직 `261123-email/worker`로 돎 → `261123-email/` 지우지 말 것**(INDEX-deploy "옛 빌드 폴더 정리"). test3 worker는 주소 1순위 = 집 서버라 집 서버에 붙어 있음
- **`build/`(11-23 추가)**: `261123-email/`(지금 test3 supervisor, `swap.sh`)·`261123-email_win/`·`home-update/261123-email/`(집 서버 묶음, 배포 끝, **`nexus-steps/mail.env`에 API 키** — 남에게 넘기지 말 것)·`supervisor.env.bak-261123`(메일 3줄 넣기 전, chmod 600). test3 worker = `261123-email/worker`(11-23 18:50 Claude가 `CLAUDE*` 빼고 setsid로 재시작, 로그 `build/worker-261123.log`(API 키 평문 줄 있음) → `history/build.md` "11-23". 보관 프로세스 38265는 옛 파일로 계속 돎)
- **`build/`(11-12 추가)**: `261112-notice/web`(알림 찰떡, web만 — test3 `261112-account/web`에 넣음, 옛 것 `web.bak-1714`)·`home-update/261112-notice/`(web 전용 steps, 배포 끝)·`261112-account/`(test3용, `swap.sh`)·`261112-account_win/`·`home-update/261112-account/`(집 서버 묶음)·`home-update/261112-account-check.sql`
- **`build/`(11-11 추가)**: `261111-column-flow/`·`261111-column-flow_win/` = **11-12 사용자가 지움**(test3 supervisor·worker는 지금 `261112-account`) · `home-update/261111-column-flow/`(집 서버 묶음, 배포 끝, `replace` 넣음) → `REF-home-deploy-updater-1105.md` "11-11 칼럼 흐름 묶음"
- **`build/`(11-08 추가)**: `261108-settings-account/`(지금 test3 supervisor)·`261108-settings-account_win/`·`home-update/261108-settings-account/`(집 서버 묶음, 배포 끝) / (11-07) `261107-tile-shell/`(지금 test3 supervisor)·`261107-tile-shell_win/`·`home-update/261107-tile-shell/`(집 서버 묶음, 배포 끝) / (11-06) `261106-socket-reconnect/`(지금 test3 supervisor)·`261105-board-close/`(직전, 되돌림 대상)·`261104-files/`(test3 worker)·`261103_updater/`(보관 프로세스 59860 실행 파일)·`*_win/`(집 서버용)·`home-update/`(집 서버 묶음, 최신 = `261106-socket-reconnect` 업로드 대기)·`supervisor.env`·`worker.env`·`worker-sqlite.db*`·`view-cache/`·`update-store/`
- **git**: master = (11-11) `feat/peek-nudge` 머지 · 작업 브랜치 `feat/column-flow`(커밋 전) / (11-08) `feat/settings-account`·`chore/deploy-261108`·`chore/vault-replace-rule`·`chore/home-261108` 머지 / (11-07) `refactor/tile-shell`·`chore/test3-261107`·`chore/home-261107`·`chore/vault-1107-end`·`chore/vault-index-update-app`·`chore/vault-index-deploy`·`chore/vault-1107-close` 머지(그 전 `fix/socket-reconnect` 11-06), **push = 사용자(아직)**. 머지 = `--no-ff`(MEMORY "git 머지"). 남은 로컬 브랜치 = `feat/*`·`fix/*` 여러 개(머지됨) · `refactor/socket`·`refactor/tile-kinds`. 커밋 제외 = `apps/core/cmd/irony/`(사용자 스크래치)·`cmd/worker/test.env`·user vault 전체. 커밋은 파트 단위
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

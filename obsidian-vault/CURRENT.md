# CURRENT

## 현재 날짜
2026-12-01

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

---

## ⚠️ 다음 세션 시작 시
- **(2026-12-01) 진행 중 파트(가칭 "React 탁자 프론트") — 서버 로직·계획 끝, 다음 세션 = 구현 착수(코드는 Claude가 씀). 코드 아직 손 안 댐**
  - **방향(확정)**: RR1(카드 방식 뜻 = 자유 배치 + 카메라) · RR2(React로 새로) · RR3(옛 것 그대로·새 것 따로 = 지금 supervisor + Vue는 얼려 두고 별도 supervisor + React, DB 따로, worker 그대로) · RR4(보드 유틸 = community 복사) · RR5(MUI) · RR6(배율 = 자유 확대·축소) · **RR7(새 supervisor = 복사: `cmd/desk`·DB `nexus_desk`, 다 되면 옛 supervisor·Vue 지움, 경계 규칙 = desk는 옛 supervisor 패키지 import 금지)** → `REF-react-rework.md`("옛 것 지우기")
  - **요구** → `REF-react-rework-wants.md`(원함-1(공유 구역) 구역-1~21 · 원함-2(카드 종류) · 원함-3(새 카드 자리와 이음선) · 원함-4(카드 약속)). 12-01 구역-19(닫으면 모두에게 닫힘)에 프로세스 카드 예외 표시
  - **시안** → `REF-react-rework-mock.md` · 링크 user vault `user/links.md`: 채택 = 시안 가(타일 그대로) v3 + 짧은 꺾쇠
  - **서버 로직(12-01 전부 확정)** → `REF-react-rework-server.md`: 서버-1(저장 단위) = 카드마다 행(`boards`·`zones`·`cards`, `nodes` 그대로, `tile_trees` 없음) · 서버-2(카드 종류 표) = 섞음(참조는 열, 화면 상태는 `state JSONB`), 터미널 카드는 process uid만 / `REF-react-rework-server-rules.md`: 서버-3(카드를 넣는 주체) = 자리는 서버 계산 · 서버-4(프로세스 카드 자리) = 실행한 카드 옆·계정마다 복사 없앰·**프로세스 카드만 각자 닫음**(주인에겐 옅은 테두리 + "N명이 아직 봄" + 모두에게서 치우기, 7일 자동 삭제) · 서버-5(공유 판정) = 카드로 판정 + 재공유 막음 · 서버-6(실시간 알림 범위) = 신호 + 다시 읽기
  - **계획(12-01 새로)** → `REF-react-rework-plan.md`: S0(desk 뼈대) -> S1(탁자 저장) -> S2(프로세스 카드)·S3(카드로 판정) -> S4(구역·방문자) / F0(프론트 뼈대) -> F1(공통 기반) -> F2(탁자·카드 틀) -> F3(터미널 카드)·F4(폴더·장비·이미지·영상 카드) -> F5(구역·방문자 화면)·F6(모바일 키보드)·F7(관리·업데이트·계정 화면) / M(옮기고 갈아타기). 모델 = 전역 4단계(12-01 전역 규칙), 대화 = Opus
  - **다음 할 것**: ① 사용자가 기본안(S0 먼저 -> F0·F1) / 빠른 진행안(S0과 F0·F1을 herdr 칸 2개로 동시에) 고름 ② 지시문 파일 작성(S0 = 복사할 것·뺄 파일 목록·경계 시험·dev env·포트·desk용 worker / F0·F1) -> 사용자 확인 -> herdr 칸 Sonnet xhigh(Opus 세션 유지, herdr 재사용 규칙대로) ③ **S1(탁자 저장) 들어가기 전에 Claude가 Fable 전환 요청**
  - **미정·답 대기(언제 정할지)**: 시안 미정 값(변 손잡이·평소 보임·최소 단위·Claude가 넣은 것) = F2 때 · 결정-E(위치 번호·단축키·닫은 뒤 active) = F2 때 · 영상 카드 "한 장" 범위 = F4 때 · 다음 시안(공유 구역·방문자·폰) + 구역-Q21(숨기기) = F5 전 · 구역-Q19(초대 링크와 계정)·Q20(초대 링크 세부) = S4 때 · 구역-Q18(지금 공유 옮기기) = M 때 · 결정-D(두 프론트 주소) = 배포 때 · S0 세부(desk 포트) = 지시문 쓸 때. 결정-A(배치 저장 위치)는 서버-1로, 결정-C(옮기는 순서)는 계획 표로 풀림
- **(2026-11-30) test3 = systemd 사용자 서비스로 옮김**(`nexus-supervisor`·`nexus-worker`, `build/CURR/` 링크 -> `261124-pin`, postgres15 `unless-stopped`). 확인 끝. 이 PC worker는 **집 서버에 붙여 쓰는 중(의도, 11-30 사용자)**. **열린 것**: `swap.sh` 고칠지 · 재부팅 시험 안 함 → `REF-test3-service.md`
- **(2026-11-27) 집 서버 Caddy에 `atcha.irony1090.app` -> `localhost:8012` 추가**(Nexus 아님, 인증서 발급 끝·뒤 서버 아직 안 떠서 502). 포트 8012는 미정 값 → `REF-home-direct.md` "도메인 추가 절차"
- **(2026-11-24) 파트(메일 서식 = 6자리 인증번호) — 마감·배포 끝**: master 머지(`feat/mail-pin`·`fix/mail-pin-text`). 시험 = `run.sh` 전체 + 실제 메일·폰 붙여넣기(사용자 확인). 배포 = 사용자가 test3(8013 = `build/261124-pin/supervisor`, `nexus_build` `00024`)·집 서버(`build/home-update/261124-pin`) 교체, 공개 `index-BlpYkplY.js` 확인(nexus·direct) · 집 서버 메일 수신 사용자 확인 → `REF-email-pin.md` · `REF-home-deploy-updater.md` "11-24 인증번호(PIN) 묶음"
- **(2026-11-24) 내려 둠(DROPPED) — 마감·test3 배포 끝**(`fix/dropped-process` 커밋·master `--no-ff` 머지): 옮겨 간·끊긴 worker의 강제 종료 = 이 supervisor DB 행만 DROPPED, 30초 안 재접속이면 강제 종료 이어 보냄, 시작 30초 뒤 훑기. 시험 `scripts/check/dropped/dropped.py`(run.sh 끝, run.sh 전체 통과) · 경합 1c 수정 전 90회 중 5 → 수정 후 70회 0. 시험 = herdr 탭 에이전트 `drop-test`(Sonnet, 11-24 끝나고 창 닫음). test3 = `build/261124-dropped`(node 241 행 DROPPED 확인) · 집 서버 묶음 `build/home-update/261124-dropped` = **사용자 배포 끝**, 공개 `index-Dzq3rzfK.js` 확인(nexus·direct) → `REF-process-kill.md` "내려 둠" · `REF-home-deploy-updater.md` "11-24 내려 둠(DROPPED) 묶음"
- (2026-11-23) 파트(이메일 인증·찾기) 마감·배포 줄 → `history/current-archive-8.md`(11-24 내려보냄)
- (2026-11-13) 로그인 자동완성 마감·web 빌드 줄 · (11-04) 집 서버 최신 배포 줄 · (10-29) 집 서버 drag 배포 줄 → `history/current-archive-8.md`(11-24 내려보냄)
- (2026-11-12) test3 worker 교체·알림 찰떡 빌드·알림 마감·계정 빌드·파트(계정) 마감 줄 → `history/current-archive-8.md`(11-23 내려보냄)
- (2026-11-07) 파트(공용 타일 틀) 마감 줄·test3/집 서버 11-07 빌드 줄 → `history/current-archive-7.md`(11-08 내려보냄)
- (2026-11-08) 파트(설정 두 겹) 마감·배포 줄 → `history/current-archive-7.md`(11-12 내려보냄)
- (2026-11-11) 미니맵 진행도·칼럼 흐름 마감·빌드 줄 + 11-12 푸터 배지 줄 → `history/current-archive-8.md`(11-12 내려보냄)
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만, 11-24)
- 11-04 빌드 스크립트·로컬 updater 시험(주소 순위·되돌리기) 마감 줄 + 11-03 파트(업데이트 app) 진행 블록 원문 → `history/current-archive-7.md`(11-05 내려보냄). 구현 지도: `REF-update-p1.md`~`-p4.md` · 설계 `REF-update-deploy.md` · 규칙 `REF-update-rules.md` · `REF-build-scripts.md`
- **(2026-11-02) 10-30 작업 점검·수정 마감** — `fix/member-drag-review` master 머지. 코드 항목 수정 + 사용자 실기기 확인 끝 → `REF-review-1030.md` · `history/review-1030.md`. 확인 스크립트 = `scripts/check/run.sh`
  - **아직 안 한 것**: 새 빌드로 색인 금지 배포(코드-6(색인 금지 미배포)) = 사용자. **(11-03 사용자) 파트(업데이트 app)가 끝난 뒤 한 번에 배포**(updater 마이그레이션 `00016`~ 함께). `cmd/*/env` 태그를 바꿔 빌드, 집 서버 묶음은 worker 포함. 8013·집 서버는 지금 옛 빌드(10-30 이후 수정 없음)
- (2026-10-30) 파트(내 장비·관리자 타일 이동) 마감 → `INDEX-member-drag.md`. 남은 것 = `openParent`가 자식 묶음 중간에 낄 수 있음(옛 동작, 안 고침)
- (2026-10-29) 파트(타일 끌기) 마감 → `INDEX-tile-drag.md`
- (2026-10-29) 파트(영상 Range) 마감 → `INDEX-video-view.md`
- **(2026-10-29) 보드 `fa24-PID`(192.168.40.228) worker = `VIEWER_IMAGE-261028`** → `REF-build.md` "보드 worker 교체"
- 옛 CURRENT 줄 원문 → `history/current-archive-6.md`(11-02 내려보냄: 업데이트 app 10-30 설계 상태·11-02 재검토 중 줄), 그 전 = `-5`(10-29 파트 마감·떠 있는 포트 표·build 흔적), 그 전 = `-4`(10-27 ~ 10-28)·`-3`·`-2`·`-1`·`current-archive.md`
- 파일 편집기·보기 타일·영상·타일 끌기·내 장비 다섯 파트 = 11-03 INDEX로 접음(`INDEX-file-view`·`-view-tile`·`-video-view`·`-tile-drag`·`-member-drag`)

## 운영 상태 (2026-11-02 확인)
- **개발 화면(11-08 확인 뒤 사용자 요청으로 끔)**: test1(8011) vite · test2(8012) dev supervisor 둘 다 꺼짐(11-08 잠깐 켰음), dev worker도 꺼져 있음. 개발 DB `nexus` 마이그레이션 `00019`까지. 다시 띄우는 법 → `REF-test-env.md` "환경"(test1 = `apps/frontend`에서 `VITE_API_URL=https://test2.falinux.com npm run dev`, test2 = `apps/core/cmd/supervisor`에서 `go run . -env dev.env`). test3(8013)는 켜져 있음
- 옛 운영 줄(11-06 "지금 떠 있는 것", `build/` 11-08·11-11·11-12 추가 줄) → `history/current-archive-8.md`(11-24 내려보냄). 주의는 남김: 보관 프로세스 59860 실행 파일 = `build/261103_updater`(그 터미널을 닫기 전엔 지우지 말 것) · test3 `build/261112-account/web.bak-*` 있음
- **`build/`(11-24 추가)**: `261124-pin/`(**지금 test3 supervisor**, 11-24 사용자 교체), 11-30부터 `CURR` 링크로 서비스 실행·`261124-pin_win/`·`home-update/261124-pin/`(집 서버 묶음, 키 파일 없음) · `261124-dropped/`(옛 test3 supervisor)·`261124-dropped_win/`·`home-update/261124-dropped/`. **test3 worker(pid 1550330)는 11-24 저녁 확인 때 `261124-dropped/worker`**(앞 기록 `261123-email`에서 바뀜), 보관 프로세스는 `261123-email`·`261124-dropped` 둘 다에서 돎 → **두 폴더 모두 지우지 말 것**(INDEX-deploy "옛 빌드 폴더 정리"). 8012는 11-24 현재 community 프로젝트 node가 씀(끄지 말 것)
- **`build/`(11-23 추가)**: `261123-email/`(옛 test3)·`261123-email_win/`·`home-update/261123-email/`(집 서버 묶음, 배포 끝, **`nexus-steps/mail.env`에 API 키** — 남에게 넘기지 말 것)·`supervisor.env.bak-261123`(메일 3줄 넣기 전, chmod 600). test3 worker를 `261123-email/worker`로 바꿈(11-23, 11-24 `261124-dropped/worker`로 또 바뀜; 11-23 18:50 Claude가 `CLAUDE*` 빼고 setsid로 재시작, 로그 `build/worker-261123.log`(API 키 평문 줄 있음) → `history/build.md` "11-23". 보관 프로세스 38265는 옛 파일로 계속 돎)
- **git**: master = (11-24) 인증번호 파트·배포 기록까지, origin과 같음(11-24 저녁 사용자 push). **파트 브랜치 `feat/react-desk`(12-01 사용자 요청으로 땀)**: 11-27~30 집 서버·test3 기록 커밋 + React 탁자 프론트 vault 커밋. push·master 머지 안 함(머지 = 파트 마감 때 `--no-ff`). 머지 = `--no-ff`. 커밋 제외 = `apps/core/cmd/irony/`(사용자 스크래치)·`cmd/worker/test.env`·user vault 전체. 커밋은 파트 단위. 옛 머지 목록·남은 로컬 브랜치 줄 → `history/current-archive-8.md`(11-24 내려보냄)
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

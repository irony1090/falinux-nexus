# CURRENT

## 세션 시작 시 먼저 할 것 (12-06 밤 마감 뒤, 작업E·작업H 머지 끝)
0. 작업I(핀치 깜빡임) 진단 결과를 확인·보고(아래 "하던 일" 첫 줄)
1. 열린 질문 Q7(dev 머지 뜻)을 짧게 다시 묻는다(12-06 밤 한 번 더 물었고 답 없음). 그다음은 사용자 지시를 기다린다 — 사용자 "다음 작업이 더 있어". 새 작업을 받으면 이해 조율부터, 계획 표에 난이도·모델·herdr 표시·빠른 진행안
2. vault `CURRENT.md`의 작업E 해시 줄(`09a7b2e`)과 이번 `/vault` 정리는 **커밋 전**(작업 트리) — 다음 파트 마감 커밋이나 vault 커밋 때 같이 넣는다(사용자에게 따로 커밋을 묻지 않음, 파트 단위 규칙)
3. 집 서버 묶음 **`build/home-update/261206-pinch`**(작업C~I 전부, `261206-userenv`를 대신함) = 사용자 배포 대기. "배포 했어" 하면 curl로 공개 `index.html`(nexus·direct)이 `index-rPW9d97r.js`인지 확인하고 `REF-home-deploy-updater.md` "12-06 밤 핀치 깜빡임 1차 묶음" 결과 줄 채움. 푸시 안 함(요청 때 `git push origin master master:refs/heads/dev`)
4. 대화 모델 = **Opus**(12-06 밤 마감 뒤 사용자가 Fable에서 Opus로 되돌림, 새 세션 기본도 Opus). 다음 작업이 최상 난이도면 시작 전에 Fable 전환을 먼저 요청

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q7(dev 머지 뜻) | "'dev 머지까지만'은 로컬 master 머지까지 하고 푸시·빌드·배포는 하지 않는다는 뜻으로 이해했습니다 … 원격 dev에 올리라는 뜻이었다면 말씀해 주세요" | 사용자가 "마감 dev 머지까지만"이라고 함. 로컬엔 `dev` 브랜치가 없고 원격 `dev`는 푸시 때 master와 같이 올리는 것이라 로컬 master `--no-ff` 머지만 함. 답에 따라 푸시(`git push origin master master:refs/heads/dev`)를 할지 갈림 | 로컬 머지만(지금 상태) 추천 — 푸시는 사용자 요청 때만이 규칙 | 메모리 `git_remote_push.md` · 머지 `09a7b2e` |

## 하던 일 / 다음 한 걸음 (12-06 밤)
- **작업I(핀치 중 이름표·디렉토리 카드·공유 구역 깜빡임, 12-06 밤 새 요청) — 진단 중**: 사용자 "집 서버는 두 손가락 핀치 때만 디렉토리 카드·카드 왼쪽 위 이름표가 엄청 깜빡, 터미널은 괜찮음 / test1은 공유 구역이 엄청 깜빡(구역 밖도), 터미널 안 깜빡". 집 서버 `261206-rootdev`엔 작업A(`f1038c9`)가 이미 들어 있음 = 업데이트 문제 아님. 의심 = 작업A의 배율 묶음(`uiS`) 밖인 `Table.tsx` `over={(s)=>...}`(`NameTags` `scale(1/s)`·`FAR` 0.5 경계에서 켜졌다 꺼짐 · `ZoneOver`). 진단 = herdr w7:p6 `tagdiag`(Sonnet xhigh, 지시문 scratchpad `tagflicker-diag.md`, 새 스크립트 `f3-tags.mjs`). **진단 끝(12-06 22시경)**: 래스터 큰 순 = 구역 몸 `ZoneUnder`(전체 화면 크기 `#root` 바탕 레이어에 합쳐짐) > 구역 이름표·손잡이 `ZoneOver`(`KEEP`이 `--board-s` 의존) > 이름표 `NameTags`(래스터는 작으나 배율 걸음마다 새 emotion 클래스) · 배경 점(폰 6/프레임, 따로) · MiniMap이 폰에서 숨겨져도 걸음마다 다시 그림(추정) · FAR 경계 영향 작음 · 디렉토리 카드·터미널 래스터 0(카드 깜빡임은 headless로 설명 못 함). 추천 T10 = 움직이는 동안 under·over 층에 `will-change: transform` + 이름표·구역 표 크기를 시작 배율로 묶음(묶음만·층만은 오히려 나쁨) -> 배경 점 뺀 래스터 폰 70~77%·PC 82% 줄. 대가 = 핀치 중 표가 월드와 같이 커졌다 작아짐, 멈춘 뒤 250ms 복귀. 2단계 T11 = 움직이는 동안 배경 점 숨김. 결과 `apps/frontend-react/scripts/check/out/f3-tags/`, 스크립트 `f3-tags.mjs`(새 파일, 커밋 전). 사용자 답(22시경): 1 Opus로 고침 · 2 배경 점 숨김(T11)도 같이 · 3 집 서버에 구역 넣어 보니 핀치 때 비슷하게 깜빡. **고침(Opus 직접, 브랜치 `fix/pinch-flicker`)**: `Board.tsx` `markMoving(zoom)` = under·over 층도 will-change, `under(us)`·`over(us)`·`--board-s` = 묶은 배율, 배율 바뀐 움직임이면 배경 점 `visibility:hidden` · `CameraTools.tsx` 이름표·미니맵 위치값 sx -> style. typecheck·vitest 311. 확인 시험 = herdr w7:p6 `tagfix`(Sonnet high, 지시문 scratchpad `tagflicker-fix-test.md`). **확인 시험 통과**(숫자 → `history/pinch-flicker.md`). 사용자 폰: 핀치 중 깜빡임 없어짐, **남은 문제 = 놓을 때 한 번(전체 화면) 깜빡** → `REF-pinch-flicker.md` "남은 문제"(안1~3, 열린 질문 2개). 사용자 "지금 작업한 것까진 배포, 내일 원인 파악 + 수정" -> 커밋·머지·빌드 `261206-pinch`·test3 교체·집 서버 묶음. **다음 날 = 안3(놓는 순간 측정)부터 조율** -> 커밋·머지 물음 + vault REF(`REF-pinch-flicker.md` 새로, 코드 주석이 가리킴)
- **12-06 저녁~밤 사용자 요청 4개 — 순서 확정(사용자 "이대로")**: 1 작업F(폰 키보드 다시 뜸) -> 2 작업G(터치로 터미널 안 끌기) -> 3 작업D(새 카드 자리 = 카메라 쪽) -> 4 작업E(선택 모드). 작업마다 브랜치·test1 확인 뒤 커밋·`--no-ff` 머지
  - 작업F 마감: 커밋 `bfb3e7b`·머지 `545092f` → `REF-mobile-viewport.md` 9절(키보드 닫힌 채 터치하면 터미널 포커스 blur, `kbFocus.ts`)
  - 작업G 마감: 커밋 `854e031`·머지 `4d7dc42` → `REF-term-touch.md` "작업G"(마우스 모드 앱에서 400ms 길게 누른 뒤 끌기 = 합성 마우스 끌기)
  - 작업D 마감: 커밋 `f63bdda`·머지 `89248db` → `REF-react-rework-s1.md` "자리 계산" 3번(부모 중심 -> 화면 가운데 선 위), 이력 `history/react-rework.md` 맨 끝
  - **작업E 마감 + 작업H(맞춤 여백 줄이기, 12-06 밤 추가 요청) 마감**: 브랜치 `feat/select-mode` 커밋 `8d6481a` -> master `--no-ff` 머지 `09a7b2e`, 푸시·빌드 안 함(이 줄은 커밋 전 — 다음 vault 커밋에 같이). 남긴 것 = `BACKLOG.md` 찾음-E3(끄는 표시 색)·낡은 시험 3건 → `REF-select-mode.md` · `REF-camera-mode.md` "맞춤 여백 줄이기 — 작업H". herdr 칸 w7:p6 = 시험 칸(끝, 쉬는 중)
- 개발 desk 8022 = **작업E 서버 코드로 재시작(12-06 20:39)**, desk worker 다시 붙음(로그 scratchpad `dev/desk-worker.log`). 8022 재시작 = PID로 desk와 부모 `go` 끄고 `cmd/desk`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/desk.log`
- **작업C 마감**: 브랜치 `feat/user-env` -> 커밋 `68ca40e` -> master `--no-ff` 머지 `e35d7d8`(사용자 test1 확인 뒤 "커밋 머지 배포까지"). 빌드 `build/261206-userenv`(test3) · `build/261206-userenv-win` · 묶음 `build/home-update/261206-userenv`(169개, 마이그레이션 00008은 desk 시작 때 goose 자동)
- 작업C 시안 = https://claude.ai/artifact/QNziEYSMwwoEp3b2xCApvj (작업E 시안을 만들 때 같은 방식 참고)
- 이전 마감(작업A·B) = `INDEX-desk-1205.md`

### 그 전 (12-05 낮)
- **마감(12-05)**: 카메라 모드(`d3ce868`·머지 `c75627f`) · 터미널 글꼴 고정(`fix/term-font` 머지 — 14px + Cousine 내장, 사용자 test1 PC·폰 확인) → `INDEX-desk-1205.md`. 다음 파트는 사용자가 정함(후보 = `BACKLOG.md`)
- 빌드 태그 = `cmd/desk/env` `DESK-PINCH-261206` · `cmd/worker/env` `WORKER-PINCH-261206`(다음 빌드 때 바꿀 것)
- 지금 코드 = `apps/core`(`cmd/desk` = supervisor · `cmd/worker` · `cmd/updater` · `cmd/deskmove`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [desk worker frontend-react updater deskmove] [--os windows]`(대상 생략 = desk worker frontend-react) → `REF-build-scripts.md`
- **git**: GitHub master·dev = 12-06 push(`06fa1f5` = 작업A·B 머지 + vault 배포 기록 머지까지), 태그 `desk-261204`(= `3e7df26`). 원격 = ssh + `id_irony1090`(저장소 `core.sshCommand`, 메모리 `git_remote_push`). 푸시는 요청 때만, 할 때는 master·dev 둘 다
- **지금 떠 있는 것**: test3 8013 = `nexus-desk` 서비스(DB `nexus_build_desk`, 빌드 **`build/261206-pinch` = master `fa94101`, 12-06 23:21 교체**, goose v8) · 옛 `nexus-supervisor` = disabled·꺼짐(DB `nexus_build` 보관) · `nexus-worker`(이 PC) = `261206-pinch/worker`(12-06 23:21 재시작, `261206-userenv/worker`도 그 전에 연 터미널이 쓸 수 있으니 지우기 전 `/proc/<pid>/exe` 확인), 집 서버 `wss://nexus.irony1090.app`에 붙음 · 옛 `261124-pin/worker`는 보관 터미널 4개가 아직 씀(지우지 말 것, `261204-desk`도 22:09 뒤 연 터미널이 쓸 수 있으니 지우기 전 `/proc/<pid>/exe` 확인) · 집 서버 = desk **`261206-rootdev` 묶음(12-06 배포 끝)**(공개 해시 `index-qChWG_Dd.js` 확인), 다음 = `261206-userenv` 묶음(사용자 배포 대기) · `261206-rootdev/worker`도 16:25 전에 연 터미널이 쓸 수 있으니 지우기 전 `/proc/<pid>/exe` 확인 · `261205-camfont/worker`도 12-06 전에 연 터미널이 쓸 수 있으니 지우기 전 `/proc/<pid>/exe` 확인 · 개발 desk 8022 · test1 vite 8011(22:40경 꺼져 있어 다시 띄움, 로그 scratchpad `dev/vite-8011.log`). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/desk/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음
- **herdr 칸**: w7:p6 = 작업E·H 시험 칸(서버 Opus -> 시험 Sonnet xhigh -> 시험 Sonnet high, 끝나서 쉬는 중, 매번 `/exit` 뒤 새로 켬). 옛 w7:p4·p5는 없음. 다시 쓰기 전 free space 확인 또는 새로 켬(지시문 파일 경로를 프롬프트로)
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

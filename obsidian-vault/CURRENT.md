# CURRENT

## 세션 시작 시 먼저 할 것 (12-07 오후 — 작업J 커밋 끝, 작업O 시험 끝·사용자 PC 확인 대기)
1. **작업J(키보드 카메라 카드별 기억) = 커밋 `9c88b38`·머지 `a7b4acc`(push 안 함)** → `REF-kb-cam-memo.md`. 세션 모델 Opus로 돌아옴. 사용자가 "마감하기 전에 기능 한 가지 더" = **작업O(화면 글자 등록)** → `REF-cam-spots.md`. **12-07 구현 끝(브랜치 `feat/cam-spots`, 커밋 전), 시험 칸 w7:p7(Sonnet xhigh, 지시문 scratchpad `agentO-test.md`)이 `f11-spots.mjs` 작성 -> 실행 끝: f11 175/177(O9 시험 잘못 고쳐 19/19) · f10 145/145 · f6-gesture G,K 148/148**
   - OQ11(모드를 끝낸 키) = 사용자 "안(B)" -> 막고 모드만 끝(Ctrl+Alt는 예외) -> `SPOT_STEPS=O4,O7` 69/69. **사용자 PC 확인(test1) 중**: 찾음-O1(한글 Shift) = 한글 상태에서 Shift 길게 + 글자 = 선택 모드가 켜짐(영어·Ctrl은 막힘). 콘솔 기록으로 원인 확정 = 한글 조합 중엔 글자 keydown이 안 옴(keyup·compositionstart·input만, isComposing true) -> 취소가 keydown에만 걸려 있었음. 사용자 "그렇게 고쳐줘" -> `keyHold.ts` 누르는 동안 compositionstart·input·다른 키 keyup도 취소(Alt used 중은 제외) + 단위 시험 2 -> vitest 334·typecheck 통과 · 시험 칸(w7:p7이 닫혀 있어 새 칸 **w7:p9** Sonnet xhigh, 지시문 `agentO-step3.md`) O3·O12에 한글 조합 흉내 3항목 -> `SPOT_STEPS=O1,O3,O12` 70/70 · f10 K 42/42. **사용자 PC 다시 확인 기다림** (12-07 16:2x 자동 모드 권한 검사가 API 529 과부하로 한동안 판정 못 함 = Bash 막힘, 사용자가 `!`로 실행) -> 확인되면 커밋(`feat/cam-spots` + `--no-ff`) -> 마감 정리(MEMORY 접기)
   - 요청: Ctrl+Alt+숫자(카드 이동)처럼 Ctrl+Alt+알파벳 = 등록해 둔 화면(위치+배율)으로 이동. 등록 = Ctrl 길게 누르기(화면 등록 모드)에서 글자, 브라우저 저장
   - OQ1(등록 방법)~OQ7(적용 범위) = 사용자 "추천대로": Ctrl 0.8초 게이지 -> 등록 모드 알약(등록된 글자 표시) -> 글자 = 저장 · 가운데 지점(탁자 좌표)+배율 · 이 브라우저·탁자별(`/`·`/b/:hash`) · A~Z(`e.code`) · 짧게 부드럽게, 선택 그대로 · 저장·빈 글자 알림, 덮어쓰기 그냥 · Table만, PC만(폰은 BACKLOG), 단축키 끈 터미널 안 받음
   - 사용자 걱정: "터미널 포커스면 Shift 길게(선택 모드)가 안 바뀜, Ctrl도 그럴까" = 찾음-E1(입력칸 Shift, `CameraTools.tsx` `TYPING`)로 일부러 막은 것. 물은 것: OQ8(입력 중 길게 누르기) = 입력칸·터미널이면 게이지 다 찬 뒤 **떼는 순간** 전환(그 사이 다른 키 = 취소, 키는 원래대로), Shift도 같이 고칠지 · OQ9(터미널 Ctrl+Alt+글자) = 등록된 글자만 탁자로(`keysOff.ts` `isDeskKey`), 나머지는 터미널로
   - 답: OQ8 = 추천대로(Shift도 같이) · OQ9 = 등록된 글자만 탁자로 + 사용자 "등록을 취소할 수 있는 행동도 필요" -> OQ10(등록 지우기) 물음: 등록 모드에서 Delete -> 지우기 모드 -> 글자 + 알약 글자 칩 × 클릭(추천 둘 다)
2. 사용자 폰 확인(12-07 test1): 기억 유지 "잘돼" · 머리 띠 한 번 눌러도 키보드 유지 + 두 번 누르기 됨(JQ5 안 A) · 지운 뒤 닫았다 열어도 자동 맞춤
3. 바뀐 파일(커밋됨): `apps/frontend-react/src/{feature/desk/kbCamMemo.ts(+test),board/view/Board.tsx,pages/Table.tsx,feature/desk/component/CardFrame.tsx}` · 시험 새 `scripts/check/f6-memo.mjs` + `f6-keyboard.mjs`(묶음 등록)·`f6-float.mjs`(머리 띠 두 번 기대) · vault(`REF-kb-cam-memo.md`·`history/kb-cam-memo.md`)
4. 마감 때 할 것: MEMORY가 10k자를 조금 넘음 -> 12-07 마감 파트(작업I·작업K·L·M·N·작업J)를 `INDEX-desk-1207.md`로 접기(파트 구분은 사용자 확인)
5. 개발 worker(8022용) = **12-07 16:12 다시 띄움**(사용자 요청, 작업O PC 확인용, `cmd/worker` `go run . -env desk.env`, 로그 scratchpad `dev/worker-8022.log`, `go` 2388060 · `worker` 2388191). 확인 끝나면 PID로 끔. 작업K·L·M·N = 마감(`a39042b` → `REF-desk-1207.md`)

## 다음 작업 — 작업J (12-07 조율 끝)
| 작업 | 사용자 요청 | 조율 답 |
|---|---|---|
| 작업J(키보드 카메라 카드별 기억) | "모바일에서 가상 키보드를 띄운 채 화면 이동/배율 조정해 맞춰 둔 상태를 카드별로 기억해서, 그 카드로 다시 키보드를 띄우면 그 위치로" | 지금 = 키보드 열림 시 카드 전체 자동 맞춤(최대 200%), 닫히면 열기 전 카메라로(`REF-react-rework-f6.md` 맞춤 줄). JQ1(기억하는 곳) = **이 브라우저만** · JQ2(카드가 움직이면) = **카드 기준 상대 위치로 따라감, 카드 크기가 바뀌면 기억 지우고 자동 맞춤** · JQ3(기억 지우기) = **키보드 열린 채 머리 띠 두 번 누르기(맞춤)가 기억도 지움** · JQ4(대상 카드) = **키보드가 뜨는 모든 카드 입력칸(경로 입력 등)으로 통일** · 닫힐 때 열기 전 카메라로 돌아가는 것은 그대로 |

- 12-07 추가 조율(사용자 "추천대로"): 조율 2(화면 폭) = 기억에 화면 폭도 저장, **폭 다르면 기억 안 쓰고 자동 맞춤**(지우지 않음) · 조율 3(키보드 열린 채 머리 띠 두 번) = **기억 지움 + 키보드 자동 맞춤**, 닫힐 때 열기 전 카메라로 돌아가는 것 유지(지금은 `restoreCam`이 `kb.saved`를 지움) · 큰 화면(폭 600 이상)·띄우기 방식 = 기억 적용 안 함(지금도 카메라 안 움직임)
- **작업J 조사 메모**: 맞춤 = `board/view/Board.tsx` N7(`watchKeyboard` 507줄 근처·`fitInput`·`boardInput`, `kb` ref의 `saved`·`fit`, 사용자가 움직이면 `kb.fit` 지움 = `pan` 942줄 근처) · 사용처가 카메라를 정함 = `keyboardFit` 속성(`Table.tsx` -> `kbFit.ts` `containCam`, 터미널만·`null` = 안 움직임) · 머리 띠 두 번 = `Table.tsx` `onDoubleTap` -> `CameraTools.tsx` `fitWidthOn` -> `restoreCam` · 작업K가 더한 `keepKeyboardCam`(모드 들어갈 때). 설계 안(12-07 계획 때): 보드는 공용이라 "닫힐 때 이번에 사용자가 움직였으면 그 카메라를 알림" 콜백만 더하고, 기억(카드 id -> 배율·카드 기준 위치·카드 크기·화면 폭, userPrefs)은 Table, 적용은 `keyboardFit`이 돌려줌

## 12-07 끝낸 것 (마감: 커밋 `36e1588`·머지 `a39042b`, push 안 함) → `REF-desk-1207.md` · `history/desk-1207.md`
- 작업K(모드 들어가면 포커스 해제) · 작업L(구역 포커스 버튼 여백) · 작업M(구역 크기 라벨) · 작업N(구역 칸 맞춘 카드끼리 자리 바꾸기, 서버 `POST /cards/:id/swap` 포함)
- 바뀐 파일(커밋됨): `apps/core/cmd/desk/router/{card,board}.go` · `apps/frontend-react/src/{board/core/sizeTag.ts(+test),board/view/Board.tsx,board/index.ts,feature/desk/deskMode.ts,feature/desk/component/CameraTools.tsx,feature/desk/api/desk.api.ts,feature/desk/zone/{zone.store.ts,ZoneLayer.tsx,zoneCam.ts,zoneCam.test.ts},pages/Table.tsx}` · 시험 `scripts/check/desk/zones.py` · `apps/frontend-react/scripts/check/{f2-desk,f5-zones,f6-cam,f6-gesture,f6-float,f6-etc}.mjs` + 새 `f5-size.mjs`·`f5-swap.mjs` · vault

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 12-07 사용자 "추천대로"(측정 뒤 정함). 측정 결과 이름표 래스터는 작아 깜빡임과 무관 = 취향 문제. 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

## 하던 일 / 다음 한 걸음 (12-07)
- **작업I(폰 핀치·카메라 깜빡임) 마감(12-07)**: 1차(12-06, `fa94101`, 집 서버 배포 끝) + 2차(12-07, 커밋 `79b5de4`·머지 `e3956e5` = 세 층 늘 레이어 + 점 서서히, 사용자 폰 "안 깜빡여"·"글자 선명해") · 빌드 `261207-pinchrel` · test3 교체 끝 · 집 서버 배포 끝(12-07) → `REF-pinch-flicker.md`·`history/pinch-flicker.md`. 2차 진행 줄 원문 → `history/current-archive-12.md` "12-07 내려보냄"
- 개발 desk 8022 = **12-07 11:5x 작업N 서버 코드로 재시작**(11:10엔 꺼져 있어 test1 로그인 안 됨 -> 띄움), desk worker는 안 붙어 있음(터미널 확인 때 필요, 시험 칸이 쓸 땐 직접 띄우고 끔). 8022 재시작 = PID로 desk와 부모 `go` 끄고 `cmd/desk`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/desk.log`
- 12-06 마감한 작업C·D·E·F·G·H 줄(커밋·머지 해시, REF 포인터) → `history/current-archive-12.md` / 파트 색인 `INDEX-desk-1205.md`·`REF-select-mode.md`

### 그 전 (12-05 낮)
- **마감(12-05)**: 카메라 모드(`d3ce868`·머지 `c75627f`) · 터미널 글꼴 고정(`fix/term-font` 머지 — 14px + Cousine 내장, 사용자 test1 PC·폰 확인) → `INDEX-desk-1205.md`. 다음 파트는 사용자가 정함(후보 = `BACKLOG.md`)
- 빌드 태그 = `cmd/desk/env` `DESK-PINCHREL-261207` · `cmd/worker/env` `WORKER-PINCHREL-261207`(다음 빌드 때 바꿀 것)
- 지금 코드 = `apps/core`(`cmd/desk` = supervisor · `cmd/worker` · `cmd/updater` · `cmd/deskmove`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [desk worker frontend-react updater deskmove] [--os windows]`(대상 생략 = desk worker frontend-react) → `REF-build-scripts.md`
- **git**: GitHub master·dev = 12-06 push(`06fa1f5` = 작업A·B 머지 + vault 배포 기록 머지까지), 태그 `desk-261204`(= `3e7df26`). 원격 = ssh + `id_irony1090`(저장소 `core.sshCommand`, 메모리 `git_remote_push`). 푸시는 요청 때만, 할 때는 master·dev 둘 다
- **지금 떠 있는 것**: test3 8013 = `nexus-desk` 서비스(DB `nexus_build_desk`, 빌드 **`build/261207-pinchrel` = master `e3956e5`, 12-07 교체**, goose v8) · 옛 `nexus-supervisor` = disabled·꺼짐(DB `nexus_build` 보관) · `nexus-worker`(이 PC) = `261207-pinchrel/worker`(12-07 재시작, `261206-pinch/worker`· `261206-userenv/worker`도 그 전에 연 터미널이 쓸 수 있으니 지우기 전 `/proc/<pid>/exe` 확인), 집 서버 `wss://nexus.irony1090.app`에 붙음 · 옛 `261124-pin/worker`는 보관 터미널 4개가 아직 씀(지우지 말 것, `261204-desk`도 22:09 뒤 연 터미널이 쓸 수 있으니 지우기 전 `/proc/<pid>/exe` 확인) · 집 서버 = desk **`261207-pinchrel` 묶음(12-07 배포 끝)**(공개 해시 `index-CgY7anWq.js` 확인) · `261206-rootdev/worker`도 16:25 전에 연 터미널이 쓸 수 있으니 지우기 전 `/proc/<pid>/exe` 확인 · `261205-camfont/worker`도 12-06 전에 연 터미널이 쓸 수 있으니 지우기 전 `/proc/<pid>/exe` 확인 · 개발 desk 8022 · test1 vite 8011(22:40경 꺼져 있어 다시 띄움, 로그 scratchpad `dev/vite-8011.log`). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/desk/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음
- **herdr 칸**: w7:p7 = 시험 칸(12-07 오후 작업J 시험으로 새로 켬 Sonnet xhigh, 끝나서 쉬는 중) · w7:p8(작업N 서버 Opus 칸)은 닫힘. 옛 w7:p6 없음. 다시 쓰기 전 free space 확인 또는 `/exit` 뒤 새로 켬(지시문 파일 경로를 프롬프트로)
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

# REF — React 탁자 프론트: F7(관리·업데이트·계정 화면) 약속·계획

> → `REF-react-rework-plan.md`(단계) · `REF-react-rework-front.md`(F2 탁자·카드 틀) · `REF-react-rework-inventory.md`("관리·업데이트 타일") · `REF-member-ui.md`·`REF-update-deploy.md`(옛 Vue 관리 판·업데이트 app, 옮길 원본) / → `history/react-rework-admin.md` · `CURRENT.md`
> 2026-12-03 밤 조율 시작(Opus). 상태 = **F7-1 ~ F7-5 끝(시험 448/448, 커밋 전) · F7-6(실기기) 통과(12-03 밤 사용자 "1~8번 확인 다했어") · 설정 항목(F7-7 후보) 조율 중**

## 사용자 요청 (12-03 밤)
- "다음 단계도 탁자 + 카드 형태면 좋겠는데" -> 옛 Vue 관리 판(칼럼 흐름 타일, `/devices`·`/admin`·`/updater`)을 탁자 + 카드로

## 물음과 답
| 번호(이름) | 물음 | 답 |
|---|---|---|
| F7-Q1(관리 카드 자리) | 관리 전용 탁자 / 일반 탁자 위에 섞기 | **가) 관리 전용 탁자**: 주소 그대로, 화면만 탁자 + 카드, 일반 탁자와 안 섞임(구역·방문자 권한과 안 엮임) |
| F7-Q2(배치 저장) | 이 브라우저 / 서버 | **주소에 저장**(사용자 "주소에 저장할 수 있으면 좋겠어", 옛 Vue `?t=`처럼). 서버 표 새로 안 만듦 |
| F7-Q3(카드 단위) | 옛 타일 하나 = 카드 하나? | **그대로** |

## 옛 Vue 구조 (12-03 조사)
- `MemberPage`(`feature/member`, 페이지 셋 공용) = 왼쪽 목록(`MemberList`: 탭 users·devices·commons, 필터·검색·쪽) + 상세 타일 판. 페이지별 탭 `PAGE_TABS`: admin = users·devices / mine = devices / updater = devices·commons
- 타일 키(`memberGrid.util.ts`): `m<id>` = 회원, `<메인키>` = 장비, `new` = 새 장비. 주소 = `encodeTiles` `key*WxH^parent`(쉼표로 이음). updater는 같은 틀에 다른 키(`UpdTileView`: 빌드·공용·장비·파일·실행·단계·글·시험)
- 줄 수: `feature/member` 약 2,000 · `feature/updater` 약 1,900 (합 약 4,100, 스토어 포함)
- desk 서버에는 관리·updater API가 이미 있음(`cmd/supervisor/router` `admin.go`·`device*.go`·`update*.go`·`updater*.go`·`account.go`, S0에서 복사). React에는 `feature/user/api/account.api.ts`(닉네임·비밀번호·로그인 기기)만 있고 관리·updater API 파일은 없음

## 계획 (12-03 밤 사용자 확인 = "질문에는 모두 추천대로. 빠른안으로 진행해줘")
| 단계 | 내용 | 난이도(근거) | 추천 모델 | 직접/에이전트 |
|---|---|---|---|---|
| F7-1(관리 탁자 틀) | 주소에 저장하는 탁자(카드 목록 = `?t=`, 카메라 = `?cam=`) · F2 카드 틀·이음선·자리 규칙 다시 씀 · 목록 카드 · 페이지 셋 껍데기 · 칸들이 쓸 카드 계약(키·본문 props) | 상(F2 패턴은 있으나 주소 형식·저장 없는 탁자를 새로 정함, 세 페이지 공용) | Opus (직접) | 직접: 탁자 코드 맥락을 쥐고 있고 칸들의 계약을 정함 |
| F7-2(내 장비·관리자 카드) | 목록·회원·장비·새 장비·장비 옮기기 창 등 옮김 + 관리 API 파일 | 중(원본 있음, 약 2,000줄) | Sonnet xhigh (herdr 칸) | 에이전트: 양 많은 옮기기 |
| F7-3(업데이트 카드) | updater 타일 8종·배포 창·zip 메뉴 + updater API 파일 | 중(원본 있음, 약 1,900줄) | Sonnet xhigh (herdr 칸) | 에이전트 |
| F7-4(계정 창) | 닉네임·비밀번호·로그인 기기 창 + 아래 메뉴에서 열기 | 하(약 100줄, API 있음) | F7-2 칸이 같이 | 에이전트 |
| F7-5(시험) | 새 `f7-admin.mjs`(주소 복원·카드 열고 닫기·권한·폰) | 중 | 작성 Sonnet xhigh / 실행 Sonnet high (herdr 칸) | 에이전트 |
| F7-6(실기기) | test1에서 폰 확인 | - | 사용자 | 직접 + 사용자 |
- 빠른 진행안: F7-1에서 계약을 정한 뒤 F7-2·F7-3을 칸 둘로 동시에(기본안 = 한 칸이 차례로). 약 1.7배 빠름, 토큰은 거의 같음, 합칠 때 볼 것 = 공용 부품 중복·계약 어긴 곳
- 남은 물음 답(12-03 밤, 모두 추천대로): **F7-Q4(목록 카드)** = 옛 왼쪽 목록(탭·검색·쪽)을 닫을 수 없는 목록 카드 하나로 · **F7-Q5(계정 화면)** = 창(일반 탁자 아래 메뉴에서도 엶) · **F7-Q6(새 카드 자리)** = 일반 탁자의 자리 규칙 그대로(목록에서 연 카드 = 목록 카드 옆 빈 자리, 카드 안에서 연 카드 = 그 카드 옆 + 이음선)

## F7-1(관리 탁자 틀) 구현 (12-03 밤, Opus 직접)
| 파일 | 내용 |
|---|---|
| `src/feature/admin/spec.ts` | 페이지 약속 `AdminSpec`(page·title·`keyOk`·`kindOf`·`Card`) · 종류 `AdminKind`(아이콘·색·`def`·`min`) · `AdminCardProps` · `LIST_KEY = 'list'` |
| `src/feature/admin/adminUrl.ts`(+ 시험) | 주소 `?t=` = `키@x_y_w_h[@부모키]`를 쉼표로, 키는 `encodeURIComponent`. 순서 = 쌓인 순서(뒤가 위). 잘못된 조각·같은 키·검사에 걸린 키는 버리고 최소 크기로 올림 |
| `src/feature/admin/adminDesk.ts` | 카드 안에서 `useAdminDesk()`: `open(key, from?)`(이미 있으면 그 카드로 + 맨 위, 없으면 연 곳 옆 자리 + 이음선, from 없으면 목록 카드) · `close`(자식의 연 곳 = 닫은 카드의 연 곳, 서버 탁자와 같음) · `reveal` · `replace(옛 키, 새 키)` · `has` · `cards` |
| `src/feature/admin/AdminDesk.tsx` | 보드(서버 탁자와 같은 모양·격자 16·꺾쇠 이음선·가장자리 크기) + 축소 지도·배율 알약 + 아래 왼쪽 "페이지 알약"(탁자로·내 장비·관리자·업데이트) + 계정 알약. 머리 띠 두 번 = 가로 맞춤, Ctrl+Alt+화살표, 바탕 길게 = 전체 보기. 목록 카드는 주소에 없어도 늘 (0,0)에 |
| `src/feature/admin/AdminFrame.tsx` | 카드 틀 = `FrameShell`(서버 카드 `CardFrame`에서 바깥 모양만 뗌) |
| `src/feature/admin/adminLinks.ts` | 관리 페이지 이동 줄(관리자 권한이면 관리자·업데이트 더함) |
| `src/feature/desk/place.ts`(+ 시험) | 서버 `place.go` 자리 계산을 그대로 옮김 |
| `src/app/authRoute.ts` · `router.tsx` · `pages/AdminPages.tsx` | `/devices` = 회원(손님 아님) · `/admin`·`/updater` = 관리자 권한(`perms`에 `admin`), 아니면 `/`로 |
| `DeskFooter.tsx` | 계정 알약 메뉴에 "계정"(계정 창) · 관리 페이지 줄 · (탁자 밖이면) 탁자로. `CornerPill` 공개 |
| `user/store/accountUi.store.ts` · `user/component/AccountDialog.tsx`(자리표시) | 계정 창 열림, `RootLayout`에 붙임(회원만) |
| `CameraTools.tsx` | 축소 지도·배율 알약이 `MapCard`(종류 색 또는 `color`)를 받음 |
| `member/memberSpec.tsx` · `updater/updSpec.tsx` | 자리표시(칸이 채움) |
- 확인: tsc 0 · vitest 212(새 `place` 4·`adminUrl` 2) · headless(scratchpad `f7/smoke.mjs`) 목록 카드·주소 쓰기·주소로 카드 셋 복원·닫으면 자식 이음선이 목록으로·계정 메뉴·`/admin`·`/updater` 열림 = ALL OK, 콘솔 오류 없음
- 칸 둘 띄움(빠른 진행안): `f7-member`(w7:p2, Sonnet xhigh) = F7-2 + F7-4 / `f7-updater`(w7:p3, Sonnet xhigh) = F7-3. 지시문 scratchpad `f7-agents/common.md`·`f7-member.md`·`f7-updater.md`
- 안 옮김(옛 Vue에 있던 것): 끌어서 순서 바꾸기·페이지 점·크기 카드(탁자가 대신함) · 옛 설정 창의 다른 설정 항목(앱 단축키 끄기 등)은 F7 범위 밖 — 칸 보고 뒤 남은 것을 정리

## F7-2·F7-3·F7-4 결과 (12-03 밤, 칸 `f7-member`·`f7-updater`, Sonnet xhigh)
- `f7-member`: `src/feature/member/**`(목록·회원·장비·장비 등록 카드, 장비 옮기기·계정 수정 창, API·쿼리·키 규칙 + 시험 3) + `user/component/AccountDialog.tsx`(닉네임·이메일 인증번호·비밀번호·로그인 기기·모든 기기 로그아웃). headless 내 장비 37/37 · 관리자 36/36 · 계정 창 17/17
- `f7-updater`: `src/feature/updater/**`(목록 + 카드 8종 + 배포 창·zip 메뉴·이름 입력, 훅·유틸 + 시험, 약 3,400줄). 배포·되돌리기·실행은 확인 창까지만(응답을 시험 브라우저에서 지어내 화면만 봄)
- **둘이 같이 찾은 틀 버그(Claude가 합치며 고침)**: 맨 위가 아닌 카드의 마우스 첫 클릭이 사라짐 — `onPick` -> 카드 배열 순서가 바뀌어 pointerdown과 click 사이에 DOM이 옮겨짐. `AdminDesk.tsx` `items`를 키 순서로 고정(쌓임은 z만). 칸의 재현 스크립트(`f7-agents/member/repro.mjs`) 통과
- Claude가 정함: 회원 카드 처음 높이 528(옛 1칸 432면 장비 줄이 안 보임, 칸 권고)
- 칸들이 정한 것·다른 점: 목록의 탭·검색·필터·쪽 = 내 장비·관리자는 이 브라우저(페이지별), 업데이트는 새로고침하면 기본값(옛 Vue는 주소) — 둘이 다름 · supervisor 주소 변경 버튼 = 목록 카드 머리 띠 · 업데이트 글 편집 = textarea(React에 CodeMirror 없음: 문법 색·줄 번호·찾기·괄호 짝 빠짐) · steps.json·Script 닫기 = 저장 안 했으면 확인 · 경로 조각 없앰(이음선)
- 남은 것(작음): 폰에서 새로 연 카드 오른쪽 끝이 몇 px 잘림(틀 reveal) · 공용으로 합칠 후보(이름 입력 창·검색칸·쪽 넘김·`parts`) · 옛 설정 창 "메뉴 줄 위치"·앱 단축키 끄기 안 옮김 · headless 로그인 세션 행이 개발 DB에 수십 개(30일 뒤 정리)
- 합친 뒤 확인: tsc 0 · vitest 236
- F7-5(시험) = 칸 `f7-test`(w7:p2, Sonnet xhigh), 지시문 scratchpad `f7-agents/f7-test.md`, 새 `scripts/check/f7-admin.mjs`(격리 환경, 묶음 frame·mine·admin·account·updater·phone) + `f2-desk` 다시

## F7-5(시험) 결과 (12-03 밤, 칸 `f7-test` Sonnet xhigh)
- 새 시험 `apps/frontend-react/scripts/check/f7-admin.mjs`(실행기) + `f7-lib`·`f7-frame`·`f7-member`(mine·admin)·`f7-account`·`f7-updater`·`f7-phone`.mjs. 격리 환경(5051·5062), 약 5분, env `ONLY`·`KEEP`·`SHOTS`·`SUPERVISOR_BIN`·`WORKER_BIN`, 스크린샷 `scripts/check/out/f7/`
- **447 중 통과 445 · 실패 2**(frame 103/101 · mine 62 · admin 53 · account 41 · updater 145 · phone 38 · 오류·정리 5). `f2-desk` 217/217. 제외한 콘솔 오류 = 시험이 일부러 낸 404·409·400·422
- **찾은 것 시험-F7-1(관리 탁자 크기 조절 안 됨)**: 꼭짓점·변 끌기 2건 실패. `AdminDesk.tsx`가 `canResize`를 안 넘김(보드는 `canResize`가 있어야 손잡이를 만듦, 서버 탁자 `Table.tsx`는 넘김). 고칠 것 = `canResize={() => true}` 한 줄(칸이 시험 브라우저에서만 넣어 보고 맞음 확인). 고친 뒤 `ONLY=frame` 다시
- 실패 아님·참고: 폰에서 새로 연 카드 오른쪽 약 4px 화면 밖(서버 탁자 `nav.ts` 같은 규칙) · 업데이트 파일 변경은 서버 알림이 없어 다른 탭 변경은 다음 조회 때 감지(옛 것과 같음) · 다른 곳에서 회원을 지우면 열린 회원 카드가 바로 안 닫힐 수 있음(실측 안 함)
- 헤드리스로 못 본 것: 실기기·가상 키보드, 접속한 실제 updater(배포·되돌리기·실행 요청 0건), 탐색기 폴더 끌어 놓기, 장비 주소 바로 옮기기
- **고침(12-03 밤, 사용자 "진행" = 추천대로)**: 시험-F7-1 = `AdminDesk.tsx` `canResize={() => true}`(Opus 직접). 칸 `f7-rerun`(Sonnet high) `ONLY=frame` = **104/104**(지난 실패 2 + 최소 크기 1 통과). F7 시험 마지막 상태 = 448 중 448

## F7-7(설정·계정 창 보강)
→ `REF-react-rework-f7-7.md`(조율·구현·시험·고침, 12-03 밤 ~ 12-04)

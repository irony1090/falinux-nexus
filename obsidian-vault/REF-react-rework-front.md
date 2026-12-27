# REF — React 탁자 프론트: 프론트 구현 지도 (`apps/frontend-react`)

> → `REF-react-rework.md`(RR2(React로 새로)·RR4(보드 유틸 = community 복사)·RR5(MUI)) · `REF-react-rework-plan.md`(단계) · `REF-react-rework-board.md`(보드 제약) · `REF-react-rework-inventory.md`(옮길 것) / → `history/react-rework.md` · `CURRENT.md`
> 2026-12-01 F0(프론트 뼈대)·F1(공통 기반) 끝. herdr 칸 `react-f0f1`(Sonnet xhigh)가 만들고 Claude가 typecheck·시험 102개·빌드·실제 desk 로그인 headless를 다시 돌려 확인

## 구조
| 위치 | 내용 |
|---|---|
| 루트 | `vite.config.ts`(8021 `strictPort`, `/api` -> `127.0.0.1:8022` 프록시 `ws: true`) · `vitest.config.ts` · `index.html`(`interactive-widget=resizes-content`) · `.env.development.local`(개발 로그인 기본값 `deskadmin`, git 제외) |
| `src/board/` | community `app/board/` 복사본 — **수정 0줄**(`diff -rq`로 같음 확인). 그 안의 그림자·마스크 색 값은 "색은 theme에만" 규칙의 예외로 둠(복사본을 안 고쳐야 나중에 패키지로 빼기 쉬움, 12-01 Claude 판단) |
| `src/theme/` | `tokens.ts` · `theme.ts` · `boardLook.ts`(community에서 줄여 복사: `lookOn`·`cardTheme`·`isDark`·탁자 전용 값 뺌). 지금 모양 = community(앗차) 색 -> Nexus 모양은 F2(탁자·카드 틀)에서 |
| `src/common/` | `api`(axios·주소 만들기) · `socket`(코어 `socket.ts` = React 밖, `socketWake.ts`, 훅 `useSocketStatus`·`useSocketEvent`·`useSocketResync`) · `util`(탭 id·userPrefs) |
| `src/feature/user/` | API 3종 · `auth.store.ts` · 훅 · `SignupCodeCard` |
| `src/app/`·`pages/`·`components/` | 라우터·로그인 이동(`authRoute.ts`)·`RootLayout`·`bootstrap.ts` / Login·Signup·Find·Table / AuthCard·OtpField·SocketLostPill |
| `scripts/check/` | headless: `f0-board.mjs`(세션 가짜) · `f1-login.mjs`(실제 desk, `--mock` = 가짜 서버) · `f1-screens.mjs`(가짜 서버: 428 인증번호·가입·찾기). 스크린샷 `scripts/check/out/`(git 제외) |

- 판 번호: react 19.3 · @mui/material 9.6 · react-router 8.5 · @tanstack/react-query 5 · axios 1.21 · vite 8.4 · vitest 5.1 · typescript 7 · playwright-core 1.56
- 시험: `npm run typecheck` · `npm test`(board 77개 + 새 25개) · `npm run build`

## Vue에서 바꾼 것 (동작은 같게)
| 항목 | 바뀐 점 |
|---|---|
| 소켓 | 코어를 일반 TS 모듈로(`call`·`emit`·`on`·`onResync`). 앱 소켓 하나를 직접 씀(provide 없음). **로그인 여부가 바뀔 때만** 연결·해제(원본은 로그인 객체가 새로 만들어질 때마다 다시 연결) |
| resync | 처음 연결은 빼고 다시 붙을 때만 `onResync`. 아직 쓰는 곳 없음 -> 카드 스토어가 `useSocketResync`로 탁자를 통째 다시 읽음(S1 약속 "재연결") |
| 인증번호 칸 | 칸 6개(`CtOtpField`) -> MUI `TextField` 하나(숫자만, 6자리 차면 바로 확인) |
| 주소 | 없는 주소 -> `/`, 옛 `/verify` -> `/login`, `/reset` -> `/find` |
| 안 옮긴 것 | 관리·장비·updater 페이지(F7) · `lastBoard` · 키보드 훅(F6) · community `ui/process/`·`ConfirmDialog`·`escLayer`·`WinHead`(F2에서 필요하면) |

## 함정
- 재연결 간격: 붙었다 끊긴 뒤 = 2초부터, **한 번도 못 붙은 첫 실패 = 4초**(원본 Vue도 같음)
- 로그인 전 세션 확인의 401은 브라우저 콘솔에 오류로 찍힘(정상, 시험에서 거름)
- vite가 새 패키지를 처음 만나면 페이지를 새로고침 -> 패키지를 더한 직후 headless가 한 번 깨질 수 있음(다시 돌리면 통과)
- community 테마는 포커스 색이 오류 색을 이김 -> `theme.ts`에서 `Mui-focused:not(.Mui-error)`로 고침, `palette.error` = `DANGER.ink`
- **타입 검사 = `npx tsc --noEmit -p tsconfig.app.json`**(또는 `npm run typecheck`). `npx tsc --noEmit -p .`은 루트 설정이 `files: []`라 **아무것도 검사하지 않고 통과**(12-03 F5 에이전트가 찾음 — 에이전트 지시문에 이 명령을 적을 것)
- `tsconfig.app.json`에 `types: ["vite/client", "node"]`(`boundary.test.ts`가 `node:fs`를 씀)
- vite `allowedHosts` 안 넣음 -> 도메인으로 프록시해 열 때 필요(결정-D(두 프론트 주소) 때)
- 로그인 칸 `autocomplete`는 원본 그대로(`off`)
- 안 해 본 것: 터치 두 손가락 확대·축소, 틀린 비밀번호로 실제 desk 로그인

## F2(탁자·카드 틀) — 12-01 밤 Opus 직접 (진행 중)
| 위치 | 내용 |
|---|---|
| `src/theme/` | community 색 걷어 냄 -> Nexus(Vuetify 4) 값 + 시안 가 v3(바탕 `#E8ECF1`·단위 점 16px·primary `#1867C0`·카드 6px·머리 띠 32px). 종류 색 `theme.kind`(영상 = 보라 `#7B1FA2` 새로). 다크 테마 없음 |
| `feature/desk/api/desk.api.ts` | 탁자·카드 API(2xx 전부 성공, 열기 = 201이라 `throwThen` 안 씀) |
| `feature/desk/store/desk.store.ts` | 보는 탁자 하나(React 밖 `createStore`). `view(hash)` = `TAB:VIEW` + 읽기 · `CARDS:CHANGE` = 그 카드 다시 읽기(404·403 = 지움, by = 내 탭이면 건너뜀) · `ZONES:CHANGE` = 통째로 다시 · `BOARDS:CHANGE` = 목록 · 다시 붙으면 `TAB:VIEW` 다시 + 통째로. rev가 작은 응답은 버림, 탁자를 바꾸면 `loadSeq`로 앞 응답 버림. 자리·크기는 화면 먼저 바꾸고 실패하면 다시 읽음. 보드의 `z` patch = `front: true`(z는 서버가 매김) |
| `feature/desk/kinds.ts` | 종류 표(아이콘·닫기 가능·최소 크기). 보드 한도 최소 = 16 배수로 올림(이미지 120 -> 128). 제목은 임시(F4에서 노드·장비 이름) |
| `feature/desk/component/` | `CardFrame`(머리 띠 `data-card-head` = 이동 손잡이, 창 버튼 = `data-board-ui`) · `RootCardBody`(모아 보기 = 이 탁자 카드 목록, 누르면 그 카드로) · `CameraTools`(`camStore` = 매 프레임 카메라, 배율 알약·축소 지도·50% 아래 이름표) · `DeskFooter`(왼쪽 = 탁자 고르기·새 탁자, 오른쪽 = 계정) |
| `pages/Table.tsx` | 주소 `/b/:hash`(없으면 기본 탁자) + `?cam=`. 탁자마다 `Desk`를 새로 마운트(처음 카메라 = 주소 cam > 카드 전체). 내가 치운 터미널 카드는 탁자에서 빼고 모아 보기 목록에만 흐리게 |

- **보드 복사본을 고침(12-01, "수정 0줄"을 깸)**: 사용자 "꼭지점 + 변" -> `core/layout.ts` `Corner`에 변 `n·s·e·w` + `SIDES`, `resizedFrom`·`snapResize`가 한 축만 / `view/Press.tsx` `GrabKind`에 변 / `view/Board.tsx` prop `edgeResize`(변 바깥 띠 zone) · `resizeMark`(크기를 바꾸는 동안만 잡은 곳에 꺾쇠 + `w × h`, 손가락 꺾쇠 대신 — 사용자 "평소엔 감추고 잡은 순간 보이게"). 12-02 `view/look.ts` `edge.dotEnd`(끝 쪽 점 반지름, 기본 0) + `view/Edges.tsx` 끝 점 circle — 시안 "양끝 점"인데 보드는 끝 = 화살표라서. 기본값 꺼짐이라 community 동작은 같음. 나중에 패키지로 뺄 때 이 넷을 community에도 넣을 것
- 시험: `src/feature/desk/resize.test.ts`(변 손잡이·격자·최소 크기 6개) -> vitest 108. 직접 headless = scratchpad `f2_look.mjs`(실제 desk: 꼭짓점·변 크기, 머리 띠 이동이 16 단위로 저장, 다른 곳 바뀜이 신호로 반영)
- 함정: 처음 맞춘 카메라는 `onCamChange`로 안 옴 + 보드가 화면 크기를 재기 전엔 `cam()`이 비어 있음 -> 프레임마다 읽어 채움 · `renderItem`은 같은 함수·같은 항목이면 다시 안 부름 -> 카드 내용이 바뀌면 함수를 새로 만들어야 함(`desk.cards`에 묶음)

### 결정-E(위치 번호·단축키·닫은 뒤 active) — 12-01 사용자 확정
| 물음 | 답 | 구현 |
|---|---|---|
| 카드 사이 이동 단축키 | **화살표 + 목록 번호**: Ctrl+Alt+화살표 = 그 방향 가장 가까운 카드(주축 거리 + 옆축 x2, 주축보다 옆으로 먼 카드는 뺌), Ctrl+Alt+숫자 = 모아 보기 목록 n번째(목록에 번호, 내가 치운 터미널 카드는 번호 없음). 카드 위엔 번호 안 붙임 | `feature/desk/nav.ts`(+ 시험 3개) · `RootCardBody` `listNumbers` · `Table.tsx` keydown(`e.code`, 앱 단축키 끄기 설정은 F7에서 연결 = TODO 한 곳) |
| 고른 카드를 닫은 뒤 | **안 고름**(옛 타일의 "위치 번호 이웃"은 탁자에 없음) | 닫힌 카드가 고른 카드면 선택만 풂 |
| 다른 카드로 갈 때 카메라 | **화면 밖일 때만** 보이는 만큼(배율 그대로, 가장자리 24px). 카드가 화면보다 크면 왼쪽 위를 맞춤 (**12-27 밤 바뀜**: 옆·위 0·아래 32, 큰 카드 = 빈 곳만 채움 → `REF-tap-focus.md`) | `revealShift` -> `revealCam`(화면 = 보드 x s + t 이므로 `tx + dx*s`) |

### F2 시험 — 12-02
- 스크립트 = `apps/frontend-react/scripts/check/f2-desk.mjs` + `f2-env.mjs`(Sonnet 에이전트 작성, herdr 칸 `react-f0f1`). 임시 DB `nexus_f2desk_tmp` + desk 5051 + 두 번째 vite 5062(5061은 Chrome이 막는 포트), 끝나면 자기 PID·DB만 정리. 실행 `node scripts/check/f2-desk.mjs`(`ONLY=open,frame,move,edge,cam,keys,signal,visitor,error` · `KEEP=1`), 약 100초, 스크린샷 `scripts/check/out/f2-*.png`
- 9묶음(탁자 열기·카드 틀·이동·크기·이음선·카메라 도구·단축키·신호·방문자 두 계정·오류) 157항목
- 첫 판 실패 5 = 한 원인 **시험-F2-1(화면 밖 카드로 갈 때 카메라가 반대로 감)**: `Table.tsx` `pick`이 `tx - dx*s`(부호 반대). 단위 시험은 `revealShift`만 보고 카메라에 적용하는 연결부를 안 봐서 놓침 -> `nav.ts` `revealCam`으로 빼고 "옮긴 카메라에서 카드가 화면 안" 시험 추가(재발 방지). 고친 뒤 **157 · 통과 157 · 실패 0**, vitest 112
- 사용자 답(12-02, 추천대로): 이음선 끝에도 점 넣음(위 보드 고침) · **마우스를 올리기만 해도 닿은 선이 켜지는 보드 동작은 둠**(어느 카드와 이어졌는지 미리 보임)
- 그대로 둔 약속 밖 동작: 보기 단계가 머리 띠를 끌면 카메라 이동 · 정확히 50%면 이름표 없음(50% "아래"에서만) · 크기 잡는 띠 넓이 = 화면 16px(시안 6px보다 넓음, 터치 고려)

## F3(터미널 카드) — 12-02
- 약속 → `REF-react-rework-f3.md` / 구현 표·구현하며 정한 것·손으로 써 보기·찾은 문제·시험 → `REF-react-rework-f3-build.md`
- 구조에 더해진 것: `src/feature/process/`(api·store·util·component) · `scripts/check/f3-term.mjs`(+ `f3-env.mjs`) · 저장소 루트 `scripts/check/supervisor/open-term.py`
- **찰떡 묶음 공용 컴포넌트 = `src/components/Chaltteok.tsx`**(`CtGroup` > `CtSeg`, 창 아래 버튼 `CtActions`): 새 버튼·라벨은 MUI `Button`·`Chip`을 그대로 쓰지 말고 이것으로(규칙 `REF-design-chaltteok.md`). 첫 칸 선택자는 `:not(* + *)`(emotion이 `:first-child`를 콘솔 오류로 알림)
- 시험 환경 vite는 `--bypass-lock`(개발 vite 8021이 떠 있으면 두 번째 vite가 막힘, `f2-env.mjs`·`f3-env.mjs`)


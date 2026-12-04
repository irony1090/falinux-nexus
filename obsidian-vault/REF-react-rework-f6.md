# REF — React 탁자 프론트: F6(모바일 키보드) 약속·계획

> → `REF-react-rework-plan.md`(단계) · `REF-mobile-viewport.md`(반복 주제: 3절 브라우저 실측 · 8절 주소창 막대·전체 화면) · `REF-board-keyboard.md`·`REF-mobile-keyboard.md`(Vue 구현, 옮길 원본) · `REF-react-rework-f3.md`(터미널 카드 약속) · `REF-react-rework-board.md`(보드 유틸 N7·R7) / → `history/react-rework-cards.md` · `CURRENT.md`
> 2026-12-03 밤 착수(Fable 직접). 상태 = **F6 끝(12-03 밤)**: F6-1 ~ F6-4 구현 · F6-6(시험) 420 중 419·건너뜀 1 · 찾은 것 시험-F6-1 ~ 6 고침(→ `REF-react-rework-f6-test.md`) · F6-7(실기기) 사용자 "모바일에서 1~6 잘돼". F6-5(Edge 빈 띠 실험)는 안 함. 12-03 밤 브랜치에 커밋

## 시작 시점 코드 상태 (12-03 확인)
| 이미 있는 것 | 없는 것 |
|---|---|
| `apps/frontend-react/index.html` `interactive-widget=resizes-content` | 키 줄 · Ctrl·Alt 적용(Vue `keyModifier.store` `applyMods`) |
| 보드 유틸 N7(키보드 맞춤, `board/view/Board.tsx` `watchKeyboard`·`fitInput`·`boardInput`): 터치(`pointer: coarse`)에서 보드 항목 안 입력칸(`FOCUS_INPUT` = input·textarea·select·contenteditable) 포커스 + 보이는 높이가 기준보다 120 넘게 줄면 카메라가 입력칸을 키보드 위 가운데로(배율 1 미만이면 1까지), 닫히면 저장한 카메라로. `onKeyboard(open)` prop은 있으나 탁자가 안 씀 | 터미널 카드를 키보드 위에 맞추는 규칙 |
| 전체 화면 버튼(`CameraTools.tsx` `FullscreenSeg`, headless만 확인) | 키보드 열림 때 아래 알약 띠(탁자·전송·계정·배율·축소 지도) 처리 · PgUp·PgDn 숨김(`-f3` 65줄) |

- **N7이 터미널에도 걸림**: xterm의 숨은 입력창이 `textarea`라 `boardInput`에 맞음 -> 폰에서 터미널을 누르면 커서 위치의 작은 입력창이 가운데로 오게 카메라가 움직임(의도 아님, 시험한 적 없음, `-board` R7(포커스·키 충돌))
- 보드 화면 크기(`vp`)는 `visualViewport`로 줄여 잡음(`Board.tsx` 화면 크기 effect). 아래 알약 띠는 `Table.tsx`의 `position: fixed; inset: 0` 상자 아래 끝이라 resizes-content에서 키보드 위로 올라옴
- 터미널 xterm은 스토어가 가짐, 붙인 곳을 쌓음(`term.store.ts` `attach`·`detach`·`mounts`)

## 계획 (12-03 사용자에게 보임)
| 작업 | 난이도 | 모델 | 직접/에이전트 |
|---|---|---|---|
| F6-1(키보드 상태): 열림·보이는 영역·포커스 터미널을 스토어 하나로, 보드 N7 판정과 같은 값 | 중 | Fable (직접) | 직접 |
| F6-2(키 줄): Vue 키 줄·Ctrl·Alt(탭·누른 채·한글 자모) 옮김, 열리면 아래 알약 띠·PgUp·PgDn 버튼 숨김 | 중 | Fable (직접) | 직접 |
| F6-3(터미널 맞춤): F6-Q1 답대로 | 최상 | Fable (직접) | 직접 |
| F6-4(N7 정리): 터미널 입력창을 N7 기본 동작에서 빼고 일반 입력칸은 N7 그대로 확인 | 상 | Fable (직접) | 직접 |
| F6-5(Edge 빈 띠 실험): 전체 화면에서 가상 키보드 API(`overlaysContent`)로 빈 띠 40을 없앨 수 있나 | 중 | Fable (직접) | 직접 + 사용자 폰 |
| F6-6(시험): 새 `scripts/check/f6-keyboard.mjs`(창 높이 줄이기 = resizes-content 흉내, 가짜 visualViewport = iOS 경로) + tsc·vitest + `f3-term`·`f2-desk` 다시 | 중 | 새 스크립트 Sonnet xhigh (herdr 칸) / 실행 Sonnet high (herdr 칸) | 에이전트 |
| F6-7(실기기): test1(8011)에 React vite 연결, Edge 기본·전체 화면 + 크롬 | - | Fable (직접) | 직접 + 사용자 |
- 빠른 진행안: 병렬 거의 불가(F6-1~4가 `Board.tsx`·`term.store.ts`·`TermView.tsx`를 같이 건드림). F6-6 스크립트만 구현과 동시에 칸에서(약 30분)

## 물음과 답
| 번호(이름) | 물음 | 답 |
|---|---|---|
| F6-Q1(터미널 맞춤 방식) | 키보드가 열리면 포커스 터미널을 어떻게 보이나. 안 가(카메라 맞춤: 카드·PTY 그대로, 카메라만) / 안 나(띄우기: 탁자 밖 화면 고정 상자, 글자 100%, 주인이면 PTY 칸·줄 바뀜). Claude 추천 = 안 나 | **12-03 사용자 = 카메라 쪽**: "PC 같은 화면 크기가 어느정도 되는곳은 카메라를 움직이지 않도록하고, 모바일과 같이 작은 기기에선 터미널이 전부 보이도록 카메라를 재배치해줘.(넓이 높이가 전부 가상키보드를 제외한 화면에 다 보이도록)". 세부(작은 기기 기준·큰 터치 기기·확대 상한) = F6-Q1a~c 확인 중 |
| F6-Q2(키 목록) | Vue와 같게 `Esc Tab Ctrl Alt ← ↑ ↓ → \| ~ / -` / + PgUp·PgDn(넘치면 가로 스크롤) | **추천대로 = PgUp·PgDn 추가**(12-03) |
| F6-Q3(Edge 빈 띠 실험) | F6-5를 할까 | **안 함**(12-03 사용자 "그냥 하지 않도록") -> F6-5 뺌, 전체 화면 빈 띠 40은 받아들임 |
| Q8(실기기 확인 방법) | 전체 화면 버튼을 폰에서 언제 보나 | **추천대로 = F6-7에서 한꺼번에**(12-03) |

### F6-Q1 세부 (Claude 해석, 12-03 확인 요청)
| 번호(이름) | 내용 | Claude 안 |
|---|---|---|
| F6-Q1a(작은 기기 기준) | 어디부터 "모바일" | 화면 가로 600px 미만(MUI `sm`, 배율 알약의 "전체" 글자를 숨기는 기준과 같음). Fold 접음 = 작은 기기, Fold 펼침·태블릿·PC = 큰 기기 |
| F6-Q1b(큰 터치 기기) | 태블릿처럼 큰 화면에서 가상 키보드가 터미널을 가릴 때 | 카메라 그대로(사용자 말 그대로) vs 가려질 때만 배율 그대로 위로 올림. 추천 = 가려질 때만 올림 |
| F6-Q1c(확대 상한) | 카드가 작으면 맞춤이 확대가 됨 | 최대 200%(머리 띠 두 번 누르기와 같음) |
- 맞춤 = 카드 전체(머리 띠 포함)가 [보이는 영역 - 키 줄 40] 안에 가로·세로 모두 들어가게(여백 8), 가운데. 카드·PTY 크기 그대로. 닫히면 열리기 전 카메라로. 키보드 높이가 바뀌면(한/영·이모지) 다시 맞춤
- PC에서 마우스로 터미널을 누를 때 잘린 카드를 화면 안쪽으로 미는 기존 동작(보드 H5)은 그대로 둠(가상 키보드와 무관)

## F6-5(Edge 빈 띠 실험) 설명 (12-03)
- 현상: Edge 폰 전체 화면에서 키보드가 뜨면 브라우저가 페이지 높이를 291 줄이는데 키보드는 약 251 -> 페이지 아래 끝과 키보드 위 끝 사이 40이 빔. 이 40은 페이지 밖(브라우저 영역)이라 페이지가 못 그림(`REF-mobile-viewport.md` 3·8절)
- 실험: 페이지를 줄이지 않게 하고(`navigator.virtualKeyboard.overlaysContent = true`) 브라우저가 알려 주는 키보드 사각형(`boundingRect`)으로 키 줄 위치를 직접 잡음. 전체 화면에서 그 값이 실제 키보드(251)와 같으면 빈 띠가 없어짐. 10-14엔 기본 화면(하단 막대)에서만 재 봤고 틀렸음, 전체 화면에선 안 재 봄
- 방법: test1 실험 페이지(지금 떠 있는 8011 서버)에 한 장 추가 -> 사용자가 Edge 전체 화면에서 입력칸을 눌러 사진 올림(약 5분). 값이 틀리면 빈 띠를 받아들임

## 12-03 밤 사용자 추가 요청 — 두 방식을 고르게
- 사용자: "혹시 선택할 수 있을까? 카드 헤더에 띄우기|카메라 이동+배율 로" -> 안 가(카메라 맞춤)·안 나(띄우기) 둘 다 구현하고 터미널 카드 머리 띠에서 고름
- Claude 안(확인 요청 중): 버튼은 터치 기기에서만 보임 · 큰 기기(가로 600 이상)에서 카메라 방식 = 안 움직임(사용자 말 그대로), 가려지면 띄우기로 바꿔 씀 -> F6-Q1b(큰 터치 기기)는 이걸로 닫음 · 띄우기는 화면 크기와 무관하게 띄움 · 띄운 상자 위에 머리 띠(이름 + 전환 버튼)도 같이 · F6-Q1a = 600, F6-Q1c = 200%는 이의 없어 Claude 안대로
- F6-Q1d(선택 범위) = **이 브라우저에 하나** · F6-Q1e(기본값) = **카메라**(12-03 사용자 "추천대로해줘. 진행")
- 계획 바뀜: F6-3 = F6-3a(카메라 맞춤)·F6-3b(띄우기)·F6-3c(전환 버튼·저장), F6-5(Edge 빈 띠 실험) 뺌

## 구현 (12-03 밤, Fable 직접)
| 조각 | 파일 | 한 일 |
|---|---|---|
| F6-1(키보드 상태) | `feature/process/store/kb.store.ts` | `kbStore {open, top, bottom, w, termUid}` + 방식 `kbModeStore`(`cam`·`float`, 저장 = userPrefs `term.kbMode`). **열림 판정은 보드 N7 한 곳**: `Table`이 보드 `onKeyboard`를 `setKbOpen`으로 넘김(터치 기기 `pointer: coarse`일 때만 — 보드는 PC에서 창 높이만 줄여도 열림으로 봄). 스토어는 보이는 영역 좌표(visualViewport)와 포커스 터미널(`focusin`·`focusout`의 `[data-term-uid]`)만 읽음. `watchKb()` = 탁자 화면이 떠 있는 동안 |
| F6-2(키 줄) | `component/TermKeyBar.tsx` · `store/keyMods.ts` · `term.store.ts`(`onData`에 `applyMods`, `appCursor`) | 키 줄 = `Table` 뿌리(보드 변환 밖) `position: fixed; top = kb.bottom - 40`. 키 14개(+ PgUp·PgDn), 좁으면 가로 스크롤. 모든 키 pointerdown 기본 동작 막음(포커스 유지). **글자 키는 click에서 전송**(pointerdown에서 보내면 가로로 밀 때도 나감), Ctrl·Alt는 pointerdown에서 걸고 그 누름이 스크롤이었으면 `cancelMod`로 되돌림. 표시 조건 `keyBarOn(uid)` = `PROCESS` + 카드 단계 조작 이상. 숨으면 `resetMods` |
| 알약 띠 숨김 | `pages/Table.tsx` | 키보드 열림 + 터미널 포커스 동안 `data-desk-foot`(탁자·전송·계정)·`data-desk-tools`(축소 지도·배율) `display: none`. 터미널이 아닌 입력칸은 그대로(알약 안 팝오버 입력칸이 사라지지 않게). 카드 몸통 PgUp·PgDn도 숨김(`TermCard`) |
| F6-3a(카메라 맞춤) | `board/view/Board.tsx` 새 prop `keyboardFit(el, view)` · `util/kbFit.ts` `containCam` · `Table.tsx` | 보드 N7 `fitInput`이 사용처에 먼저 물음: `Cam` = 그 카메라로(높이가 바뀌면 다시 물음), `null` = 안 움직임, `undefined` = 기본. `Table` 규칙: 터미널 입력창이면 — 띄우기 방식이거나 가로 600 이상 = `null`, 아니면 `containCam`(카드 전체가 [보이는 영역 - 키 줄] 안, 여백 8, 최대 200%, 하한 0.2). 터미널이 아닌 입력칸 = `undefined`(N7 그대로). 닫힘 복귀는 N7의 `saved` 그대로 |
| F6-3b(띄우기) | `Table.tsx` -> 보드 `expanded`(제자리 펼침, 원래 있던 기능) | 키보드 열림 + 포커스 터미널 카드 + 방식 `float`이면 `expanded = {id, w: 화면 가로, h: 보이는 높이 - 키 줄, top}`. 보드가 그 카드만 그 크기로 맨 위 층·배율 1로 그리고 카메라를 기억했다 접히면 되돌림, 끌기·크기 조절 안 됨. 서버 카드 크기는 안 바뀜, 카드 안 `TermView`가 평소처럼 fit(주인이면 PTY 크기 따라감). 띄운 동안 보드 `over` 층(구역 손잡이·이름표·겹침 표시)은 안 그림 |
| F6-3c(전환 버튼) | `TermCard.tsx` | 머리 띠 `data-act="kb-mode"`(터치 기기만, pointerdown 기본 동작 막음) |
| 보드 유틸 이음(F6-4) | `Board.tsx` 펼침 effect | 키보드가 열린 채 접히면(띄우기 -> 카메라) 기억한 카메라를 N7 `saved`로 넘기고 `fitInput` 다시 / 펼칠 때 돌아갈 곳 = `kb.saved ?? 지금 카메라`(카메라 -> 띄우기에서 맞춘 카메라를 기억하지 않게) |

### 버린 방법
- **xterm DOM을 화면 고정 상자로 옮겨 붙이기**(`term.store`의 `mounts` 쌓기 재사용): 포커스된 입력창이 든 요소를 DOM에서 옮기면 포커스가 빠져 키보드가 닫힘(`moveBefore`는 새 브라우저만). 보드의 제자리 펼침은 DOM을 안 옮겨서 이 문제가 없음
- 키보드 열림을 스토어에서 따로 판정: 보드 N7과 어긋나면 카메라는 안 움직였는데 카드만 커지는 상태가 생김 -> 판정은 보드, 좌표만 스토어

### 알아 둘 동작
- **PC(터치 기기가 아님)는 높이가 줄어도 키보드로 보지 않음**(12-03 밤 고침, F6-Q5(PC 창 높이 줄임)): 창 크기 변화 = 늘 화면 가운데 고정. 터치 기기에서 돌아갈 카메라 없이 닫히면(보드 밖 입력칸, 띄운 채 포커스가 먼저 빠짐) 화면 높이를 열리기 직전과 비교해 밀리지 않음(`Board.tsx` `kb.from`)
- 큰 화면 카메라 방식·띄우기 모두 닫히면 **열리기 전 카메라로 돌아감**(열린 동안 손으로 옮겼어도). N7의 기존 규칙과 같음. `saved`를 지우면 닫힐 때 보드의 "화면 크기 바뀜 = 가운데 고정"이 카메라를 키보드 높이 절반만큼 밀어 열고 닫을 때마다 어긋남
- iOS(메타 무시, 레이아웃 안 줄어듦)는 좌표를 visualViewport로 읽어 같은 식으로 처리. 실기기 확인 없음

### 직접 확인 (개발 서버 8021, scratchpad `f6/smoke.mjs`, 창 높이 340 줄이기)
- 폰 390x844 21/21 · 태블릿 820 21/21, 콘솔 오류 없음, tsc · vitest 206(새 `kbFit.test.ts` 5)
- 폰: 키 줄 464~504 · 카메라 방식 카드 8~382 x 115~349(PTY 99x20 그대로) · Ctrl 탭 + c = `^C` · 띄우기 0,0 390x464 배율 1, PTY 52x21(주인) · 닫힘 = 카메라·PTY 99x20 복귀 · 열린 채 방식 바꾸기 양방향

## F6-7(실기기) 준비 (12-03 밤)
- test1 연결 = 코드·설정 파일을 안 바꾸고 두 번째 vite를 env로 띄움: `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com node_modules/.bin/vite --host 0.0.0.0 --bypass-lock`. `--host`가 설정의 `127.0.0.1`을 덮고, 허용 호스트는 vite가 읽는 env, `--bypass-lock` = vite 8이 같은 폴더의 다른 개발 서버(8021)를 보고 멈추는 것을 넘김
- 확인(headless, 폰 화면으로 https://test1.falinux.com): 로그인 200 · 소켓 연결(tabId) · 터미널 3 · 전체 화면 버튼 · 방식 버튼 3, 콘솔 오류 없음
- **결과(12-03 밤 사용자, 고치기 전 코드로 확인)**: 확인 목록 여섯(전체 화면 버튼 / 카메라 방식 + 키 줄 / Ctrl 탭 뒤 c·방향키·Esc·키 줄 가로 밀기 / 방식 버튼으로 띄우기 / 키보드 닫기 복귀 / 한글·한영 전환) "모바일에서 1~6 잘돼". 실제 iPhone은 확인 없음

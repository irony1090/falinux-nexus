# REF — React 탁자 프론트: community 보드 유틸 조사 (복사 범위·제약)

> → `REF-react-rework.md`(결정) / → `history/react-rework.md` / 원본 코드 `~/irony/community/apps/frontend/app/board/` · 그쪽 vault `INDEX-board.md`
> 2026-11-30 조사 에이전트가 코드를 읽어 정리한 값(Claude가 다시 실행·시험한 것 아님). xterm 관련 항목은 "시험 필요"

## 복사할 것
| 파일 | 줄 | Vite 정적 SPA에서 고칠 것 |
|---|---|---|
| `board/core/*`(13개) + `index.ts` | 1,044 | 없음(순수 TS) |
| `board/view/*`(9개) | 2,584 | `useBoardUrl`만 react-router에 묶임 -> SPA에서 react-router를 쓰면 그대로, 아니면 `window.history`로 다시 쓰거나 뺌 |
| `ui/process/`(useProcessBoard·layout·ProcessCard·ProcessArea) | 326 | `~/` 경로, ConfirmDialog·escLayer 위치 |
| `table/ConfirmDialog.tsx`·`table/escLayer.ts` | 55 | 옮김 |
| `ui/WinHead.tsx` | 68 | tokens import |
| `theme/tokens.ts` 일부 + `theme.ts`(확장·팔레트) + `boardLook` | 약 150 | `cardTheme`·`lookOn`·`emotionCache`(SSR 전용) 뺌 |

- board 밖 import = react · react-dom(`createPortal`) · `@mui/material/styles` · react-router(`useBoardUrl`만). 다른 앱 폴더 import 없음(`board/boundary.test.ts`가 검사)
- **React 19 필수**(`ref`를 일반 prop으로 넘김). npm = react 19 · react-dom · @mui/material · @emotion/react · @emotion/styled
- 시험 = vitest `environment: 'node'`: `core.test`(42개)·`gesture.test`·`menu.test`·`place.test`·`windows.test`·`process/layout.test`
- 가져오지 않는 것: `table/InnerWindow.tsx`(탁자 전용), Node SSR 전부

## 보드가 주는 것 (요점)
| 항목 | 내용 |
|---|---|
| `BoardItem` | `id, x, y, w, h`(보드 px, 배율 1에서 1 = CSS 1px), `z`, `limit{minW,minH,maxW,maxH}`, `follow`, `instant` |
| 저장 알림 | `onItemsChange(patches)` = 놓을 때·크기 조절 끝·앞으로 올릴 때. `ItemPatch {id, x?, y?, w?, h?, z?}`(격자 맞춘 값) |
| 격자 | `grid` prop. 끄는 사본은 자유, 놓일 자리 그림자만 격자. 크기 조절은 움직인 변만 |
| 크기 한계 | `item.limit` > `size` prop > 기본 120x80 ~ 1200x1200 |
| 새 카드 자리 | 보드는 안 정함. community = `table/newSpot.ts`(회오리 `spiralSpot` 등, 104줄) / 프로세스 보드 = `placeTree`(뿌리 아래로·자식 오른쪽) |
| 겹침 | 보드엔 규칙 없음. host의 `settle(ps)` |
| 카메라 주소 | `?cam=tx,ty,s`(멈춘 뒤 300ms, replace)·`sel`·`open`(push). 계산 함수는 router와 무관 |
| `BoardHandle` | `goTo(id)`·`show(rect, maxS)`·`view()`(보이는 영역)·`cam()`·`panBy`·`clientToWorld` |
| 창(`BoardWindow`·`useWindows`) | 카드 위 층(`over`), `data-board-ui`라 보드가 입력을 안 건드림, 포커스 창 하나, 열림·닫힘 연출 |

## 배율 (가장 중요한 제약)
- 확대·축소 = **world div 하나에 `translate(tx,ty) scale(s)`**. 카드마다 배율 없음, 카드 내용은 1:1로 배치되고 GPU가 키움
- 범위 기본 0.2 ~ 2.5, 보드마다 바꿈. **`zoom={{min:1,max:1}}` = 확대·축소 끔**(이동은 됨)
- 1:1로 보는 길: `magnet`(카드에 달라붙어 s=1) · `expanded`(한 카드를 s=1로) · `BoardHandle.show(r, 1)` · `BoardWindow`(열 때 1:1, 그 뒤 보드 배율 따라감)
- 카드 내용은 배율 값을 못 받음(`ItemContext`에 없음). 필요하면 `BoardHandle.cam().s`를 직접 읽음. 배율이 1이 아니면 `clientX/Y`·`getBoundingClientRect`(화면 px)와 `offsetWidth`(배치 px)가 s배 어긋남

## 입력 규칙 (카드 안에 터미널·폼을 넣을 때)
| 주제 | 규칙 |
|---|---|
| 휠 | 카드 위 기본 = 보드 확대·축소. `textarea`·`contenteditable`·`[data-board-ui]` 위는 보드가 무시(ctrl+휠만 보드). `[data-board-scroll]`은 그 칸이 스크롤(세로만) |
| 끌기 | 카드 몸통을 끌면 **카메라 이동**. 카드 이동은 `canGrab(id,target)`이 참인 곳(예: 머리 띠)에서만 |
| 누름 | 8px 넘으면 끌기 · 400ms 누르면 메뉴(`menuFor`) · 두 번 탭 뒤 세로 끌기 = 확대·축소 · 두 손가락 = 확대·축소 |
| host 스타일 | `touch-action:none; user-select:none`(내용이 물려받음) |
| 포커스 | 마우스: 입력칸 포커스 250ms 뒤 `reveal()`이 카드가 보이게 조금 이동. 터치: `visualViewport`가 120px 넘게 줄면 입력칸을 키보드 위 가운데로(s>=1), 닫히면 되돌림(N7), `onKeyboard(open)` |
| 키 | 보드 = 자석 모드 화살표·Esc(정렬 끝). `useProcessBoard` = Esc로 고른 카드 닫기, 입력칸 안 Esc = `blur()` |

## 터미널·무거운 내용을 넣을 때 위험 (R = 위험 번호)
| 번호(이름) | 내용 | 대응 후보 |
|---|---|---|
| R1(배율과 xterm) | **11-30 소스 확인으로 고침**: Nexus xterm 6.0.0은 DOM 렌더러(webgl·canvas 애드온 없음) -> 글자는 브라우저가 배율에 맞춰 다시 그려 **흐려지지 않음**(이동 중 잠깐만). 실제 문제는 하나 = **마우스 자리 계산**: `Mouse.ts` `getCoords`가 화면 px(`clientX - rect.left`, 배율 적용됨)을 글자 칸 폭(`offsetWidth`·`measureText`, 배율 미적용)으로 나눔 -> 배율 s에서 누른 칸이 s배 어긋남(선택 끌기·vim/htop/Claude 화면 클릭). 키 입력·fit(칸 수)은 영향 없음(fit은 배치 px만 씀) | 터미널 뿌리에서 마우스 이벤트 좌표를 1/s로 보정해 넘김(시험 필요) / 조작은 배율 1에서만 |
| R2(끌 때 두 번 그림) | 카드를 끄는 동안 `Ghost`가 `renderItem`을 body portal에 한 번 더 부름(원본은 숨긴 채 남음, 둘 다 `dragging=true`) -> 터미널·영상이 두 벌 생김 | 내용 쪽에서 사본인지 판별(`[data-board-item]` 조상 없음)해 자리 표시만 그림 |
| R3(입력 가로채기) | 표시 없는 내용은 보드가 포인터·휠·길게 누르기·우클릭 메뉴를 가져감 | 내용 뿌리에 `data-board-ui` + `user-select:text`, 카드 이동은 머리 띠 `canGrab`, 누르면 직접 선택 처리 |
| R4(크기 조절 연타) | 크기 조절 중 pointermove마다 w/h가 바뀌고 약 360ms 미끄러짐 -> ResizeObserver·fit·PTY 크기 변경이 매 프레임 | `onItemsChange`(놓은 뒤)에만 PTY 크기 반영 |
| R5(다시 그림) | `renderItem` 함수가 바뀌면 모든 카드 다시 그림. 지워진 카드는 사라지는 동안 남고, 새 카드는 0.85배에서 커짐 | 카드 id별로 내용 나무를 고정, `ctx`로 가지 치지 않기 |
| R6(화면 밖도 그림) | 보드는 모든 카드를 늘 그림(걸러내기 없음) | host에서 `BoardHandle.view()`로 화면 밖 내용을 쉬게 함 |
| R7(포커스·키 충돌) | xterm의 숨은 textarea 포커스가 `reveal()`·터치 키보드 확대를 부름. `useProcessBoard`의 Esc가 vim과 충돌 가능(시험 필요). 자석 모드는 화살표를 가져감 | 터미널 보드엔 자석 안 씀, Esc는 xterm이 먼저 |

## 배율 시험 (2026-11-30, xterm 6.0.0 + headless Chrome, 실제 마우스 입력)
`transform: scale(s)`인 div 안에 80x20 터미널을 두고 ① 끌어서 10글자 선택 ② 두 번 눌러 줄 선택 ③ 마우스 보고(SGR 1006) 클릭 칸을 확인

| 배율 | 보정 | 결과 |
|---|---|---|
| 1 | 끔·켬 | 셋 다 맞음 |
| 0.5 | 끔 | 셋 다 틀림(10글자 대신 5글자, 클릭 61칸·16줄이 31칸·8줄로 보고) |
| 1.5 | 끔 | 셋 다 틀림(끝 칸으로 몰림) |
| 0.3 · 0.5 · 0.75 · 1.5 · 2.5 | 켬 | **셋 다 맞음** |

- **보정 방법**: `window`에 capture 단계 리스너(`mousedown`·`mousemove`·`mouseup`·`click`·`dblclick`·`wheel`·`contextmenu`·`auxclick`)를 달고, 터미널 안에서 났거나 터미널에서 시작한 끌기면 그 이벤트에 `clientX/Y`를 자기 속성으로 덮어씀(`Object.defineProperty`). 값 = `r.left + (clientX - r.left) / k`, `r` = `.xterm-screen`의 `getBoundingClientRect()`, **`k = r.width / screen.offsetWidth`(배율을 요소에서 직접 구함 -> 보드에서 배율 값을 받아 올 필요 없음)**. 이벤트를 새로 만들지 않으므로 기본 동작·`preventDefault`가 그대로
- 글자는 배율 0.5에서도 다시 그려져 선명(스크린샷 확인)
- **안 한 것**: 터치(Nexus `touchScroll.util`은 손가락 이동 px로 줄 수를 계산 -> 배율만큼 나눠야 할 것) · 실제 보드 안(카메라 이동 중 `will-change`) · 실기기. 시험 파일은 세션 scratchpad `xterm-scale/`(재부팅 때 사라짐) -> 단계-4(터미널 카드)에서 저장소 시험으로 다시 씀

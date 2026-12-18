# REF — 길게 눌러 첫 방향으로 메뉴·사각형 고르기 (12-18~)

> 이력 → `history/hold-pick.md` / 진행 → `CURRENT.md` / 앞 문서 = `REF-select-mode.md` S1(고르는 몸짓)·"기본 모드 두 번 탭"(이 문서가 대신함) · `REF-camera-mode.md` Q1(두 번 탭 방향) · `REF-move-mode.md`
> 시안 = https://claude.ai/artifact/3CeNmLmiwUxmkRpRWnzBS8 (A안 = `Main`, **B안 = `Direction` 확정**)

## 배경 (사용자 12-18)
지금은 어떤 모드든 **두 번 탭 뒤 옆으로 끌어야** 사각형 고르기(기본 모드)·영역 사각형(이동 모드)이 된다. 이를 **첫 누름에서 갈리게** 바꾼다: 누르자마자 끌면 카메라 이동, 0.4초 누르고 있으면 고르기 쪽으로.

## 결정 (12-18 사용자)
| 번호(이름) | 정한 것 |
|---|---|
| E1(메뉴와 겹침) | 지금 0.4초 = 탁자 길게 누르기 메뉴. **B안**: 0.4초에 메뉴를 띄우고, **그 뒤 처음 움직인 방향**으로 갈림(아래 표). A안(0.4초 사각형 준비·0.8초 메뉴)은 시안 비교 뒤 버림 |
| E2(어디서 누를 때) | 바탕(이동·선택 모드는 카드 위도 바탕 취급). **기본 모드 카드 몸통은 `data-board-ui`라 보드가 누름을 안 가져감 = 0.4초 누르기·사각형 없음, 카드 자기 동작 그대로**(12-18 시험에서 확인 = Y2(카드 몸통 누름 안 됨), 사용자가 이 상태로 써 보고 "맘에든다" -> 그대로). 카드 헤더 = 누르자마자 끌기 그대로. 카드 안 스크롤 칸·터미널 = 자기 동작 그대로 |
| E3(두 번 탭) | 두 번 탭 끌기 = **확대·축소만**(옆 끌기 사각형 없앰, `dblRect`·`AREA_AXIS` 판정 필요 없어짐) |
| E4(이동 모드) | 이동 모드 영역 사각형도 같은 흐름(두 번 탭 옆 끌기 -> 0.4초 뒤 메뉴 아닌 방향) |
| C1(메뉴 고르기) | 메뉴 쪽으로 고정된 뒤 = 누른 채 항목 위로 옮겨 떼면 고름(지금 방식) |
| C2(0.4초 표시) | **표시 = 메뉴가 뜨는 것뿐(안드로이드는 진동도)**. 처음엔 누름 고리에 네 모서리 꺾쇠(기본 초록·이동 파랑)를 넣었으나 **12-18 사용자가 화면에서 써 보고 "선택 이펙트는 안 띄워도 될 것 같아" -> 꺾쇠 전부 없앰**(B안은 0.4초에 메뉴가 떠서 표시가 겹침). 메뉴 없는 카드 몸통은 화면 표시 없음(사용자가 알고 고름) |

## 시간 흐름 (B안, 한 손가락)
| 순간 | 일어나는 일 |
|---|---|
| 0 ~ 0.4초에 끌기 | 카메라 이동(지금과 같음) |
| 0.4초 | 메뉴가 뜸(꺾쇠 없음, 12-18) |
| 그 뒤 첫 방향 = 메뉴 쪽 | **메뉴 고르기로 고정**(뗄 때까지), 항목 위에서 떼면 고름 |
| 그 뒤 첫 방향 = 나머지 세 방향 | **사각형으로 고정**(뗄 때까지), 메뉴는 사라짐. 기본 모드 = 카드 고르기, 이동 모드 = 영역 사각형 |
| 그 뒤 움직이지 않고 떼기 | 메뉴가 **남음**, 탭해서 고름, 밖을 누르면 닫힘 |
| 두 번 탭 뒤 끌기 | 확대·축소만 |

- 방향 판정(시안 값): 0.4초 뒤 처음 16px(`DECIDE_PX`) 움직임이 메뉴 쪽 90° 부채꼴 안이면 메뉴
- 시안은 메뉴를 손가락 **오른쪽**에 두었지만, 실제 메뉴(`board/core/menu.ts` `placeFirst`)는 **위에 먼저**(dir `up`, 자리가 없으면 옆) -> D1(메뉴 쪽 방향) 열림

## 열린 것
| 번호(이름) | 내용 | 상태 |
|---|---|---|
| D1(메뉴 쪽 방향) | 실제 메뉴는 손가락 위에 뜸(자리 없으면 옆). "메뉴 쪽" = 메뉴가 뜬 쪽 | **12-18 사용자 "추천대로" = 지금 자리 그대로(위)**, 메뉴 쪽 = 뜬 쪽 90도 부채꼴 |
| D2(카드 몸통) | 닫힘(12-18): 기본 모드 카드 몸통은 보드가 누름을 안 가져가므로(E2) 메뉴·사각형 둘 다 없음. 사용자 확인 "맘에든다" = 그대로 |
| 가정 | 마우스도 같은 흐름 · 선택 모드 바탕 바로 끌기 = 사각형 그대로, 선택 모드에서도 0.4초 뒤 메뉴 아닌 방향 = 고르기 사각형 | 사용자 확인 전 |
| 알려진 한계 | 남은 메뉴(안 움직이고 뗌)를 **터치 탭**으로 고를 때 하위 겹이 있는 줄은 못 엶(게이지는 끌어야 참). 지금 탁자·관리 탁자 메뉴에는 하위 겹이 없음 | 하위 겹 메뉴가 생기면 고침 |

## 구현 (12-18, 브랜치 `feat/hold-pick`)
| 파일 | 한 것 |
|---|---|
| `board/core/gesture.ts` | `rectOk()` = 사각형이 되는 누름(`카메라 누름 \|\| 선택 모드 누름 \|\| holdRect()` 이고 컨트롤·스크롤 칸·carry 자리가 아님) · `armHold`: 메뉴가 뜨면 mode `hold` + `holdAim = 'wait'`, 메뉴가 없고 `rectOk`면 `rectReady`(누름 그대로) · onMove: `hold`·`wait`에서 16px(`DECIDE_PX`) 넘으면 `h.holdAim(start, p)` -> `'rect'` = `holdEnd(p, true, 'rect')` 뒤 mode `rect` / `'menu'` = 고정 / `undefined` = 다음 움직임에 다시 · 뗌: `wait`면 `holdEnd(…, 'stay')` · 두 번 탭 끌기 = `dtzoom`만(`AREA_AXIS`·`dblRect` 지움) · 옵션 `dblRect` -> `holdRect` |
| `board/core/menu.ts` | `towardMenu(a, b, side, dir)` = 목록 쪽 90도 부채꼴(위 목록 `-dy >= \|dx\|`, 옆 목록 `side * dx >= \|dy\|`) |
| `board/view/Press.tsx` | API `hold(items)`·`menuDir()`·`end(cancel, fast?)` · `PressSpot.rect`(boolean, 사각형이 되는 누름 = 0.4초 흔들림만 끔. 게이지는 메뉴 있는 자리만) · 꺾쇠(`[data-press-brk]`·`arm`·`lock`·`rectColor`)는 12-18 없앰 |
| `board/view/Board.tsx` | `rectKind()` = 이동 모드 `area`, 아니면 `pick` · 핸들러 `holdAim`(= `press.menuDir()` + `towardMenu`, 메뉴면 `lock`)·`rectReady`(= `press.arm`)·`holdEnd` `'stay'` = `pinMenu` · **`pinMenu(id, w)`** = 옛 오른쪽 클릭 메뉴의 "눌러서 고르기" 부분을 함수로 뺌(오른쪽 클릭과 남은 메뉴가 같이 씀) · prop `dblSelect` -> `holdSelect` |
| `pages/Table.tsx`·`feature/admin/AdminDesk.tsx` | prop 이름만 |

- 방향 판정이 메뉴 자리를 기다리는 까닭: 첫 목록 자리(`placeFirst`)는 메뉴를 그린 뒤 재서 정함(위 목록은 두 번 그림) -> 그 전엔 `menuDir()` = undefined
- 시험 = herdr 칸 Sonnet xhigh, 지시문 `~/.cache/nexus-claude/ct/hp-test-instructions.md`(단위 시험·새 `scripts/check/f16-holdpick.mjs`·기존 `f10-selmode`·`f6-gesture`·`f7-mode`의 두 번 탭 옆 끌기 항목 고치기)

## 고칠 곳 (12-18 조사)
| 파일 | 지금 | 바뀔 것 |
|---|---|---|
| `board/core/gesture.ts` | `armHold` 0.4초 -> `h.hold` -> mode `hold`(메뉴 끌어 고르기) · 두 번째 누름 `dtCandidate` + `dblRect` 옆 = `toRect` | 0.4초 = 메뉴 + 방향 대기 상태, 첫 방향으로 `hold`(메뉴) 또는 `rect` 고정 · 움직임 없이 뗌 = 메뉴 남김 · 두 번 탭 = `dtzoom`만 |
| `board/view/Press.tsx` | 메뉴는 누르는 동안만(`end(cancel)`에서 닫힘) · 고리 게이지 | 떼도 남는 메뉴(탭 고르기·밖 탭 닫기) · (꺾쇠는 12-18 없앰) |
| `board/view/Board.tsx` | `hold`·`holdMove`·`holdEnd` 연결, `dblRect` prop, `rectArmed`(이동 모드 영역 버튼) | 방향 판정에 메뉴 쪽(`side`·`dir`) 넘김, 남는 메뉴 탭 처리 |
| 시험 | `gesture.test.ts` · `scripts/check/f10-selmode.mjs`·`f5-area.mjs`·`f11-spots.mjs`(두 번 탭 옆 끌기) | 0.4초 누름 + 방향 끌기로 |

## 시험에서 나와 고친 것 (12-18)
| 번호(이름) | 내용 | 고친 것 |
|---|---|---|
| Y1(메뉴 옆 바깥 누름) | 남은 메뉴·오른쪽 클릭 메뉴에서 줄 옆 바깥(같은 높이)을 누르면 그 줄이 실행됨(줄을 `rowAt` 높이로만 정해서, 오른쪽 클릭 메뉴 때부터 있던 것) | `Press.tsx` `inMenu(p)`(열린 목록 상자 안인가) · `Board.tsx` `pinMenu` = 상자 밖 누름은 닫기. 누른 채 끌어 고르는 메뉴는 그대로(옆으로 벗어나도 고름) |
| Y3(옛 안내 문구) | 이동 모드 안내 "두 번 탭 후 옆으로 끌면 영역 맞춤" | `CameraTools.tsx` -> "길게 누른 뒤 끌면 영역 맞춤" |
- 시험 = 새 `scripts/check/f16-holdpick.mjs`(`ONLY=menu,rect,stay,side,card,cam,dbl,sel,adm,ctx`, `KINDS=pc,phone`) · Y1 뒤 `ONLY=stay,ctx` 36/36


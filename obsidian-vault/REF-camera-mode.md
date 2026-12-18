# REF — 카메라 모드 · 배율 칸 · 푸터 양끝 알약 (12-05)

> **12-09 이동 모드로 합쳐짐**(카메라 모드 + 위치 판, 여는 키 = Alt 길게·두 번, 선택 모드 키 = Ctrl, Ctrl+Alt 키 없앰) → `REF-move-mode.md`가 이 문서의 키·나가기·판 결정을 대신함

> 12-07 작업K(모드 들어가면 포커스 해제 — 켤 때 포커스를 지키던 `giveBack`·"터미널 포커스면 Esc 안 꺼짐"을 뒤집음) → `REF-desk-1207.md`
> 이력 → `history/camera-mode.md` / 현재 진행 → `CURRENT.md` / 시안 = https://claude.ai/artifact/U3SM9cU56ymS98oGVoPZep (Design 캔버스) / 코드 = `apps/frontend-react/src/board/core/gesture.ts` · `board/view/Board.tsx` · `feature/desk/component/CameraTools.tsx` · `DeskFooter.tsx` · `pages/Table.tsx` / 브랜치 `feat/camera-mode` / 앞 제스처 손질 = `REF-board-gesture-fix.md`

## 사용자 요청 (2026-12-05)
- 원하는 곳을 끌어 그리면 그 영역이 화면 가운데에 가득(여백 약간) 차도록 카메라 위치·배율이 바뀌는 기능. 터미널 위에서도 되어야 함
- 단축키로 넣기는 부담 -> **카메라 모드**: 탁자 길게 누르기 메뉴로 켜고, 켜진 동안 어떤 카드 위에서도 배율·이동·영역 맞춤
- 같이: 푸터 양끝 알약(탁자·계정)을 바닥에서 띄우고 둥글게, 위 안쪽만 찰떡 반원 / 배율 알약 순서 바꾸기 / 배율 칸 다시 만들기

## 결정
| 번호(이름) | 정한 것 |
|---|---|
| 앞 안(단축키) | Alt+Shift 끌기 같은 단축키는 안 함(사용자 "부담") |
| Q1(두 번 탭 방향) | 사용자 제안: 모드 안에서 **두 번 탭 후 세로가 아닌 방향으로 끌기 = 영역**, 세로 = 지금 두 번 탭 확대. Claude 보탬 = 처음 10px(`DECIDE_PX`) 움직인 방향이 세로에서 20° 안이면 확대, 그 밖이면 영역, 뗄 때까지 고정. 사용자 "한번 써보고 확인"(**폰 확인 대기**) |
| Q2(카드) | 켜진 동안 카드는 눌러도 반응 없음(고르기·폴더 열기·글자 선택 없음). 이미 입력 중인 터미널의 키보드 입력은 그대로 |
| Q3(나가기) | 카메라 단추 다시 누름·Esc·메뉴 "카메라 모드 끝내기". 영역 맞춘 뒤에도 안 나감 |
| Q4(폰) | 폰에서도 씀(터미널이 화면을 덮을 때가 제일 필요) |
| Q5(배치) | 시안 A(알약에 붙이기)·B(둘째 줄)·C(알약이 바뀜) 중 **C**: 켜진 동안 배율 알약이 파란 알약 하나로 바뀜 |
| 알약 순서 | 평소 = [전체 화면] [배율 칸] [전체 보기] [카메라]. 켬 = [배율 칸] [이전] [영역] [카메라 모드 X] — 이전·영역은 카메라 쪽(사용자 "카메라 버튼 쪽으로 따라와야") |
| [이전]·[영역] | Claude 제안, 사용자 "둘 다 있으면 좋겠다". [이전] = 영역 맞춤 전 카메라로, **여러 번**(최근 10번 차례로, 모드 끄면 버림). [영역] = 다음 한 번 끌기가 영역 그리기(마우스용) |
| 배율 칸 | `- 100% +` 한 칸. **왼쪽·오른쪽 반 누름 = 아래·위 고정 단계**(지금 배율과 상관없이 절대값: 20·25·33·50·67·75·90·100·110·125·150·175·200·250%, 사용자 "괜찮다"), **좌우로 끌기 = 잡았을 때 배율에서 이어서**(150px = e배, 사용자 "감도 좋다"), 기준점 = 화면 가운데(사용자 "좋아"), 폭은 글자만큼(사용자 "더 줄여도") |
| 100%로 | 옛 "% 글자 누름 = 100%" 대신 **배율 칸 두 번 누름 = 100%**(안 다, 사용자). 첫 누름 단계는 바로 가고 두 번째가 100%로 덮어씀(기다림 없음) |
| 푸터 양끝 알약 | 안 나(사용자): 바닥·옆 8px 띄움, 위 안쪽 24px(높이 34 - 아래 10), 나머지 10px. 999px로 두면 같은 변 둥글기 합이 높이를 넘어 브라우저가 네 모서리를 함께 줄여 아래 둥글기가 사라짐 |

## Alt 누르는 동안 카메라 모드 (12-05 결정·구현)
- 사용자 "기능 매우 맘에 든다" 뒤 제안: **Alt를 누르고 있는 동안 = 카메라 모드, 떼면 원래대로**. 지금 Alt+왼쪽 끌기(휠-B)·Alt+휠은 이 안에 흡수(하는 일 같음). 폰은 그대로
- 사용자 "전부 추천대로":

| 번호(이름) | 정한 것 |
|---|---|
| Q-A(터미널의 Alt) | **왼쪽 Alt만**(오른쪽 = 한/영·AltGr, 시험 뒤 추가). 탁자 단축키를 끈 터미널이면 안 받음. 누르고 있는 동안 마우스 동작은 바로 카메라 모드 규칙. 화면 표시(파란 알약·테두리)는 **Alt만 0.2초 넘게** 누르고 있을 때. Alt와 다른 키를 같이 누르면 그 순간 취소(터미널 Alt+B·Alt+F·Alt+. 등) |
| Q-B(이미 켠 모드) | 메뉴·단추로 켠 상태에선 Alt 눌렀다 떼도 안 꺼짐 |
| Q-C(다른 조합) | Ctrl+Alt(카드 이동 단축키)·Shift·Meta가 같이 눌리면 제외 |
| Q-D(창 전환) | 창이 포커스를 잃으면(blur, Alt+Tab) 끔 — keyup이 안 올 수 있음 |
| 위험 | Windows Chrome·Firefox는 Alt만 눌렀다 떼면 브라우저 메뉴로 포커스가 감 -> keydown/keyup Alt `preventDefault`로 막고 시험으로 확인. 리눅스 일부 데스크톱 Alt+끌기 = 창 옮기기(알려진 한계 그대로) |

- 구현 생각(Opus 직접, 난이도 중): `camModeStore`에 `alt`(누르는 중)·`altShown`(0.2초 지남) 같은 일시 상태를 따로 두고 `on`(켠 모드)과 OR. gesture `camera()` = on || alt. 끌기 도중 Alt를 떼도 그 끌기는 끝까지(누름 시작 때 판정). `setCamMode(false)`가 일시 상태를 지우지 않게, 일시 모드를 뗄 때 [이전] 기록 처리(켠 모드가 아니면 버림)

## 구현
- `gesture.ts`
  - 옵션 `camera()`·`rectArmed()`, 핸들러 `rectMove(a, b)`·`rectEnd(a, b, cancel)`, 모드 `'rect'`
  - `camDown`: 카메라 모드 + 첫 손가락 + 마우스 왼쪽(또는 터치) + (카드 안 전부 또는 카드 밖의 data-board-ui·컨트롤이 아닌 곳) -> pointerdown `preventDefault`(카드가 mousedown·포커스를 못 받음) + 잡기 + 바탕 누름(itemId 없음). 카드 밖 data-board-ui(창·구역 손잡이)는 안 가져감
  - 탭 = `pressEnd`만(두 번 탭 판정용 `lastTap`은 기록), 길게 누르기 = 탁자 메뉴(`armHold` 공용), 끌기 = 이동, 두 번째 누름 끌기 = 10px 뒤 `AREA_AXIS`(tan 20°)로 확대/영역
  - 휠: 카메라 모드면 `zk`(확대 키)와 같게 = capture 단계에서 카드 안 스크롤 칸보다 먼저 탁자 확대
- `Board.tsx`: props `camMode`·`areaArmed`·`onArea(rect | null)`, 영역 사각형 `[data-board-area]`(놓일 자리 그림자 모양), 가로·세로 큰 쪽 16px 미만 = 취소(null). 핸들 `jump(cam)`(애니메이션 없이, 배율 칸 끌기)
- `CameraTools.tsx`: `camModeStore`(on·arm·back) · `setCamMode` · `armArea` · `fitArea`(기록 + `show(r, 2.5)`) · `backCam` · `ZoomSeg`(배율 칸) · `CamPill`(C안) · `CamFrame`(테두리 + 3초 안내). `ZoomPill camera` = 탁자만(관리 탁자는 카메라 단추 없음). `stepZoom`(단계), 단계를 빨리 이어 누르면 움직이는 중 배율이 아니라 직전 목표에서 다음 단계(`AIM_MS` 400)
- `Table.tsx`: 메뉴 항목 `camera`, Esc(입력칸·textarea·contenteditable 포커스면 안 끔 = 터미널 Esc는 터미널로), 탁자를 떠나면 끔
- `DeskFooter.tsx` `CornerPill`: 안 나 모양. 축소 지도 위치 `right 8 · bottom 50`(알약과 안 겹치게)

## 시험
- 단위: `gesture.test.ts` "gesture 카메라 모드" 10개(카드 몸통 탭 = 탭 없음 · 카드 위 끌기 = 이동 · 카드 밖 data-board-ui 안 가져감 · 두 번 탭 옆 끌기 = 영역 · 세로 = 확대 고정 · 판정 전 10px · [영역] 한 번 끌기 · 길게 누르기 = 탁자 메뉴 · 그냥 휠 capture 확대 · 모드 아니면 지금대로). vitest 263 · typecheck 통과
- 브라우저: `scripts/check/f6-gesture.mjs` 묶음 G(카메라 모드)·H(배율 칸·푸터) — 결과는 history

## 가장자리 카메라 밀기 (12-05 결정·구현)
- 사용자: 영역 그리기·공유 구역 그리기 등을 할 때 화면 바깥쪽 일정 구역에 닿으면 그 방향으로 카메라를 조금씩 밀기
- 이미 있는 것 = 폴더 칸 끌기 `feature/desk/drag/cellDrag.ts`(`PAN_EDGE` 28px · `PAN_SPEED` 14px/프레임, 깊이에 비례, `board.nudge`)

| 번호(이름) | 정한 것 |
|---|---|
| Q1(대상) | 카메라 모드 **영역 그리기** + **공유 구역 그리기** + **카드 끌기** + **카드 크기 조절**(사용자 "카드 끌기/크기 조절도 같이") |
| Q2(구역·속도) | 폴더 칸 끌기와 같은 값(28px, 최대 14px/프레임) — 계산을 공용으로 뺌 |
| Q3(아래 알약) | 탁자 화면(보드 host) 맨 끝 기준. 알약 위로 끌어도 밀림 |

- 구현 생각(Opus 직접, 난이도 상): 공용 `edgePush(hostRect, p)` -> 끄는 동안 rAF 루프(포인터가 멈춰도 계속). 영역 그리기는 시작점을 **보드(world) 좌표**로 바꿔야 함(지금 화면 좌표). 카드 끌기·크기 조절은 카메라가 움직이면 포인터의 world 위치가 바뀌므로 매 프레임 dragMove/resizeMove를 다시 불러 놓일 자리·구역 맞춤(`hoverSnap`, `SNAP_MS` 머묾 판정)을 다시 계산 — 구역 가장자리 맞춤과 겹치는 곳이 위험
- 시험: 단위 + f6 G 묶음·구역 묶음(f5-zones)에 항목, Sonnet xhigh(herdr 칸)
- 구현: `board/core/edgePush.ts` `edgePush(p, box)`(공용 계산, `@/board`로 공개, 단위 3개) · `Board.tsx` 효과 안 `edgeTick`·`edgeAt(at, again)`·`edgeOff` — dragMove·resizeMove·rectMove가 마지막 점과 `again`(같은 화면 점으로 다시 부름)을 넘김, drop·resizeEnd·rectEnd·정리에서 끔. 크기 조절은 보드 좌표로 잼(`rszW`), 영역 그리기 시작점은 보드 좌표(`areaW`) · `ZoneDraw`(구역 그리기)는 자기 rAF(`board.nudge`) · `cellDrag.ts`는 `edgePush`를 씀
- **armed(Claude 보탬)**: 이번 끌기에서 한 번이라도 가장자리 밖(안쪽)에 있었어야 밂 — 폰에서 화면을 채운 카드 머리를 잡자마자 카메라가 밀리지 않게. 폴더 칸 끌기(옛 코드)는 armed 없음 그대로
- 구역 손잡이로 구역 옮기기·크기 조절은 이번 대상 아님
- **구역 맞춤 우선(12-05 시험 뒤, 사용자 "추천대로")**: 맞춤 띠(벽에서 36px, `zone/snap.ts` `EDGE`)와 밀기 띠(28px)가 겹쳐 폰에서 벽 가까운 맞춤이 안 됐음 -> Board `edgeHold?()`(Table = `zoneLiveStore.get().snap` 있음) — **포인터를 옮겨 온 자리**가 맞춤 후보면 밀지 않음, 구역 밖으로 더 내밀면 다시 밂. 밀기가 쓸고 지나가며 생긴 후보는 무시(`edgeSweep`) — 막으면 밀다가 구역마다 멈춤
- **축소 지도**: `MiniMap` onPointerMove는 `hasPointerCapture`일 때만(전엔 `e.buttons`만 봐서 다른 데서 시작한 끌기가 지나가면 카메라가 뜀, 옛 버그가 밀기 띠와 겹쳐 드러남)
- 오른쪽 Alt 누른 채 끌기 = 기존 Alt 끌기로 움직임 그대로(`altKey`는 좌우 구분 없음, 사용자 "추천대로")
- 알려진 것(BACKLOG): 끄는 중 `pointercancel`도 `drop()` — 그전부터 있던 동작

## 맞춤 여백 줄이기 — 작업H (12-06 밤 결정, 구현 전)
사용자: "포커스 드래그, 상단은 마진 없어야 될 것 같아. 확대가 덜 된 느낌. Ctrl+Alt+N, 헤더 더블탭도 모두"

| 동작 | 그전 | 정한 것 |
|---|---|---|
| 카메라 모드 영역 끌기(`fitArea` -> 보드 `show`) | 영역 바깥 보드 12px(`FOCUS_PAD`) + 화면 사방 48px(폭 600 미만 16px, `camera.ts` `fit`), 화면 가운데 | **위 0, 옆·아래 12px, 늘 위에 붙임** |
| 머리 띠 두 번 탭(`fitWidthOn`) | 옆 12px, 세로로 다 들어가면 세로 가운데·넘치면 위 12px | **위 0, 늘 위에 붙임**(옆 12px 그대로) |
| Ctrl+Alt+숫자·화살표(`Table.tsx` `pick` -> `nav.ts` `revealShift`, `REVEAL_MARGIN` 24) | 배율 유지, 화면 밖일 때만 이동, 사방 24px | **위 여백만 0**(배율 유지·이미 보이면 안 움직임·옆·아래 24px 그대로) |

- 질문 이름: 위-1(위 정렬) = 늘 위에 붙임 / 위-2(옆·아래 여백) = 영역 끌기 12px / 위-3(Ctrl+Alt 이동) = 여백만 0
- `show`는 전체 보기·메뉴 `전체 보기`도 씀 -> 영역 맞춤만 바뀌게 따로 계산(전체 보기 여백은 그대로)
- **구현 끝(12-06 21:15, 커밋 전)**: `CameraTools.tsx` `FIT_SIDE` 12 · `fitArea`(보드 `show` 대신 직접 계산해 `restoreCam`) · `fitWidthOn`(늘 `ty = -r.y * s`) / `nav.ts` `revealShift(card, view, margin, top = margin)` · `Table.tsx`·`AdminDesk.tsx`가 `top` 0으로 부름(관리 탁자도 같이). typecheck·vitest 311 통과. 브랜치 = `feat/select-mode`에 같이
- **화면 시험 끝(12-06 21:25, Sonnet high 칸)**: `f6-gesture.mjs` 새 묶음 J(맞춤 여백) 28/28(영역 700x100 = 위 0·옆 12·배율 1.966 / 150x600 = 위 0·아래 12 / 머리 띠 두 번 = 위 0 / Ctrl+Alt = 위 0·아래 24·보이면 그대로 / `전체 보기`는 그전 여백) · G 112 · I 34 · `f2-desk` `ONLY=cam,keys` 42. 기대값을 새 동작으로 고친 곳 = `f6-gesture`(G5·G7·G9·GA3·I3) · `f2-desk`(`fitWidthOk`·Ctrl+Alt+위) · `f5-overlap`(작은·큰 카드) · `f7-frame`(머리 띠 두 번). 스크린샷 `scripts/check/out/f6g-look-fit-*.png` 메인이 봄(정상)
- **마감(12-06 밤)**: 사용자 test1 확인 "좋아 맘에든다" -> 작업E와 같이 커밋·머지. Q1(두 번 탭 방향)도 "판정 좋아"로 확정
- 작업H와 무관한 낡은 시험(고치지 않음, `BACKLOG.md`에 적음): `f5-overlap` "두 손가락을 같이 옮기면 탁자 이동"이 두 배(80,-160) — 멈추지 않고 떼서 12-04 두 손가락 관성(Q6·Q7)이 더해진 것으로 봄(`f10` T4도 같은 일로 멈춤 구간을 넣음, 옛 코드로 돌려 확인하지는 않음) / `f7-frame` 새 카드 자리 5개(작업D "카메라 쪽" 뒤 기대값 낡음) · `button[aria-label="축소"]` 없음(배율 알약 바뀐 뒤 낡음)
- 시험: 단위 시험(`nav.test.ts` 등) + `f6-gesture.mjs` 영역 맞춤 항목 기대값(가운데 ±30px -> 위 0·옆 12px)

## 영역 맞춤 = 가운데 (12-18, 작업H의 영역 맞춤 줄을 바꿈)
- 사용자: "이동 모드의 선택할때 화면센터에 정렬되었으면" -> 범위 = ①영역 맞춤만(Ctrl+Alt 카드 고르기·머리 띠 두 번 탭은 위 붙임 그대로) · 여백 = "아래는 12px 패딩이 필요하고 나머지는 0, 아래를 제외하곤 화면에 가득"
- `CameraTools.tsx` `fitArea`: 칸 = 화면 폭 x (높이 - `FIT_BOTTOM` 12), 배율 = 그 칸에 가득(상한 125%), 영역 가운데 = 그 칸 가운데. `FIT_SIDE`(12)는 이제 `fitWidthOn`만 씀
- 시험: `f6-gesture.mjs` `fitScale`·`areaFit.offY`·`fitOk`·J1(옆 0)·J2·I(밀린 범위 맞춤) 기대값 고침 -> `ONLY=J,G` 150/151(GB3 = 모아 둔 것) · `ONLY=I` 37/37 · `f16 ONLY=cam` 34/34


# REF — 작업O(화면 글자 등록)

> **12-09 이동 모드로 합쳐짐**(카메라 모드 + 위치 판, 여는 키 = Alt 길게·두 번, 선택 모드 키 = Ctrl, Ctrl+Alt 키 없앰) → `REF-move-mode.md`가 이 문서의 키·나가기·판 결정을 대신함

> 이력 → `history/cam-spots.md` / 현재 진행 → `CURRENT.md` / 키 길게 누르기 바탕 = `REF-select-mode.md` "키 토글" · 카드 단축키(Ctrl+Alt+화살표·숫자) = `REF-react-rework-f3.md` 단축키-1

> **12-08 개편 진행 중 = 작업Q(위치 판)** → 아래 "작업Q" 절이 위 결정 일부(OQ1·OQ7·OQ9·OQ10)를 대신함
> 12-07 마감(`INDEX-desk-1207.md`) · 커밋 `9c8025b`·머지 `161141a`(브랜치 `feat/cam-spots`, push 안 함)

## 무엇
PC 탁자에서 지금 화면(가운데 지점 + 배율)을 글자(A~Z)에 등록해 두고 **Ctrl+Alt+글자**로 바로 그 화면으로 간다. 등록 = **Ctrl 0.8초 누르고 뗌 -> 화면 등록 모드 -> 글자**.

## 결정
| 번호(이름) | 답 |
|---|---|
| OQ1(등록 방법) | Ctrl 길게 누르기(Alt = 카메라·Shift = 선택과 같은 게이지) -> 등록 모드 알약(등록된 글자 표시) -> 글자 = 저장·모드 끝. Esc = 취소, 그 밖의 키 = 모드 끝(키는 막음, OQ11), 알약 밖 누름 = 모드 끝. **Ctrl은 늘 떼야 켜짐**(Ctrl을 누른 채 글자 = Ctrl+W 같은 브라우저 키와 겹침) |
| OQ2(저장 내용) | 화면 가운데 지점(탁자 좌표) + 배율. 창 크기가 달라도 가운데·배율 같음 |
| OQ3(저장 범위) | 이 브라우저만, 탁자(hash)마다 따로 |
| OQ4(쓸 글자) | A~Z, `e.code`(한글 입력 상태도 같음). 숫자는 카드 이동 그대로 |
| OQ5(이동 방식) | `restoreCam`(짧은 애니메이션), 카드 선택 그대로 |
| OQ6(알림) | 위쪽 Snackbar: "A에 화면 등록" · "A에 등록된 화면 없음" · "A 등록 지움". 덮어쓰기 = 그냥 |
| OQ7(적용 범위) | 사용자 탁자(Table)만, PC만(폰 = BACKLOG), 단축키 끈 터미널은 안 받음. 관리 탁자 없음 |
| OQ8(입력 중 길게 누르기) | 입력칸·터미널 포커스면 **Shift도** 다 찬 뒤 떼는 순간 전환(그 사이 다른 키 = 취소, 키는 그대로) — 찾음-E1(입력칸 Shift, 아예 안 받음)을 대신함. Alt는 그대로(다 차는 순간) |
| OQ9(터미널의 Ctrl+Alt+글자) | **등록된 글자만** 탁자가 가져감, 등록 안 된 글자는 터미널 프로그램으로(알림 없음) |
| OQ10(등록 지우기) | 등록 모드 알약의 글자 칩 × (키보드 지우기 없음) |
| OQ11(모드를 끝낸 키) | 안 B = 글자 아닌 키(1·Enter·Shift+글자)는 **막고 모드만 끝**(그 키는 터미널·입력칸에 안 들어감, 포커스는 되돌림). 예외 = Ctrl+Alt 조합은 모드 끝 + 탁자 단축키로 처리. 시험에서 나옴: 포커스를 keydown 중에 되돌리면 그 키가 되돌린 곳에 입력됨(Enter = 명령 실행 위험) |

## 저장 모양
localStorage `nexus.user.desk.camSpots` = `{ "<탁자 hash>": { "A": { x, y, s, t } } }` — x·y = 화면 가운데의 탁자 좌표, s = 배율, t = 저장 시각. 글자가 다 지워지면 그 탁자 키도 지움

## 구현
| 곳 | 내용 |
|---|---|
| `feature/desk/camSpots.ts` | 순수 `spotLetter`·`toSpot`·`spotCam`(배율 0.2~2.5) + `spotStore`(hash·spots·reg) + `isSpotKey`(터미널이 넘길 키) + `saveSpot`·`dropSpot`·`goSpot` + 등록 모드 `toggleSpotReg`·`endSpotReg`·`bindSpotDesk`. 단위 시험 5 |
| `feature/desk/keyHold.ts` | `HoldKey`에 `'ctrl'`, `KeyHold.ready`(다 참·떼면 전환), 옵션 `onRelease(key, e)` = 누르기 시작할 때 물어 true면 뗄 때 전환. 단위 시험 3 더함 |
| `component/CameraTools.tsx` | `watchModeKeys`: Shift `TYPING` skip 없앰 -> `onRelease` = Ctrl 늘·Shift 입력 중 · fire ctrl = `toggleSpotReg`. `GaugePill` ctrl(청록 = secondary, `data-hold-ready`, "떼면 …") · `SpotPill`(`[data-spot-pill]`, 칩 `[data-spot-chip]`, × `[data-spot-del]`) |
| `pages/Table.tsx` | `bindSpotDesk(desk.hash, {board, notify})` · Ctrl+Alt 처리에 글자: 등록 = `goSpot`, 안 됨 + 터미널 안 = 그대로, 안 됨 + 밖 = 알림 |
| `process/util/keysOff.ts` | `passDeskKey` = `isDeskKey || isSpotKey`(updater 카드가 쓰는 `isDeskKey`는 그대로) |

- **순서 의존**: 등록 모드 키는 창 capture 단계에서 `preventDefault` + `stopImmediatePropagation` — 터미널(xterm)·탁자 Esc(카메라 모드 끄기)보다 먼저 받아야 함. 들어갈 때 포커스를 풀어(blur) 한글 조합도 안 시작되게 하고, Esc·글자로 끝나면 되돌림(알약 밖 누름·창 blur는 안 되돌림)

## 시험
- 12-07: typecheck·vitest 332(새 8: `camSpots.test.ts` 5·`keyHold.test.ts` 3) · 새 `scripts/check/f11-spots.mjs`(묶음 O, O1 등록 ~ O12 입력 중 Shift + O13 관리 탁자에 없음, `SPOT_STEPS=O4,O7` = 그 단계만) 전체 175/177 -> O9 시험 고침 19/19, O7 = OQ11 안 B로 제품 고친 뒤 `SPOT_STEPS=O4,O7` 69/69 · 회귀 `f10-selmode.mjs` 145/145(K5 입력칸 Shift 기대를 "떼면 켜짐"으로) · `f6-gesture` G,K 148/148
- headless로 못 본 것: 실제 한글 입력기, OS가 먼저 가져가는 조합(우분투 Ctrl+Alt+T 등), 알약 모양 -> 사용자 PC 확인

- 찾음-O1(한글 Shift, 사용자 PC 12-07): 한글 상태에서 Shift 길게 + 글자 = 선택 모드가 켜짐. 콘솔 기록 = 한글 조합 중엔 글자의 **keydown이 안 오고** `compositionstart` -> `input`(isComposing) -> `keyup`만 옴(Ctrl+글자는 조합 안 해서 keydown 옴). 고침 = `keyHold.ts` 누르는 동안 `compositionstart`·`input`·다른 키 `keyup`도 취소(Alt를 누른 채 마우스 = used 중은 제외). 단위 시험 2 + f11 O3·O12에 조합 흉내(keydown 없이 compositionstart·input) 3항목 -> `SPOT_STEPS=O1,O3,O12` 70/70 · f10 K 42/42

## 알려진 것
- Ctrl을 0.2초 넘게 누르면 게이지가 보임(Ctrl+클릭하려고 Ctrl을 먼저 누르고 마우스를 옮기는 동안에도). 누르는 순간 취소됨 = Shift와 같은 성질

## 작업Q(위치 판, 12-08 조율 끝 · 구현 전)
폰에서도 화면 등록·이동을 쓰게 하고 PC 키 흐름도 같은 판으로 바꿈. 시안(확정) = https://claude.ai/artifact/F92FbAKudYNRPYyWhhSMYY (Design 캔버스, 보드 `Main.dc.html` = 폰 · `PC.dc.html` = PC, 눌러 보기 됨. 원본 사본 scratchpad `spotmock/`은 재부팅 때 사라짐 → 캔버스가 원본)

| 번호(이름) | 답 |
|---|---|
| 이름·아이콘 | **위치** · `mdiMapMarkerMultipleOutline`(핀 여러 개), 폰(xs)은 아이콘만 |
| MQ1(버튼 자리) | 아래 알약의 **전체 보기 단추 자리를 [위치]로**, 전체 보기는 판 안 [전체]로 (PC·폰 같음) |
| MQ2(폰 글자 정하기) | 판 [+ 등록] -> A~Z 판에서 고름, 이미 쓴 글자(청록)를 고르면 덮어씀 |
| MQ3(PC·폰 같이 보기) | 이 브라우저만 저장(OQ3 그대로, 서버 저장 없음) |
| MQ4(이동 뒤 판, 개정) | 이동해도 **판 유지**. 닫기 = [위치] 다시 누름 · 판 밖 **탭**(움직임 없이) · × · Esc. 판 밖 **끌기**(화면 이동) = 판 유지 |
| 판 모양 | 알약 위 카드(폰 = 좌우 8px, PC = 폭 약 440 가운데): 머리 줄 [위치 · 안내 · (PC)Shift 표시 · × 끝 블록(오른쪽 벽 찰떡)] / 지도(카드·지금 보이는 영역 파란 상자·등록 위치 = 청록 점선 상자 + 글자, 누르면 이동, 작은 상자는 최소 30px, 큰 상자부터 깔아 작은 게 위) / 칩 줄(글자 = 이동 · × = 지움, 가로 스크롤) + 오른쪽 벽 묶음 [전체 | + 등록] |
| PQ1·PQ3(PC 여는 방법, 최종) | **Ctrl+Alt 길게(0.8초 게이지, 다른 모드 게이지 모양)** -> 다 찬 뒤 떼면 판 열림 + **유지**. 차는 중 다른 키 = 모드 취소 + **그 키는 터미널로**(막지 않음). Ctrl 단독 길게(옛 OQ1 등록 모드)는 없앰 |
| 판에서 키(PC) | 글자 = 등록된 글자면 이동, 없으면 지금 화면 등록 · **Shift+글자 = 덮어쓰기**(PQ2: 판 머리 줄 `Shift 덮어쓰기` 표시가 Shift 누르는 동안 청록으로 켜지고 안내가 "글자 = 덮어써서 등록") · **화살표 = 방향 이동** · Esc = 닫기 |
| 화살표 방향 이동(AQ2) | 지금 화면 가운데 기준, 누른 방향 ±45도 안(along >= 20 · cross <= along)의 등록 화면 중 점수(along + cross x 2) 최소로 이동. 없으면 알림 "그 방향에 등록된 화면 없음" |
| AQ1(판 없이 바로 이동) | **없앰** — 이동은 언제나 판을 열고. Ctrl+Alt+글자는 터미널로(옛 OQ9 대신, `isSpotKey` 통과 없앰). Ctrl+Alt+화살표·숫자(카드 이동)는 탁자 단축키 그대로 |
| 판 열린 동안 그 밖의 키(가정, 사용자 이의 없음) | 막고 판 유지. Ctrl+Alt+화살표·숫자 = 판 닫고 카드 이동 |
| PC 미니맵 | 오른쪽 아래 미니맵은 **카메라가 움직일 때만**(끌기·휠·배율·위치 이동) 나타나 멈춘 뒤 1.2초 지나면 사라짐, 마우스를 올리면 유지, 판이 열린 동안 안 나옴. PC 미니맵에도 등록 위치 표시(청록 점선) |
| 알림(OQ6 그대로) | 위쪽: "A 위치로 이동" · "A에 화면 등록" · "A에 덮어써서 등록" · "A 등록 지움" |

### 구현(12-08, 브랜치 `feat/spot-panel` · 빠른 진행안 · 작업 3만 Fable)
| 곳 | 내용 |
|---|---|
| `feature/desk/camSpots.ts` | 상태 `open·pick·shift`(옛 `reg` 없앰). `openSpotPanel`(포커스 풂 + 창 capture 듣기)·`closeSpotPanel(refocus)`·`toggleSpotPanel` · `goSpotBy`·`saveSpotBy`·`pickSpot`·`goSpotDir` · 순수 `spotInDir`(AQ2)·`spotRect`(지도 상자). `isSpotKey` 지움 |
| `component/SpotPanel.tsx`(새) | 판 화면 + 지도 `SpotMap`(`mapFit`·`spotBoxes`). 키 안내·Shift 표시는 `(hover: hover) and (pointer: fine)`일 때만 |
| `component/CameraTools.tsx` | 알약 `[data-spot-btn]`(사용자 탁자만, 관리 탁자는 [전체] 그대로) · `fitAllOn` · `SpotPill` 지움 · 게이지 `ctrlalt` · `MiniMap` `peek`(움직일 때만, `PEEK_MS` 1200, 관리 탁자는 예전대로 늘 보임) |
| `keyHold.ts` | `HoldKey` = `alt·shift·ctrlalt`(Ctrl 단독 없앰). 조합 = Ctrl + **왼쪽** Alt(`leftAlt` 기억, 순서 무관, 둘째 키 keydown에서 시작). Alt 게이지 중 Ctrl이 더해지면 조합으로 바꿔 처음부터. 먼저 떼는 키에 전환 |
| `pages/Table.tsx` | Ctrl+Alt+글자 처리 지움(AQ1) · `<SpotPanel>` · `<MiniMap peek>` |
| `process/util/keysOff.ts` | `passDeskKey` = `isDeskKey`만 |

- **순서 의존(작업Q)**: 창 capture keydown은 등록 순서대로 돎 = keyHold(Table 마운트) -> 판(열 때 등록). 판이 열린 동안 keyHold는 `skip`으로 Ctrl+Alt 조합만 받음(Shift = 판의 덮어쓰기 키라 선택 모드 게이지가 뜨면 안 됨). 판 keydown은 `stopImmediatePropagation`으로 터미널·탁자 keydown(Esc·카드 이동)보다 먼저 끊음. 예외 = Ctrl+Alt+화살표·숫자는 판을 닫고 그대로 넘김
- 판이 열린 동안 `preventDefault` 안 하는 키 = Ctrl·Meta 조합·F1~F12(브라우저 단축키는 살림, 탁자·터미널에는 안 넘김)
- 판이 열린 채 포커스가 입력칸·터미널로 들어가면(`focusin`) 판 닫힘 — 한글 조합은 keydown 없이 들어가 판이 막을 수 없음(찾음-O1과 같은 성질)
- 차는 중 다른 키 = keyHold가 `off()`만 하고 막지 않음 -> 터미널이 그대로 받음
- 판 밖 탭 판정 = pointerdown~up 사이 8px 넘게 안 움직이고 한 손가락, 시작점이 `[data-spot-panel]`·`[data-spot-btn]` 밖
- data-* 약속표 = 시험 지시문에 있던 것: `data-spot-btn·panel·close·shift(data-on)·hint·map·view·box·chip·del·empty·fit·add·pick·letter(data-used)·pick-cancel`, `data-hold-gauge="ctrlalt"`(`data-hold-to` spot / spot-off), `data-minimap`·`data-minimap-spot`
- 시험: 단위 = `camSpots.test.ts`(spotInDir)·`keyHold.test.ts`(조합 4)·`kbCamMemo.test.ts`(폭별 4) / 화면 = `scripts/check/f11-spots.mjs`(Q·QM 묶음, 12-08 새로 씀)·`f6-memo.mjs`(K 묶음)

# REF — 작업O(화면 글자 등록)

> 이력 → `history/cam-spots.md` / 현재 진행 → `CURRENT.md` / 키 길게 누르기 바탕 = `REF-select-mode.md` "키 토글" · 카드 단축키(Ctrl+Alt+화살표·숫자) = `REF-react-rework-f3.md` 단축키-1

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

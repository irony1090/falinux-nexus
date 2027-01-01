# REF — ES(화면 가장자리 맞춤) · HK(머리 띠 키보드) (2027-01-01 구현·폰 확인·마감)

> → 이력 `history/edge-snap.md` · → 진행 `CURRENT.md` · 구역 맞춤 = `REF-fling.md` · 가장자리 밀기 = `REF-camera-mode.md` · 시안 https://claude.ai/artifact/S1Cu5bny98enHgoKZfFRuF (먼저 것, 버림: https://claude.ai/artifact/9vk4QM6zjb5Wa5TrW4WDbN)

## 결정 (01-01 사용자와 시안으로)
| 번호(이름) | 결정 |
|---|---|
| CS1(켜지는 때) | 머리 띠를 누른 채 **0.6초** 가만히(8px 안). 안 끌고 누르고만 있어도 켜짐(화면 끝에서 눌러도). 끌다 멈춤도 같음, 단 끌다가 화면 끝 28px 안에서 멈추면 지금처럼 화면 밀기 |
| CS2(칸) | 가장자리 **64px** 띠 전부: 각 변 양 끝 1/4 = 귀(화면 1/4), 가운데 = 1/2. 한가운데 점(반지름 34px) = 1/4 크기 가운데. 들어가면 바로 미리보기, 놓으면 맞춤 |
| CS3(되돌리기) | 끌어내면 맞추기 전 크기로 |
| CS4(화면을 따라가나) | 놓는 순간의 화면으로 한 번만 |
| CS5(표시) | 맨 끝 가는 선 4px + 흐린 점. 켜지면 놓을 때까지 화면 밀기 없음 |
| 실수 방지 | 켜질 때 이미 손 밑에 있던 칸은 벗어났다 오거나 0.6초 더 머물러야 골라짐. 움직이지 않고 떼면 탭 |
| 먼저 쓰는 것 | 공유 구역 -> 등록한 위치(A~Z) -> 화면 가장자리. 던지기는 그대로 |
| 안 함 | 여러 장 같이 끌기 · 이동 모드 · 방문자(서버가 주인만 허용) · 둘째 손가락 크기 조절이 시작되면 끔 |

## 저장
- **서버 변경 없음**: `POST /boards/:hash/cards/area`(주인만)에 열쇠 `screen`. 한가운데는 서버 칸 이름이 없어 `full`로 저장(자리는 프론트가 준 값 그대로)
- 칸 여백 = 카드 맞춤과 같음(옆·위 0, 아래 32), 칸 사이 = 탁자 기준 8 → `REF-desk-space.md`. 저장 크기는 오른쪽·아래 끝을 반올림한 자리까지로 셈(크기만 따로 반올림하면 끝이 1px 넘침)

## HK(머리 띠 탭 = 가상 키보드 안 띄움, 01-01 사용자 요청)
- **원인(재현함)**: 폰 브라우저가 손가락 근처의 누를 수 있는 것으로 대상을 옮김(TD1과 같은 현상) → 머리 띠 아래쪽을 누르면 바로 밑 터미널·폴더 경로 칸에 포커스가 감
- **고침**: `gesture.ts` `strayHead` — 손가락은 머리 띠(`data-board-grip-to`)인데 대상이 그 밖이면 그 손가락의 `touchend`를 막아 mousedown(포커스)이 안 생기게. 순서 의존: pointerup이 touchend보다 먼저
- 남은 포커스: 머리 띠 탭이면 `tapFocus.ts` `dropInputOnHead`가 풂. 지금 키보드로 쓰는 카드의 머리 띠는 그대로(작업J)

## 구현
| 무엇 | 어디 |
|---|---|
| 칸 계산(ES1) | `feature/desk/zone/edgeSnap.ts` `edgeSlotAt`·`edgeCell`, 숫자 `EDGE_BAND` 64·`EDGE_STILL_MS` 600·`EDGE_DOT` 34 |
| 켜지는 때(ES2) | 보드 prop `still {ms, can, ready, end}`(없으면 예전과 같음) · `Board.tsx` `stillArm`·`stillMove`·`stillOff` · `gesture.ts` `grabAt`·`grabLost` |
| 놓기(ES3) | `edgeSnap.store.ts` `openEdge`·`moveEdge`·`dropEdge`, 열쇠 `screen`, 연결 = `Table.tsx` `edgeStill`·`onDragOver`·`onDrop` |
| 표시(ES4) | `zone/EdgeMarks.tsx` |
| 시험 | `scripts/check/f24-edgesnap.mjs` `ONLY=es-label,hk,es-pc,es-phone,kb,es-first,es-off,es-save`(나눠서 동시에) |

### 어기면 안 되는 것
- `moveEdge`는 `hoverSnap` 뒤, `dropEdge`는 `dropSnap` 뒤(구역 -> 위치 -> 가장자리)
- 켜지고 안 움직인 채 떼면 탭 = `last`(끌기 시작 뒤의 포인터)가 없으면 칸을 안 고름
- 놓은 자리가 공유 구역과 절반 넘게 겹치면 그냥 놓은 것과 같이 그 구역 카드가 됨(서버 `zoneOf`)
- EB(부모 라벨이 머리 띠를 덮음, 01-01 고침): 머리 띠 탭 뒤 1.5초 동안 라벨이 누름을 가져가 끌기가 안 됐음. `cardNav.ts` `placeLabels`의 `head`(포커스 카드 머리 띠, 50% 아래면 이름표 띠) = 라벨이 12px 넘게 떨어져 가까운 위·아래로 비킴(`offHead`). 이동 모드(포커스 없음)는 예전 자리
- EA(01-01 사용자 승인): 끝에서 시작한 끌기·구역 벽 후보처럼 **안 밀리는 채** 끝에서 0.6초 멈추면 맞춤이 켜지고 놓을 때까지 안 밀림 = 정한 동작. CS1의 "화면 끝 28px = 밀기"는 실제로 밀리는 중일 때만
- 공유 구역이 먼저인 것은 구역 벽 36px 안일 때만(`snap.ts` `EDGE`). 벽에서 먼 구역 안은 화면 칸 크기 + 그 구역 카드

## 버린 방법
| 방법 | 이유 |
|---|---|
| 끄는 내내 9곳 표시 | 걸리적거림 |
| 큰 표시 9개(첫 시안) | 사용자 "너무 눈에 띄어서" |
| 표시가 뜬 뒤에도 표시 밖 가장자리는 밀기 | 사용자가 켜지면 밀기를 막아 달라고 함 |

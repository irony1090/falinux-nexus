# REF — 선택 모드 + 길게 눌러 모드 토글 (작업E, 2026-12-06~)

> **12-09 이동 모드로 합쳐짐**(카메라 모드 + 위치 판, 여는 키 = Alt 길게·두 번, 선택 모드 키 = Ctrl, Ctrl+Alt 키 없앰) → `REF-move-mode.md`가 이 문서의 키·나가기·판 결정을 대신함

> → 이력 `history/select-mode.md` · 카메라 모드(같은 알약·몸짓 틀) `REF-camera-mode.md` · → `CURRENT.md`

## 배경
사용자(12-06 저녁, "가능하다면"): 기본 모드에서 두 번 탭 뒤 위아래가 아닌 방향으로 끌면 카드를 여러 장 고르고, 고른 카드의 **헤더를 잡고 한꺼번에** 옮기고 싶다. 이어서: 카메라 모드와 따로 **`선택 모드`**라는 이름으로, 켜면 카메라 모드처럼 아래 가운데 물방울(배율 알약)이 모양을 바꾸고 **색으로도 구분**. 또 Alt(카메라)·Shift(선택)를 **토글**로 — 조금 길게 누르면 바뀌고, 누르는 동안 물방울에 **전환 게이지**를 실시간으로.

가능 판단: 됨. 보드에 이미 선택 모드가 있음(`board/view/Board.tsx` props `selecting`·`canSelect`·`onToggle` — GP9, 고른 것 전부 같이 끌기, 지금 탁자에선 안 씀). 서버는 카드 한 장씩 옮기는 `PATCH /cards/:id`뿐 -> 여러 장 한 번에 옮기는 API를 더함.

## 사용자 결정 (12-06, 전부 "추천대로")
| 번호(이름) | 정한 것 |
|---|---|
| S1(고르는 몸짓) | 두 번 탭 뒤 옆으로 끌기 = 사각형, **걸친 카드도** 고름. PC = Shift(아래 K·G 줄) |
| S2(고른 상태) | 바탕 탭·Esc = 모두 풂, 카드 탭 = 더하기·빼기 |
| S3(같이 옮길 때 맞춤) | 구역 맞춤·칸 맞춤 **안 함**, 고른 카드를 모양 그대로 평행 이동 |
| S4(구역) | 구역 경계를 넘으면 카드마다 놓인 자리의 구역을 따름 |
| 색 | 카메라 모드 = 파랑(`REF-camera-mode.md` Q5(배치) C안), **선택 모드 = 초록**. 고른 카드 고리도 초록 |
| M1(들어가는 법) | 폰 = 기본 모드 두 번 탭 뒤 옆으로 끌기(사각형으로 고르며 바로 들어감) + 탁자 길게 누르기 메뉴 `선택 모드`. PC = Shift(G줄) |
| M2(모드 안 몸짓) | 카드 탭 = 고르기·빼기만(폴더 열기 등 없음), **바탕 한 손가락 끌기 = 사각형으로 더 고르기**, 화면 이동·확대 = 두 손가락 |
| M3(알약 모양) | 켜면 `[N장 고름] [모두 풀기] [선택 모드 X]`, 0장이면 `모두 풀기` 흐림 |
| M4(나가기) | X·Esc·메뉴. 옮긴 뒤에도 모드에 남음(카메라 모드 Q3(나가기)와 같음) |
| 옮기기 | 고른 카드의 **헤더를 잡고 끌면** 고른 카드 전부 같이 |
| 기본 모드 두 번 탭 | 지금 = 방향 없이 끌면 확대(`dtzoom`) -> **위아래 = 확대, 옆 = 고르기**(카메라 모드 Q1(두 번 탭 방향) 판정 `AREA_AXIS` 20°·`DECIDE_PX` 10px 그대로) |

### 키 토글 (Alt = 카메라, Shift = 선택)
- 지금 코드: **Alt 누르는 동안만** 카메라 모드(`feature/desk/altHold.ts` `watchAltHold`, 왼쪽 Alt만, 다른 키 같이 = 취소, Windows 메뉴 포커스는 keydown/keyup `preventDefault`로 막음). Shift는 아직 없음(Claude 제안이었음)
- 사용자 안: 짧은 한 번 누름(K1 안, 버림 — 글 치다 실수로 켜짐) 대신 **조금 길게 누르면 토글 + 누르는 동안 게이지**

| 번호(이름) | 정한 것 |
|---|---|
| G1(게이지 시간) | 0.2초 뒤 게이지 보이기 시작, **0.8초**에 전환. 그 전에 떼면 취소 |
| G2(누르는 동안 마우스) | 지금의 "누른 채 끌기 = 누르는 동안만"은 남김. 누르는 동안 마우스를 쓰면 게이지 취소, 떼면 꺼짐 |
| G3(게이지 모양) | 물방울이 왼쪽부터 모드 색(파랑·초록)으로 차오름 + `카메라 모드 켜기…` 글자, 다 차면 그 모드 알약으로 바뀜 |
| G4(끄기) | 켜진 모드에서 같은 키 길게 = 게이지 거꾸로 줄며 꺼짐. 알약 X·Esc·메뉴도 그대로 |
| K3(서로 바꾸기) | 모드는 하나만. 카메라 모드 중 Shift 길게 = 선택 모드로 넘어감 |
| 조합 | Alt+B·Shift+A처럼 다른 키를 같이 누르면 그 순간 게이지 취소(지금 Alt 규칙과 같음) |

## 시안 (12-06 밤)
- https://claude.ai/artifact/CZBD1RqNPighzEsmqefpKH (Design 캔버스) — ① PC 탁자(Play, 오른쪽 '시안 조작' Alt·Shift 키를 길게 눌러 게이지·모드 전환, 사각형 고르기·카드 누르기·헤더 같이 옮기기·두 번 누르고 옆 끌기·길게 누르기 메뉴) ② 게이지 단계(켜기·끄기·서로 바꾸기·취소) ③ 폰 4장면(들어가기·고르기·같이 옮기기·메뉴)
- 시안에서 정한 것(12-06 사용자 "그대로 해도 돼"로 확정): 초록 = `#2E7D32`(흰 글자 5:1, 테마 success `#4CAF50`은 2.8:1이라 못 씀) · 고른 카드 = 초록 고리 + 헤더 옅은 초록 · 끄는 동안 원래 자리 점선 · 선택 모드 알약에 배율 칸 없음(M3 그대로) · 폰 알약 = `[✓ N장][모두 풀기][아이콘 X]`(카메라 알약처럼 글자 줄임) · **고르지 않은 카드의 헤더를 끌면 그 카드만 옮김**(= Q2)
- 확인 못 한 것: 길게 누르기·두 번 누르기는 브라우저 도구로 흉내가 안 돼 Claude가 눌러 보지 못함(단추 클릭·렌더만 확인)

### 시안 뒤 결정 (12-06 밤, 사용자 "그대로 해도 돼" · "둘다 추천대로 빠른안으로")
| 번호(이름) | 정한 것 |
|---|---|
| 시안 | 그대로 확정 |
| Q2(고르지 않은 카드 헤더) | 선택 모드에서 안 고른 카드 헤더를 끌면 **그 카드만** 옮김(보드 GP9는 지금 고름에 더해 같이 옮김 -> 탁자에서는 바꿈) |
| Q3(초록 색) | `#2E7D32`, 테마에 `select` 색으로 등록 |
| Q4(고를 수 있는 카드) | 옮길 권한이 없는 카드는 사각형에 걸려도 안 고름 |
| Q5(같이 옮기기 실패) | 한 장이라도 거절되면 전부 되돌림(서버 한 트랜잭션) |

### 구현 계획 (빠른 진행안, 브랜치 `feat/select-mode`)
| 작업 | 누가 |
|---|---|
| 1 서버 `POST /boards/:hash/cards/move {moves:[{id,x,y}]}` -> `{cards}`(지시문 scratchpad `selmode-server.md`) | Opus herdr 칸 w7:p6 |
| 2 키 길게 누르기(Alt·Shift, 0.2초 보임·0.8초 전환) | 메인 Opus |
| 3 모드 하나로(카메라·선택 서로 바꾸기)·선택 알약·게이지 알약·테마 `select` | 메인 Opus |
| 4 보드 몸짓(`gesture.ts`·`Board.tsx`) | 메인 **Fable로 전환 요청 뒤** |
| 5 탁자 연결(`Table.tsx`) | Fable(4에 이어서) |
| 6 시험(typecheck·vitest·Go·새 `f10-selmode.mjs`) | Sonnet xhigh herdr 칸 |

### 구현 진행 (12-06 밤, 커밋 전 — 전부 브랜치 `feat/select-mode` 작업 트리)
| 작업 | 상태 · 요점 |
|---|---|
| 1 서버 | **끝**(herdr 칸 Opus). `card.go` `moveCards`(새) · `placeAt`(`placeCard`에서 자리·크기·구역·방문자 판정을 뺌, 두 핸들러가 같이 씀, `placeCard` 동작 그대로) · `refreshAccess`(`relevel`에서 자격 다시 읽기만 뺌) · `board.go` 라우트 한 줄. 탁자 행 잠금 -> 카드 행 id 오름차순 잠금(순서 의존 주석). x·y 빠지면 400(계약에 덧붙임). 시험 = `scripts/check/supervisor/zones.py` 새 묶음 `move`(`ONLY=move`) 58/58, 회귀 `ONLY=cards,snap zones.py` 381/381 · `ONLY=place,size cards.py` 97/97, gofmt·vet·go test 깨끗. 못 본 것 = 터미널 카드 구역 이동(`reconcileProcCards`, worker 필요). **커밋 전에 메인이 diff를 읽기로 함** |
| 2 키 길게 누르기 | **끝**. `feature/desk/keyHold.ts`(`watchKeyHold`, `HOLD_SHOW_MS` 200 · `HOLD_FIRE_MS` 800, 상태 `{key, held, gauge, used}`)가 `altHold.ts`를 대신함(옛 파일·시험 `git rm`). 시험 `keyHold.test.ts` 9개. 정한 것: **Shift를 누른 채 마우스 = 그냥 취소**(누르는 동안만 모드는 원래 있던 Alt만 — 터미널 Shift+클릭 선택 늘리기를 막지 않게, 사용자에게 알림) · 전환하면 그 누름은 끝(뗄 때까지 자동 반복 무시, 끈 모드가 일시 모드로 남지 않게) · `wheel`도 마우스 사용으로 봄 · 왼쪽 Alt keyup은 늘 `preventDefault`(전환 뒤에도 Windows 메뉴 포커스 막기) |
| 3 모드·알약 | **끝**. `feature/desk/deskMode.ts`(`camModeStore`를 여기로 옮김 + `selModeStore{on, picked}` + `keyHoldStore` + `setDeskMode`·`togglePick`·`addPicks`·`clearPicks`·`keepPicks`). `CameraTools.tsx`: `setCamMode`·`setSelMode`(켜면 다른 모드 꺼짐, 끄면 그 모드일 때만), `watchModeKeys`(옛 `watchCamAlt`), `camActive` = 카메라 켬 또는 Alt 누르는 중, `SelPill`(`data-sel-pill`·`data-sel-count`·`data-sel-clear`·`data-sel-toggle`), `GaugePill`(`data-hold-gauge`·`data-hold-to`, CSS keyframes로 600ms 채움/줄임), `CamFrame` = 초록 테두리 `data-sel-frame` + 안내 `data-sel-hint`. 테마 `tokens.ts` `select`·`onSelect`(밝게 `#2E7D32`/흰, 어둡게 `#66BB6A`/`#0B1A2E`). `Table.tsx`: 새 이름으로 바꿈, Esc·탁자 떠남 = `setDeskMode('normal')`. typecheck 깨끗 · vitest 298/298. **화면 확인은 아직**(Alt 게이지가 예전 Alt 누름 0.2초 파란 알약을 대신함) |
| 4 보드 몸짓 | **끝**(Fable, 12-06 밤). 아래 "4·5번에서 정한 것" |
| 5 탁자 연결 | **끝**(Fable). typecheck 깨끗 · vitest 311/311(몸짓 시험 13개 더함) |
| 6 시험 | **끝**(Sonnet xhigh 칸, 12-06 21:10). 새 `apps/frontend-react/scripts/check/f10-selmode.mjs`(임시 환경 5051·5062, `ONLY=K,S,M,D,T,R,L`) **142/142**(건너뜀 없음, 구역·방문자 포함) · typecheck 깨끗 · vitest 311 · go vet·test 통과 · `f6-gesture.mjs` 전체 182 통과/14 실패 -> 14개는 전부 Alt 항목(GA2~GA11)이 "0.2초 파란 알약"을 기대해서(지금은 게이지) -> 칸이 기대값을 새 동작에 맞춰 G 116/116. 스크린샷 `scripts/check/out/f10/look-*.png` 메인이 직접 봄(밝게·어둡게 고리·머리 띠, 원래 자리 점선 정상) |
| 시험에서 나온 것(12-06 밤 마감 때 처리) | 찾음-E1(입력칸 Shift) = **고침**: 글자 입력칸·터미널(숨은 textarea)에 포커스가 있으면 Shift 길게 누르기를 안 받음(`CameraTools.tsx` `TYPING`, Alt는 그대로 어디서나) / 찾음-E2(작은 사각형 미리 고리) = **고침**: `Board.tsx` `areaHit`가 `AREA_MIN`보다 작으면 없음 / 찾음-E3(끄는 표시 색, 같이 끄는 중 손가락 꺾쇠·점이 파랑) = 그대로 둠(BACKLOG). 다시 확인 `ONLY=K,S f10-selmode.mjs` 70/70(두 항목을 검사로 넣음) |
| 서버 diff 읽기 | **끝**(Fable): `placeAt`이 옛 `placeCard` 판정과 같음 · 잠금 순서(탁자 행 -> 카드 행 id 오름차순) · 카드마다 조작 이상 확인 · 바뀐 카드만 신호. 문제 없음 |
| 개발 desk 8022 | 12-06 20:39 새 서버 코드로 재시작(`POST /api/boards/x/cards/move` = 401 = 라우트 있음), 개발 worker 다시 붙음 -> test1에서 바로 확인 가능 |

### 4·5번에서 정한 것 (12-06 밤, Fable)
- **보드에 탁자 방식 선택 모드를 따로 둠**: 옛 GP9(`selecting`·`canSelect`·`onToggle`, 쓰는 곳 없음)는 그대로 두고 props `selectGrab`(탁자 방식) · `dblSelect`(기본 모드 두 번 탭 옆 끌기) · `onSelectRect(ids)` · `onSelectNone()` · 겉모양 `look.select {color, fill, width}`를 더함. GP9와 다른 점 = 카드 안 누름을 전부 보드가 가져감(몸통 `data-board-ui`도) / `canGrab` 자리(머리 띠)만 끌림 / 안 고른 카드는 그 카드만(Q2) / 그 밖 끌기 = 고르기 사각형 / 바탕 탭 = 모두 풂 / 바탕 길게 누르기 메뉴·오른쪽 클릭 메뉴는 열림 / 체크 표시 대신 초록 고리 + `data-board-picked`(머리 띠 옅은 초록은 `Table.tsx` 루트 `sx`)
- **카드 몸통에서 시작한 끌기 = 고르기 사각형**(시안에 없던 것, Claude가 정함 — 카드가 화면을 덮은 폰에서도 사각형을 그릴 수 있게. **12-06 밤 사용자 "괜찮네 그대로 둬도 될듯"으로 확정**)
- **Esc = 한 번에 모두 풀고 선택 모드도 끔(지금 그대로)** — 12-06 밤 사용자가 "Esc로 모두 해지"를 말해 '고른 게 있으면 풀기만, 한 번 더 = 나가기' 안을 물었으나 "지금 유지"로 정함
- 몸짓(`gesture.ts`): 옵션 `select()`·`dblRect()`, `camDown`을 `takeDown(e, p, sel?)`으로 합침(카메라 = 카드 위도 바탕 누름 / 선택 = 누른 항목 유지·두 번 탭 없음), `rectMove`·`rectEnd`에 `pick`(고르기 사각형인지) 인자. 순서 = 카메라(Alt 누르는 중 포함) -> 휠 버튼·Alt 끌기 -> 선택. 선택 모드 탭은 두 번 탭으로 안 이어짐(`lastTap` 버림), 누름 뒤 click 먹음(카메라와 같음)
- 선택 모드도 `data-board-cam`을 붙임(카드 안 `touch-action: none` + 터미널 터치 스크롤 끔 `touchScroll.ts`) — "카드 안 터치를 보드가 가져가는 모드" 표시로 같이 씀
- 선택 모드에서는 카드에 `selected`를 안 넘김(터미널 입력 표시 등 카드 반응 없음), 크기 손잡이 없음(GP9와 같음)
- 사각형: 16px(`AREA_MIN`)보다 작으면 아무 일 없음(기본 모드면 모드도 안 켬). 걸친 카드가 없어도 기본 모드 두 번 탭 옆 끌기는 선택 모드를 켬(0장)
- 같이 옮기기: 끄는 카드만 16px 격자에 맞추고 나머지는 같은 차이(= 격자 위 그대로). `Table.tsx` `onItemsChange`가 자리 patch 2개 이상이면 `desk.store` `moveCards`(먼저 화면 반영, 맞춘 카드는 맞춤 풀고 전 크기, 실패 = 알림 + 그 카드들 다시 읽기) -> `desk.api` `moveCards(hash, moves)`. **같이 옮길 때(`d.group` 있음)만 구역 맞춤(`hoverSnap`)을 건너뜀** — 선택 모드에서 한 장만 옮기면(고른 게 1장, 또는 안 고른 카드) 평소처럼 맞춤·풀기
- 고름 정리: `desk.cards`가 바뀔 때 `keepPicks`(없어짐·치움·조작 권한 없어짐 = 뺌). 몸통 `onPick`(React capture)은 선택 모드면 무시
- 탁자 메뉴 `선택 모드`/`선택 모드 끝내기`(아이콘 `mdiSelectionMultiple`)

### 4·5번 할 때 볼 것 (12-06 밤 코드 조사)
- 보드 GP9 선택 모드 = `board/view/Board.tsx` props `selecting?: ReadonlySet<string>`·`canSelect`·`onToggle`(82~84줄). 850~851줄: 고를 수 있는 **안 고른 카드를 끌기 시작하면 `onToggle`을 불러 고름에 더하고 같이 옮김**(C4 Q1) -> Q2(그 카드만)로 바꿔야 함(탁자용 옵션 또는 동작 변경, 다른 사용처 확인). 선택 모드에선 길게 누르기 메뉴·두 번 탭이 꺼져 있음(808·1035·1082줄) -> M4(나가기) 메뉴 `선택 모드 끝내기`는 바탕 길게 누르기로 열려야 하므로 확인
- 몸짓 = `board/core/gesture.ts`: 모드에 이미 `'rect'`(구역 그리기 `rectArmed`·카메라 영역) 있음. 388~402줄: 두 번 탭 후보(`dtCandidate`)가 처음 `DECIDE_PX`(10px) 움직임이 세로 20°(`AREA_AXIS`) 밖이면 영역, 안이면 `dtzoom`. 카메라 모드는 `camDown`(320줄~)으로 따로. 할 것: 기본 모드 두 번 탭 + 옆 = 사각형 고르기로 **선택 모드 진입**, 선택 모드 바탕 한 손가락 끌기 = 사각형(걸친 카드도, 더하기), 바탕 탭 = 모두 풂, 두 손가락 = 이동·확대
- 탁자 = `pages/Table.tsx`: 끝난 자리 저장은 `onItemsChange`(~280줄, 카드마다 `moveCard`·`unsnapCard`) -> 여러 장이면 새 API(프론트 `desk.api.ts`에 `moveCards(hash, moves)` 추가). `menuFor`(~350줄)에 `선택 모드`/`선택 모드 끝내기`. 몸통 누르기 `selectRef`(~295줄, React capture `onPick`) -> 선택 모드면 `togglePick`(Q4: `canOperate`만). `canGrab = inHead`(헤더만 잡힘). 카드가 닫히면 `keepPicks`. 고른 카드 초록 고리(보드 `ItemContext.selected`·카드 그리는 쪽)
- 방문자 구역 밖 판정 `outOfZone`은 이미 `d.group`(같이 끌리는 카드)을 봄

## 마감 (12-06 밤)
- 사용자 test1 확인 "좋아 맘에든다" · Q1(두 번 탭 방향) "판정 좋아"(확정, `AREA_AXIS` 20°·`DECIDE_PX` 10px 그대로) -> 작업H(맞춤 여백, `REF-camera-mode.md`)와 같이 브랜치 `feat/select-mode` 커밋 -> master `--no-ff` 머지(해시 = `CURRENT.md`). 푸시·빌드·배포는 안 함(사용자 "머지까지만")
- 남긴 것 = `BACKLOG.md` "파트(React 탁자 프론트)에서 미룬 것": 찾음-E3(끄는 표시 색) · 낡은 시험 3건

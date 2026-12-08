# REF-desk-1208 — 탁자 손질 12-08 잔일(탁자 이름·지우기 메뉴 · 휠 가속 확대)
→ history/desk-1208.md · → CURRENT.md · 같은 파트: REF-cam-spots.md "작업Q" · REF-kb-cam-memo.md

## 마감(12-08 오후)
- 커밋 `e0c1b71` · dev 머지 `50c04c1` · master 머지 `f4a6325` + 태그 `supervisor-261208-panel` · 빌드 `261208-panel` = test3 교체, 집 서버 묶음 `home-update/261208-panel` → `REF-home-deploy-updater.md`
- 이 파트에서 같이 한 것: 작업Q(위치 판, `REF-cam-spots.md` "구현(12-08)") · 큰 화면 키보드 기억(`REF-kb-cam-memo.md` KQ0~KQ2) · 작업 7·9·10(이 파일)

## 작업 7 탁자 이름 바꾸기·지우기 (12-08 구현, 브랜치 `feat/spot-panel`)
서버 API는 S1 때부터 있었고(`PATCH /boards/:hash` 이름 max 64·앞뒤 공백 자름 / `DELETE /boards/:hash` 기본 탁자 거절, 카드·구역 같이 지움, 실행 중 process 터미널 카드는 기본 탁자로 옮김 → `REF-react-rework-s1.md`·`-s2.md`) 화면에 버튼만 없었음

| 번호(이름) | 결정 |
|---|---|
| DQ1(버튼 자리) | 탁자 고르기 메뉴(왼쪽 아래 알약) 맨 아래, 구분선 뒤 "이 탁자 이름 바꾸기"·"이 탁자 지우기". **지금 보는 내 탁자 + 기본 탁자 아님**일 때만 |
| DQ2(확인 방법) | 지우기 = 확인 창 [취소 \| 지우기(빨강)], 기본 포커스 취소. 지운 뒤 `/`(기본 탁자) |
| RQ1(기본 탁자) | 기본 탁자는 이름 바꾸기도 숨김(사용자, 추천과 달랐음) |
| RQ2(빈 이름) | 비워도 저장 = "이름 없는 탁자"로 보임 |
| BT3(지우기 문구) | 모아 보기(root) 카드는 빼고 셈: "카드 N장, 구역 M개가 같이 지워집니다." / 터미널이 있으면 "터미널 카드 K장은 실행 중이면 기본 탁자로 옮깁니다." / 없으면 "빈 탁자입니다." + "되돌릴 수 없습니다." |
| D1(지우기 문구의 터미널 카드) | BT3 뒤 시험이 짚음 -> 사용자 "진행"(추천대로): "카드 N장"에서 터미널도 뺌, 터미널 문장 = "터미널 카드 K장은 실행 중이면 기본 탁자로 옮기고, 끝났으면 지웁니다.", 터미널만 있으면 "빈 탁자입니다." 안 씀 |

- 구현: `feature/desk/component/DeskFooter.tsx` `MemberBoardPill`(`cur`·`named`) · `RenameBoard` · `DeleteBoard`. data = `data-board-rename`·`data-board-delete`·`data-board-rename-dialog`(+`-ok`)·`data-board-delete-dialog`(+`-ok`)
- 알약 이름은 **탁자 목록(`boardsStore`) 것**을 씀 — 이름을 바꾸면 목록만 다시 읽고 `deskStore.board`는 안 바뀌므로(headless에서 옛 이름이 남던 것)
- 시험에서 나와 고친 것: BT1(창 안 길게 누르기) = `keyHold`가 창 capture라 Dialog `stopPropagation`보다 먼저 돎 -> 이름 창에서 Ctrl+Alt 길게 = 뒤에서 위치 판 + 글자 등록(Shift·Alt 길게도 모드 켜짐, 예전부터 모든 창) -> `CameraTools` `watchModeKeys` `skip`에 `[role="dialog"]` 안 키 무시 · BT2(Enter 뒤 메뉴) = 창이 keydown 중 닫혀 포커스가 알약 단추로 간 뒤 같은 Enter가 메뉴를 엶 -> `preventDefault`
- 시험 = `apps/frontend-react/scripts/check/f12-boards.mjs`(묶음 B, `B_STEPS=B2,B8`), 12-08 칸 작성

## 작업 9 휠 가속 확대 (12-08 결정·구현)
사용자: "휠 한 칸이 너무 크다 -> 정해진 배수보다 가속도: 한 칸씩은 미세, 빠르게 굴리면 점점 빨라지게. 휠만, 모바일 핀치는 그대로"

| 번호(이름) | 결정(추천대로) |
|---|---|
| WA1(한 칸 크기) | 한 칸만 = 약 8%(지금 약 25% = `WHEEL_GAIN` 0.0022 x 100px = log 0.22) |
| WA2(최대) | 빠르게 연달아 = 최대 약 30%/칸 |
| WA3(가속 기준) | 최근 0.2초 휠 속도(px/ms). 방향 바뀜·0.25초 쉼 = 한 칸 크기부터 |
| WA4(터치패드) | 두 손가락 스크롤(휠 이벤트)도 같은 규칙. 터치패드 핀치(브라우저가 Ctrl+작은 휠로 보냄, `wheelGain` 큰 배율)는 그대로 |
| WA5(범위) | 보드 공통 = 사용자·관리 탁자. 카드 안 창 크기 휠(`BoardWindow`)은 그대로 |

- 자리: `board/core/gesture.ts` `onWheel`(`h.zoom(Math.exp(-e.deltaY * k * wheelGain(e)))`) · `wheelGain`. `Zoom.wheel`(배수 옵션, `Board.tsx:1016`)은 고정 배수라 이번엔 안 씀
- 값은 test1에서 사용자가 써 보고 조정(감각 문제)
- **구현(12-08)**: `gesture.ts` `wheelAccel()`(보드마다 하나, `onWheel`이 부름) = 1px당 log 배율을 `ln(1.08)/100`부터 `ln(1.3)/100`까지 속도로 선형 보간. 속도 = 최근 200ms 휠 양 합(이번 것 포함) / 200ms, 0.5px/ms(한 칸) 이하 = 최소, 2px/ms(0.2초에 네 칸) 이상 = 최대. 시각 = `e.timeStamp`. 핀치 판정 `isPinchWheel` = Ctrl + deltaMode 0 + 0 < abs(deltaY) < 100(이때만 옛 `wheelGain`). `WHEEL_GAIN`·`wheelGain`은 `BoardWindow`·`Zoom.wheel`이 그대로 씀
- 시험: 단위 `gesture.test.ts`(가속·방향·쉼·핀치) 59/59. 실제 브라우저 = `f6-gesture.mjs` 기대 갱신 + 묶음 W(휠 가속) W1~W6(칸)
- **시험 뒤 고침(12-08)**: WT2(Ctrl+휠 핀치 경계) = 핀치 판정 경계 100 -> `NOTCH_LOG / TRACKPAD_GAIN`(약 22). 100이면 한 칸이 53·80으로 오는 마우스의 Ctrl+휠만 옛 큰 배율(1/1.246)로 갔음. 22 = 옛 `wheelGain`이 이미 "마우스 한 칸" 양으로 바뀌던 값, 실제 핀치 값은 대개 10 미만
- 남은 감각 문제: 휠 한 칸이 100이 아닌 기기(53 등)면 한 칸 = 약 4%. test1에서 사용자가 써 보고 숫자 조정
- **DECIDE_PX 10 -> 16(12-08 사용자 요청)**: 두 번 탭 끌기 확대/사각형 판정과 두 손가락 이동/확대 판정이 같은 상수라 같이 바뀜. 단위 시험 움직임 4곳을 16px 넘게 고침

## MF1(모드 포커스) — 마감 뒤 고침 (12-08 오후)
- 신고: PC에서 터미널 포커스 -> 카메라 모드로 화면 옮김 -> 모드 끔 = 카메라가 터미널로 감. 원인 = 작업K `unparkFocus`가 포커스를 되돌림 -> `Board.tsx` focusin이 0.25초 뒤 `reveal`로 그 입력칸까지 카메라를 옮김(서로 모름)
- 용어 엇갈림: 사용자의 "포커스" = **고른 카드의 푸른 테두리**(`Table` `sel`, 보드 `selected`). 키보드 포커스(DOM)와 다른 상태 — 폰에선 터미널 몸통 누름이 둘을 같이 만들어 한 쌍으로 보이지만 키보드만 닫으면 테두리는 남음. 다음에도 "포커스"라 하면 어느 쪽인지 먼저 짚을 것
- 결정(사용자 "고쳐줘"): 들어갈 때 키보드 포커스 + 고른 카드 같이 해제 / 나올 때 PC = 아무것도 안 되돌림(카메라 그대로) / 폰 키보드 열린 채 들어갔으면 둘 다 되돌림(KQ2b 유지) / 폰 키보드 없이 = 안 되돌림
- 구현: `deskMode.ts` `ModeFocusHooks`에 `pick`·`setPick`, `parked = { el, kb, pick }`, `unparkFocus`는 `kb`일 때만(옛 `pointer: coarse` 조건 없앰) · `Table.tsx` `selNow` ref + `setSel`(되돌릴 땐 `onSelect` 안 거침 = 카드 앞으로 안 올림) · 단위 `deskMode.test.ts` 5
- 시험(칸): f6-gesture K 38/38(새 K7(옮긴 뒤 안 튐), 선택 모드 화면 옮기기는 가운데 단추 끌기) · G 123/123(G8·GB1 기대) · f6-keyboard cam 111/112(건너뜀 1 원래) · f10-selmode 154/154 · f11 Q14 31/31 · vitest 346. 위치 판 Esc 닫기의 터미널 포커스 되돌림(f11 Q5)은 모드가 아니라 그대로
- 배포 뒤 확인(12-08 저녁, 사용자 "PC에서 아직 터미널로 돌아옴·들어갈 때 포커스가 안 없어짐"): 배포 묶음(`index-B85pXMbu.js`)을 `vite preview --outDir build/261208-layer/web`(5077, API는 8022로 넘김)로 띄워 PC 크기 headless로 재현 -> 버튼·Alt 길게·Esc = 들어갈 때 고른 카드·포커스 풀림, 끈 뒤 카메라 그대로 / **Alt 누른 채 끌기(일시 모드) = 포커스·고른 카드 그대로(12-06 설계), 카메라도 안 돌아옴**. 사용자 PC 탭이 배포 전 코드일 가능성(새로 고침 안내) 또는 일시 모드를 말한 것 — 답 대기
- **잘못 짚음(12-08 저녁 사용자 정정)**: 사용자의 "이동 모드" = **Ctrl+Alt 위치 판**(카메라 모드가 아님). 처음에 "카메라 모드로 이해했습니다. 맞나요?"라고 물었는데 그 답을 받지 않은 채 카메라 모드로 진행했음. MF1(카메라·선택 모드)은 headless로 재현된 실제 문제라 고친 건 유효하지만, 사용자가 신고한 증상은 그대로 남음
- **MF2(위치 판 포커스) — 조율 중**: 위치 판을 열 때 `openSpotPanel`이 포커스를 풀어 `parked`에 기억(고른 카드 = 푸른 테두리는 그대로), Esc·×·[위치]·Ctrl+Alt 길게로 닫으면 `closeSpotPanel(true)`가 포커스를 되돌림 -> 보드 focusin이 그 터미널로 카메라를 옮김(판에서 다른 위치로 이동했어도). 사용자 뜻 = 모드가 바뀌면 카드 포커스(푸른 테두리)를 없애고 안 되돌림

## MF2(위치 판 포커스) + 포커스 리팩토링 (12-08 저녁 안 -> 12-08 밤 구현, RF1 = ① 모두 없앰)
- 지금 흩어진 곳: `deskMode.ts` `parkFocus`·`unparkFocus`·`parked`·`ModeFocusHooks`(카메라·선택 모드) / `camSpots.ts` `parked`·`openSpotPanel`의 blur·`closeSpotPanel(refocus)`(위치 판, 같은 일을 따로 구현) / `CameraTools.tsx` `watchLost`·`takeLost`(오른쪽 클릭 메뉴가 뺏은 포커스 기억, 되돌리기용) / `keepFocus`가 `SpotPanel.tsx`·`CameraTools.tsx`에 두 벌
- 사용자 요청: 고치되 리팩토링 — 별도 파일로 빼서 캡슐화
- 안: 새 `feature/desk/deskFocus.ts` = 탁자 포커스 규칙의 한 곳. `dropDeskFocus()`(키보드 포커스 + 고른 카드 해제, 폰 키보드가 열려 있으면 `keepCam` 먼저 — 순서 의존 그대로) · `keepFocus` 한 벌 · `bindDeskFocus({ kbOpen, keepCam, pick, setPick })`. 카메라 모드·선택 모드·위치 판이 들어갈 때 `dropDeskFocus()`만 부름
- RF1 추천 = 되돌리기를 모두 없앰: 기억(`parked`)·`unparkFocus`·`watchLost`·`takeLost`·`closeSpotPanel`의 `refocus` 인자·`setDeskMode`의 `lost` 인자를 지움. 대가 = 폰 KQ2b(키보드 연 채 모드 들어갔다 나오면 키보드 다시 열림, 12-07) 없어짐 — 지금은 키보드가 다시 열리며 화면이 터미널로 돌아가 같은 종류의 증상. 다른 안 = 폰 키보드 경우만 남김(되돌리기 코드가 `deskFocus.ts` 안에 남고 위치 판에도 적용)
- 그대로 둘 것: Alt 누른 채 끌기(일시 카메라 모드)는 포커스·고른 카드를 안 건드림(12-06 설계, 사용자에게 바꿀지 물었으나 답 없음 — 꺼낼 때만) · 위치 판 밖을 눌러 닫으면 누른 곳으로 포커스 · 위치 판이 열린 동안 TYPING 요소에 포커스가 가면 판 닫힘
- 고칠 시험(칸): `f11-spots` Q5 등 "Esc·×로 닫으면 터미널 포커스 되돌림" 기대 · `f6-gesture` K · `f6-keyboard` 작업K 폰(KQ2b 없애면 기대 바뀜) · 단위 `deskMode.test.ts`(-> `deskFocus.test.ts`)
- 계획 표: 구현 = 난이도 상, Opus 직접(지금 세션은 Fable — 깜빡임 일이 끝나 Opus로 돌아가자고 말함) / 시험 = Sonnet xhigh (herdr 칸)
- **구현(12-08 밤, Opus 직접, 커밋 전)**: 사용자가 Opus로 바꾸고 "리펙토링 진행" = RF1 ①(되돌리기 모두 없앰)
  - 새 `src/feature/desk/deskFocus.ts`: `bindDeskFocus({ kbOpen, keepCam, dropPick })` · `dropDeskFocus()`(고른 카드 해제 -> 포커스가 있으면 폰 키보드 열림일 때 `keepCam` 먼저 -> blur) · `keepFocus`(onMouseDown preventDefault, 한 벌)
  - `deskMode.ts` `setDeskMode(m)`: 기본에서 나갈 때 `dropDeskFocus()`만. `lost` 인자·`parked`·`parkFocus`·`unparkFocus`·`ModeFocusHooks`·`bindModeFocus` 지움
  - `camSpots.ts` `openSpotPanel`: 자체 blur 대신 `dropDeskFocus()`(이제 고른 카드도 풂) · `closeSpotPanel()` 인자 없음 · `parked` 지움
  - `CameraTools.tsx`: `takeLost`·`watchLost`·`lost`·`LOST_MS`·`setModeOf`의 `refocus` 인자 지움, `keepFocus`는 deskFocus에서 가져옴 · `SpotPanel.tsx` 같은 `keepFocus` · `Table.tsx` `bindDeskFocus`, `selNow` 지움, 메뉴의 `setCamMode(x, true)` -> `setCamMode(x)`
  - 단위 시험 `deskMode.test.ts` -> `deskFocus.test.ts`(5개: 카메라 모드·위치 판 안 되돌림, keepCam이 blur보다 먼저, 포커스 없이 고른 카드만, 카메라->선택 한 번만) · tsc·vitest 346 통과
  - 따라오는 동작 변화: 위치 판에서 Ctrl+Alt+화살표 = 고른 카드가 풀렸으므로 화면 가운데 기준으로 가까운 카드 · 폰 KQ2b 없어짐
  - 시험 칸 지시문 = scratchpad `agentF-test.md`(f11-spots Q5·새 Q5b(판에서 옮긴 뒤 안 튐), f6-cam 작업K 폰, f6-gesture K 그대로 통과 확인)

- **두 번 탭 끌기 각도 20° -> 35°(12-08 밤)**: 사용자 "모바일에서 확대하려는데 드래그(사각형)로 가는 일이 잦다" → 원인 후보 A(두 번 탭 거리·시간)·B(각도)·C(두 손가락 판정) 중 사용자가 B로 짚음. `gesture.ts` `AREA_AXIS` 35°(일반 탁자·카메라 모드 공통), `DECIDE_PX` 16은 그대로. 단위 시험 경계 30°=확대/40°=사각형 추가. 사용자 test1 폰 확인 "이제 조작하기 좋아졌어". 회귀 `f10-selmode` 145/145
- 시험 칸 회귀(MF2): f11-spots 304/304(새 Q5b) · f6-cam 114/115(건너뜀 1 = 원래 것) · f6-gesture K 38/38·G 123/123 · vitest 347. 시험 칸이 고친 파일 = `f11-spots.mjs`·`f6-cam.mjs`

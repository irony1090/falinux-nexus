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

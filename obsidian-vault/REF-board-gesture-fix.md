# REF — 보드 제스처 손질 (12-04 밤, 파트 사이)

> 이력 → `history/board-gesture-fix.md` / 현재 진행 → `CURRENT.md` / 카드 위 휠 규칙 원본 = `REF-react-rework-f4.md` 휠-1(카드 위 휠) / 코드 = `apps/frontend-react/src/board/core/gesture.ts` · `board/view/BoardWindow.tsx` / 브랜치 `fix/board-gesture`

## 사용자 신고 (2026-12-04 밤)
1. 두 손가락 끌기·확대 중 한 손가락을 먼저 떼면 빠른 끌기로 읽혀 카메라가 튕겨 나감(자주)
2. Ctrl+휠 한 번의 확대 양이 너무 큼 -> Ctrl 없는 휠과 같게
3. 터미널·디렉토리 카드 위에서는 탁자 이동이 안 돼 불편 -> 단축키로 이동
4. 터미널 카드 위에서 Ctrl+휠이 안 먹음

## 원인
| 신고 | 원인 |
|---|---|
| 1 튕김 | 핀치 -> 한 손가락 남으면 `mode = 'pan'`으로 바꾸며 속도 기록(`samples`)을 새로 시작. 몇 ms 뒤 떼면 짧은 시간의 몇 px가 수천 px/s(상한 5000, 관성 이동 최대 약 1750px = 속도 x tau 0.35). 또 남은 손가락 움직임은 핀치(벌리기) 움직임이라 그 방향으로 날아감. `velocity()`에 최소 시간이 없었음 |
| 2 Ctrl+휠 | `onWheel`이 Ctrl이면 터치패드 핀치 배율(0.01)을 씀 = 그냥 휠(0.0022)의 약 4.5배. 터치패드 핀치는 브라우저가 Ctrl+휠로 보내므로 마우스 Ctrl+휠도 같은 배율이 됐음. 창 확대(`BoardWindow`)도 같은 식 |
| 3 카드 위 이동 | 카드 몸통 = `data-board-ui`(보드가 누름을 안 가져감), 카드 틀이 휠을 카드에서 멈춤(휠-1) |
| 4 터미널 Ctrl+휠 | 우리 코드는 Ctrl+휠을 넘기게 돼 있음(`clipboard.ts` `attachCustomWheelEventHandler`, `CardFrame` 틀). xterm 6 스크롤 요소가 휠을 멈추는 것으로 추정 -> 실제 브라우저 확인은 f6-gesture |

## 결정 (사용자 "추천대로", 12-04 밤)
| 번호(이름) | 정한 것 |
|---|---|
| Q1(남은 손가락 끌기) | 한 손가락만 남은 뒤 `AFTER_PINCH_MS` = 150ms 넘게 끌었을 때만 관성, 그 전에 떼면 0 |
| Q2(일반 끌기 속도) | 속도 기록이 `MIN_VEL_MS` = 20ms보다 짧으면 속도 0(한 손가락 끌기에도 적용) |
| Q3(이동 단축키) | A + B: **휠 버튼(가운데) 누르고 끌기**, **Alt+왼쪽 누르고 끌기** = 카드·입력칸 위에서도 바로 탁자 이동. 버린 것: Space 끌기(터미널 글자 입력과 겹침), Ctrl 끌기(디렉토리 여러 개 고르기·복사 끌기와 겹침) |
| Q4(터치패드) | 사용자는 터치패드 핀치도 씀 -> 터치패드 배율은 그대로, 마우스 휠 한 칸만 그냥 휠 배율 |
| Alt+휠(12-04 밤 추가) | 사용자 "이동을 Alt로 하면 Ctrl도 Alt로" -> Claude 추천 = **바꾸지 않고 더하기**(Ctrl+휠을 빼면 터치패드 핀치(늘 Ctrl+휠로 옴)가 카드 위에서 깨짐) -> 사용자 "더하기로". Alt+휠 = Ctrl+휠과 같은 자리(카드 위 capture·스크롤 칸·입력칸·자석 화면 `h.wheel`의 ctrl 인자)에서 탁자 확대, 양 = 그냥 휠(`wheelGain`은 ctrlKey만 봄) |
| Q6(두 손가락 끌기 관성) | 폰에서 두 손가락으로 끌다 뗌 = 한 손가락 끌기와 같은 관성(사용자 확인) |
| Q7(확대 중 관성) | 뗄 때 배율이 바뀌던 중이면 관성 없음(사용자 "꺼도 돼") |
| Q8(판정 고정) | 두 손가락 동작은 처음 움직임으로 이동만 / 확대·축소만을 정하고 다 뗄 때까지 고정(사용자 "확실히 구분", 추천대로). 다른 안 = 크게 벌어지면 넘어가기(버림) |
| Q9(확대 중 이동) | 확대·축소로 정해지면 이동 없음, 기준점 = 지금 두 손가락 가운데 |
| Q10(적용 범위) | 탁자 화면만. 이미지 카드 안 핀치·창 크기 핀치(`BoardWindow` IC2)는 그대로 |

## 구현 (gesture.ts)
- `velocity()`: `b.t - a.t < MIN_VEL_MS`면 0
- `pinchLeft`: 핀치에서 한 손가락이 남은 시각. pan 끝에서 150ms 안이면 `panEnd(0)`. 끝(`idle`)마다 0으로
- `wheelGain(e)`(export): Ctrl·픽셀 단위면 한 번 확대량 = `min(0.01·d, max(0.22, 0.0022·d))`(d = |deltaY|) — 작은 값 = 터치패드 배율 그대로, 100 이상 = 그냥 휠과 같음, 그 사이 = 한 번 최대 1.25배. 처음엔 40px 문턱이었다가 Q5(40 경계)로 바꿈(39 -> 40에서 확대량이 뚝 떨어짐), 아니면 그냥 휠 배율. `BoardWindow` 창 확대도 이걸 씀(자기 상수 지움)
  - 근거: 터치패드 핀치는 한 이벤트 값이 작음(대개 10 아래), 마우스 한 칸은 Chrome 100·Windows 배율에 따라 120 등, Firefox 줄 단위는 `deltaMode` 1. 매끄러운 휠 마우스(값이 작게 옴)는 터치패드로 읽혀 Ctrl+휠이 빨라질 수 있음(알려진 한계)
- `onCtrlWheel`(capture 단계): Ctrl+휠이면 카드 안 요소보다 먼저 받아 `onWheel` 처리 + `stopPropagation`. 건너뜀 = `e.target === el`(거품 단계가 받음) · 안쪽 창 보드(`foreign`) · `[data-board-window]` 안(IC2 창 크기는 그 창이)
- `grabPan`: 마우스 + 손가락 없음 + (휠 버튼 또는 Alt+왼쪽)이면 `isNative` 검사보다 먼저 바로 `mode = 'pan'`. pointerdown에서 `preventDefault`(뒤따르는 mousedown·mouseup 안 감 = xterm 선택·디렉토리 항목 누름 안 일어남) + `stopPropagation`
- `noAux`(capture `mousedown`·`mouseup`·`auxclick`, 휠 버튼): 자동 스크롤·리눅스 붙여넣기·새 탭 열기 막음
- 알아 둘 것: React `onPointerDownCapture`(예: 카드 고르기 `onPick`)는 뿌리 capture라 보드보다 먼저 돎 -> Alt·휠 버튼 끌기도 그 카드를 고름(문제 삼지 않음). 리눅스 데스크톱 중 Alt+끌기를 창 옮기기로 쓰는 곳(KDE 옛 설정 등)에서는 B가 브라우저까지 안 옴 -> A를 씀

## 두 손가락 끌기 관성 구현 (Q6·Q7)
- 핀치 중 `samples`에 가운데 점과 거리(`d`)를 기록. 첫 손가락을 뗄 때 `pinchV` = 그 기록의 속도, 단 기록 처음과 끝의 거리 비가 `ZOOM_STILL`(ln 1.05) 넘으면 0. 남은 손가락을 150ms 안에 떼면 `pinchV`로 관성(그 뒤면 남은 손가락 속도)
- **함정(f6 F에서 찾음)**: pointermove는 손가락마다 따로, 실제로 약 10ms 어긋나게 옴 -> 한 손가락만 움직인 반쪽 상태가 기록에 섞이면 거리가 출렁여 평행 끌기도 "확대 중"으로 읽힘. 처음 시도한 "4ms 안 기록 덮어쓰기"는 단위 시험(같은 시각)만 통과하고 브라우저에선 실패 -> **두 손가락이 다 움직였을 때만 기록**(`pinchMoved` 집합), 한 손가락이 가만히 있는 핀치를 위해 `PINCH_SAMPLE_MS`(40ms) 지나도 기록

## 두 손가락 판정 구현 (Q8·Q9, 12-04 밤)
- `pinchKind` = `wait` -> `pan` | `zoom`. `wait` 동안 화면 그대로, `pinch`(기준 상태)도 안 바꿈 -> 거리 변화 `dd`나 가운데 점 이동 `dm`이 `DECIDE_PX`(10) 넘는 순간 `dd > dm`이면 zoom, 아니면 pan, 시작부터의 움직임을 한 번에 반영
- zoom = `h.zoom`만(이동 없음), pan = `h.pan`만 + 속도 기록. 첫 손가락 뗄 때 `pinchV` = pan이면 가운데 점 속도, 아니면 0(그 전의 `ZOOM_STILL` 추정 지움)
- 판정·속도 기록은 "두 손가락이 다 움직인 상태"에서만(`pinchMoved`). 시간 대체(`PINCH_SAMPLE_MS` 40ms, 한 손가락이 가만히 있는 핀치)는 **그 차례의 첫 움직임 시각(`pinchRoundT`)부터** 잼 — 핀치 시작부터 쟀더니 첫 움직임이 40ms 넘어 늦게 온 CDP 터치에서 반쪽 상태로 판정해 나란히 끌기를 zoom으로 정함(f6 F FAIL, 배율은 1로 돌아왔지만 이동이 20px만). 한 손가락만 움직이는 핀치는 그 손가락 첫 움직임 뒤 40ms에 판정
- 반쪽 상태의 신호(한 손가락이 v만큼 움직임: dd ≈ v, dm = v/2)는 한 손가락 고정 핀치와 한 이벤트만으로는 구분이 안 됨 -> 시간(다른 손가락의 다음 이벤트를 기다림)으로만 가름

## 시험
- 단위: `gesture.test.ts` 7개 추가(핀치 뒤 바로 뗌 = 0 · 150ms 넘게 = 관성 · 20ms 미만 = 0 · 휠 버튼 끌기 · Alt 끌기 · `wheelGain` · Ctrl+휠 capture). 하네스: capture 리스너를 `'k:c'`로 따로 둠, `panEnd` 속도를 `ends`에. vitest 전체 247 · typecheck 통과(12-04 밤)
- 실제 브라우저: `apps/frontend-react/scripts/check/f6-gesture.mjs`(herdr 칸 Sonnet xhigh가 새로 씀) — 결과는 history

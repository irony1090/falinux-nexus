# REF-wheel-pan — WP(휠 카메라 이동)
> → history/wheel-pan.md · → CURRENT.md · 관련 REF-hold-pick.md(같은 브랜치 `feat/hold-pick`) · REF-camera-mode.md · REF-desk-1208.md(휠 가속 WA1~WA3·고른 카드 MF2)

## 배경 (12-18)
- 사용자: "이동 모드에서 스크롤을 확대 축소가 아니라 화면 이동으로 하면 어떨까. 세로축뿐만 아니라 가로 축도" -> "기본 상태에서도 휠 = 카메라 이동이 낫지 않나. 카드를 선택했을 땐 카드 내부에 스크롤을 전달하고, 선택하지 않으면 카메라 이동으로"
- 그전: 탁자 휠 = 스크롤 칸이면 그 칸, 아니면 탁자 확대(가속 WA1~WA3). 카메라 모드·Alt = 카드 위도 capture로 먼저 받아 확대

## 결정
| 번호(이름) | 정한 것 |
|---|---|
| MW1(마우스 확대 방법) | 사용자 "마우스도 더블클릭 후 위아래로 가능하잖아?" -> 휠을 이동에 써도 됨. 확대 = Ctrl+휠·터치패드 벌리기·두 번 클릭 끌기·배율 알약 |
| MW2(간이 이동도) | 간이 이동(Alt 누른 채)도 휠 = 이동 |
| MW3(이동 양) | 가속 필요, **써 보며 조절**: 12-18 15:35 "절반으로"(0.5) -> 15:38 "32px을 기준으로" -> `PAN_BASE` 0.32(한 칸 32px, 최대 96px). 처음 값 = 1px 휠 = 1px 화면, 최근 200ms 속도 0.5px/ms 이하 1배 ~ 2px/ms 이상 3배(`gesture.ts` `PAN_GAIN_MAX`·`PAN_V_SLOW`·`PAN_V_FAST`) |
| WS1(선택 뜻) | "카드를 선택" = 고른 카드(푸른 테두리, 보드 `selected`·Table `sel`). 선택 모드 초록 아님 |
| WS2(스크롤 끝) | 고른 카드 안 스크롤이 끝이거나 없으면 아무 일 없음(카메라로 안 넘김) |
| WS3(범위) | 탁자 + 관리 탁자(보드 prop `wheelPan`). 다른 보드(로그인·자석)는 예전 그대로 |

## 휠 규칙
| 휠 | 결과 |
|---|---|
| Ctrl 없음, 바탕·고르지 않은 카드 위 | 카메라 이동(가로·세로, 가속). 카드 위는 capture로 먼저 받음(터미널이 안 먹게) |
| Ctrl 없음, 고른 카드 위 | 예전처럼 카드 안 스크롤, 끝이면 아무 일 없음 |
| Alt·이동 모드 | 어디서든 이동 |
| Ctrl+휠·핀치 | 예전 그대로 확대(가속·핀치 판정 그대로) |
| 창 안 | 예전 그대로(창이 받음) |

## 구현
- `gesture.ts`: 옵션 `wheelPan`·`wheelInto` · `wheelPanAccel`(방향 반대·250ms 쉼 = 처음부터) · `panWheel(e)` = 이동 판정 한 곳(onWheel·capture 단계 onCtrlWheel 둘 다 씀) · 고른 카드 끝 = `into`면 확대로 안 넘김
- `Board.tsx`: prop `wheelPan`, `wheelInto` = 창 안 또는 고른 카드 안(선택 모드 제외) · DOM 표시 `[data-board-sel]`(고른 카드, 시험용)
- `Table.tsx`·`AdminDesk.tsx` `wheelPan` · `CameraTools.tsx` 안내 "끌기·휠 = 이동"
- 시험: herdr 칸(Sonnet xhigh) 지시문 `~/.cache/nexus-claude/ct/wp-test-instructions.md`(단위 WP 묶음 · headless 14개 파일 휠 확대 = Ctrl+휠로 · `f6-gesture` 새 묶음 `WP`)

## DZ(100% 걸림) (12-18)
- **12-19: 걸림 지점이 100% -> 기준 배율(BZ, 기기별 설정, 기본 50%)로 바뀜** → `REF-base-zoom.md`. 아래 규칙(문턱 ln 1.2·400ms·넘친 양 버림)은 그대로
- 사용자: "확대 축소할때 100%에서 약간 걸리는 듯한 느낌" -> 추천대로: DZ1(걸리는 양) = 휠 천천히 한 칸 정도(구현 `DZ_LOG` = ln 1.05, 95%에서 한 칸 = 100%에 멈춤, 바로 한 칸 더 = 약 105%) · DZ2(적용 범위) = 연속 확대 전부(Ctrl+휠·핀치·터치패드·두 번 탭 끌기, 배율 알약 단추 제외) · DZ3(폰 진동) = 100%를 지날 때 `navigator.vibrate(10)`(터치 기기)
- `Board.tsx` `zoom` 핸들러 앞 `detent(s0, f)`: 100%를 지나면 넘친 양(log)부터 `dz.acc`에 셈, 100%에 서 있으면 더함, `DZ_LOG` 넘으면 넘친 만큼만 이어감(튀지 않음). `DZ_REST` 400ms 쉬면 잊음. 자석 화면·배율 범위에 100%가 없으면 안 씀
- 시험: 칸 지시 `~/.cache/nexus-claude/ct/wp-test-change-3.md`(`f6-gesture` 묶음 `DZ`)
- 12-18 15:50 사용자 "거의 못느끼고 지나가버리네. 확대 축소 속도가 너무 빨라" -> "모바일 확대 양은 적정, PC에선 너무 감도가 높아 / 둘 다 100% 걸림이 거의 없어" -> ① `gesture.ts` `PC_ZOOM_SENS` 0.5 = Ctrl+휠·터치패드 핀치·마우스 두 번 클릭 끌기 log 배율 절반(터치는 그대로) ② 걸림: 100%를 지나면 넘친 양을 버리고 늘 멈춤(전엔 넘친 양이 5%를 넘으면 한 번에 통과 = 못 느낀 원인) + `DZ_LOG` ln 1.08
- 12-18 16:00 사용자 "PC쪽은 감도를 더 낮춰도(절반?) · 걸림은 두배로" -> `PC_ZOOM_SENS` 0.25 · `DZ_LOG` 2 x ln 1.08(약 17%)
- 12-18 16:08 사용자 "둘다 20%로 하자 걸림양" -> `DZ_LOG` ln 1.2

## 시험에서 나온 것 (12-18 16:28, 칸 보고 = `~/.claude/projects/-home-jh-bae-irony-nexus-apps-frontend-react/` 가장 새 jsonl) — 사용자 "진행" -> 셋 다 고침(Opus 직접, 16:36): `f6-gesture ONLY=DZ` 24/24 · `f8-rootdev ONLY=tab` 34/34 · vitest 597. Z3은 headless 항목 없음(코드로만)
| 번호(이름) | 내용 | 고칠 곳 |
|---|---|---|
| Z1(걸림 경계값) | 밀어 둔 양이 문턱과 딱 같으면 0만큼 빠져나가며 누적이 지워짐 = 100%에 계속 머묾(문턱이 휠 한 칸의 정수배일 때 휠로 못 나감) | 고침: `<= DZ_LOG + 1e-9` |
| Z2(루트 카드 몸통 고르기) | 루트(내 장비) 카드 몸통을 눌러도 안 골라짐 -> 목록을 휠로 스크롤하려면 머리 띠를 눌러야 함 | 고침: prop `onSelect`(몸통 `onPointerDownCapture`), Table이 `selectRef` 넘김 |
| Z3(관성 중 휠) | 끌기 관성 중 휠 이동이 관성을 안 멈춤(Ctrl+휠은 멈춤) | 고침: `pan`에서 누르지 않은 이동(= 휠)이면 `stopMotion` |
- 시험 결과: tsc·vitest 597 · `f6-gesture` DZ 21/22(Z1)·WP 36·W 23·G 122/123(GB3) · f3-term wheel 20 · f8 tab 33/34(Z2) · f2 cam 33 · f6-cardtouch tag 364 · f15 screen 104 · f5 overlap 47/48(알려진 것) · f4 244/249(viewer 낡은 시험)

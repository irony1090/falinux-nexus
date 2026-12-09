# REF — 간이 이동 단추(QM, [이동] 길게 누름 + 십자키)

> 이력 → `history/quick-move.md` / 현재 진행 → `CURRENT.md` / 앞 문서 = `REF-move-mode.md`(이동 모드·CM4(간이 이동 모드)·CM10(크기 조절 막음)·순서 의존) / 브랜치 `feat/quick-move`(feat/web-push에서 갈라짐)
사용자 제안: [이동] 단추를 길게 누르면 간이 이동 모드를 **켜진 채 유지**(B안) + 십자키. 시안 https://claude.ai/artifact/NC6me9z8U9w22Uf8XDELgk

| 번호(이름) | 정한 것 |
|---|---|
| QM 누름 | 알약 끝 [이동](`data-cam-toggle`): 짧게 = 이동 모드(그대로) · **0.4초**(P3(길게 누름 시간) = 보드 HOLD_MS) = 간이(저장 자리, 없으면 알약 바로 위 가운데) · **누른 채 16px 넘게 움직이면 0.4초를 안 기다리고 바로** 십자키가 따라옴 -> 뗀 곳에 놓임(D1(끌기 시작 판정), 시안은 0.4초 뒤에만 — 시안 안 고침) · 길게 누른 뒤 click 버림 · 폰 길게 누름 메뉴 막음 |
| D2(자리 기억) | 기기마다 localStorage `nexus.user.desk.quickPad` = `{fx, fy}`(탁자 영역 안 비율) — 창이 줄면 안으로 당김 |
| D3(뜬 뒤 옮기기) | 가운데 파란 손잡이(`data-quick-grip`) 끌기 = 옮기기 + 저장 |
| D4(카드 탭) | 간이 중 카드 탭 = 포커스 안 옮김(보드에 이동 모드로 넘김 = 카드 끌기 화면 이동·크기 조절 꺼짐(CM10)) |
| QM-A(고른 카드 유지) | 간이로 들어갈 때 포커스·고른 카드 **유지**(이동·선택 모드는 풂). 간이 -> 이동·선택 모드로 갈 때 풂 |
| P1(십자키 모양) | 덧셈 모양 3x3(44px 칸 + 1px 틈 = 134px), 팔 바깥 끝만 반원, 가운데 = 파란 손잡이 |
| P2(켜진 알약) | 파란 `[data-quick-pill]` = [- % +][간이 이동 X](`data-quick-end`). [이전]·[영역] 없음 |
| 화살표 | `data-quick-dir` u·d·l·r = Alt+화살표(CM4)와 같은 `stepDir`(PC는 입력도 옮김 CM4b, 터치는 안 옮김 = 키보드 안 뜸) · 간이 중 Alt+화살표도 됨 |
| 끝 | Esc · [간이 이동 X] · Alt 길게·두 번(-> 이동 모드) · Ctrl 길게(-> 선택 모드) |

### 구현(12-09 밤, Opus 직접)
| 곳 | 내용 |
|---|---|
| `deskMode.ts` | `DeskMode`에 `quick`, `quickModeStore`, `setDeskMode`의 `dropDeskFocus`는 (기본·간이) -> (이동·선택)일 때만 |
| `quickPad.ts`(새) | 누름 판정 순수 함수(`pressStart`·`pressMove`·`pressEnd`)·자리(`clampCenter`·`centerOf`·`toAt`)·`quickPadStore`(ghost·at) |
| `component/QuickPad.tsx`(새) | `useQuickPress`(단추 포인터 처리, 좌표 = `data-desk-tools` 부모 기준) · `QuickPad`(십자키, 끄는 중 = 흐린 `data-quick-ghost`) · `endQuick` |
| `CameraTools.tsx` | `ZoomPill` [이동]에 `useQuickPress` · `QuickPill` · `CamFrame` `data-cam-quick`·안내 `data-quick-hint` · `camActive`에 quick · `watchModeKeys` chord가 quick에서도 받음 |
| `pages/Table.tsx` | `stepDir`(Alt+화살표 본문을 뺌, 의존 안 바뀜 — 순서 의존 절 그대로) · Esc · `camMode`에 OR · `<QuickPad onDir={stepDir} />` |
| 시험 | vitest `quickPad.test.ts` 10 · `deskFocus.test` 2 더함(435 통과) · headless `scripts/check/f14-quick.mjs`(Sonnet xhigh herdr 칸이 작성) |

### 시험에서 나온 것(12-09 밤)
| 번호(이름) | 내용 |
|---|---|
| QF1(폰 길게 눌러 뗌 = 바로 꺼짐) | 터치는 뗀 뒤 click을 만드는데 그 자리에 새로 생긴 [간이 이동 X]에 떨어짐 → `eatNextClick`: 간이로 켤 때 다음 click 한 번을 창 capture에서 버림(0.5초 한정) |
| QF2(마우스 첫 click 삼킴) | 마우스는 단추가 사라져 click이 안 옴 → 0.5초 안의 진짜 click을 삼켰음 → 새 pointerdown이 오면 버리기 창을 닫음(합성 click은 pointerdown 없이 옴) |
- headless `f14-quick.mjs`: 묶음 P(PC 마우스) 121 · T(폰 터치) 35, `QUICK_STEPS=P`(한 글자 = 묶음 전체)·`SHOTS=1`. 모아 보기 카드가 (-4000,-4000)에 있어 왼쪽·위 후보가 되는 점 주의

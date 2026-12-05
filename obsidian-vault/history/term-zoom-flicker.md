# history — 폰 배율 변경 중 터미널 흰 깜빡임

> → `REF-term-zoom-flicker.md` · `CURRENT.md`

## 2026-12-05 오후
- 사용자 "배율 조정 중 터미널 깜빡임"(+ 루트 카드 장비 탭은 다음) -> 증상 조율: 폰만, 세 조작 모두, 내내, 터미널만
- 계획(사용자 "추천대로"): 진단 Sonnet xhigh(herdr w7:p4 `f3layers`, 새 스크립트 `f3-layers.mjs`) -> 고침 Opus -> 확인 Sonnet high + 사용자 폰. 브랜치 `fix/term-zoom-flicker`
- 진단: 처음 가설(xterm 안 레이어) 아님, 원인 = 배율마다 바뀌는 장식이 터미널 레이어를 다시 래스터. 추천 X5. 에이전트가 백그라운드 실행 뒤 "돌고 있음"으로 멈춰 내 대기가 일찍 끝남 -> 대기 조건을 "멈춤 + 백그라운드 셸 없음"으로 바꿈
- 고침: `Board.tsx` `uiS`·`us`. typecheck·vitest 276. 확인 = herdr w7:p4 `f3layfix`(Sonnet high, 지시문 scratchpad `f3-layers-fix.md`)
- 사용자 test1 폰 확인: "깜빡임 문제 없어졌어"
- 확인 시험(`f3layfix`, Sonnet high): 래스터 폰 0/7.2·PC 0/26.0(X5와 같음), 장식 묶임·멈춘 뒤 맞춤 PASS, f6-gesture 196/0, f4 drag 78/78, f2-desk 처음 FAIL 3 = 12-05 배율 칸·알약 변경 전 기대값(시험 쪽, `f2-desk.mjs` 고침) -> 통과. `f3-layers.mjs`에 `SETTLE=1` 추가

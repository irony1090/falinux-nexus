# history — 폰 핀치 중 이름표·디렉토리 카드·공유 구역 깜빡임 (작업I)

> → `REF-pinch-flicker.md` · `CURRENT.md`

## 2026-12-06 밤
- 사용자 "모바일에서 test1 확대 축소하는데 공유 영역이 엄청 깜빡 … 집 서버 터미널 깜빡은 업데이트 안 돼서?" -> 확인: 집 서버 `261206-rootdev`에 작업A(`f1038c9`) 이미 있음. 사용자 보충 "집 서버는 두 손가락 핀치에서만 디렉토리 카드·이름표가 엄청 깜빡, 터미널은 괜찮음"
- 진단 = herdr w7:p6 `tagdiag`(Sonnet xhigh, 지시문 scratchpad `tagflicker-diag.md`, 새 스크립트 `f3-tags.mjs`, 변형 T0~T12). 에이전트가 폰 측정을 백그라운드로 둔 채 턴을 끝내 `agent wait`가 일찍 끝남 -> `completion_seq` 증가 + 시험 프로세스 없음으로 대기
- 사용자 답: Opus로 고침 · 배경 점 숨김도 같이 · 집 서버에 구역 넣어 보니 비슷하게 깜빡
- 고침(Opus 직접, `fix/pinch-flicker`): `Board.tsx` `markMoving(zoom)`·`us`를 under/over/`--board-s`에, `CameraTools.tsx` 이름표·미니맵 style. typecheck·vitest 311. 확인 시험 = `tagfix`(Sonnet high, 지시문 scratchpad `tagflicker-fix-test.md`)
- 확인 시험 `tagfix` 결과: 래스터 폰 R1 5.7 -> 0.2ms·PC R1 17.9 -> 0.5ms/프레임(T12 근처), emotion 새 규칙 0, 이름표 생성·삭제 0. C1~C5 34/34(새 `f3-tagfix.mjs`, C3은 시험 쪽 멈춤 판정 고친 뒤). 회귀: typecheck·vitest 311·f3-layers(터미널 0 유지)·f6-gesture 224/0·f10-selmode 144/0·f5-zones 444/445(실패 1 = 알려진 낡은 두 손가락 이동 2배). 다음 = 사용자 test1 폰 확인

## 2026-12-07
- 사용자 "최적화 작업" = 작업I 2차. Q8 답 "보이는 상태에선 계속 유지, 크기 조절만 안 됐던 것"(설계대로) · Q9 측정 뒤 · Q7 로컬 머지만
- 놓는 순간 측정 `reldiag`(Sonnet xhigh, 35분, U0~U10) -> 구조 원인 ④(층 합침), 추천 U9. 에이전트가 읽기 전용 `git status` 한 번 실행(지시 위반, 변경 없음)
- 새 증상 "시작할 때 터미널 카드 깜빡"(한 손가락·핀치·확대축소) -> `startdiag` 측정
- 고침 V1+U9(`fix/pinch-release`) -> 사용자 test1 폰 "괜찮은 것 같아 이제 화면이 안 깜빡여"
- 사용자 "글자 선명해"(확대 뒤 흐림 없음 = 옛 PF6 걱정은 지금 폰에선 안 생김, 2단계 불필요)
- 확인 시험 `fixtest2`(Sonnet xhigh): C1~C5 43/43, 시작 몰림 V1 수준, 한 손가락 놓기 0, 회귀 통과 -> 커밋 `79b5de4`·머지 `e3956e5` -> 빌드 `261207-pinchrel` -> test3 교체 -> 집 서버 묶음(사용자 업로드 대기)

# history — 폰 핀치 중 이름표·디렉토리 카드·공유 구역 깜빡임 (작업I)

> → `REF-pinch-flicker.md` · `CURRENT.md`

## 2026-12-06 밤
- 사용자 "모바일에서 test1 확대 축소하는데 공유 영역이 엄청 깜빡 … 집 서버 터미널 깜빡은 업데이트 안 돼서?" -> 확인: 집 서버 `261206-rootdev`에 작업A(`f1038c9`) 이미 있음. 사용자 보충 "집 서버는 두 손가락 핀치에서만 디렉토리 카드·이름표가 엄청 깜빡, 터미널은 괜찮음"
- 진단 = herdr w7:p6 `tagdiag`(Sonnet xhigh, 지시문 scratchpad `tagflicker-diag.md`, 새 스크립트 `f3-tags.mjs`, 변형 T0~T12). 에이전트가 폰 측정을 백그라운드로 둔 채 턴을 끝내 `agent wait`가 일찍 끝남 -> `completion_seq` 증가 + 시험 프로세스 없음으로 대기
- 사용자 답: Opus로 고침 · 배경 점 숨김도 같이 · 집 서버에 구역 넣어 보니 비슷하게 깜빡
- 고침(Opus 직접, `fix/pinch-flicker`): `Board.tsx` `markMoving(zoom)`·`us`를 under/over/`--board-s`에, `CameraTools.tsx` 이름표·미니맵 style. typecheck·vitest 311. 확인 시험 = `tagfix`(Sonnet high, 지시문 scratchpad `tagflicker-fix-test.md`)
- 확인 시험 `tagfix` 결과: 래스터 폰 R1 5.7 -> 0.2ms·PC R1 17.9 -> 0.5ms/프레임(T12 근처), emotion 새 규칙 0, 이름표 생성·삭제 0. C1~C5 34/34(새 `f3-tagfix.mjs`, C3은 시험 쪽 멈춤 판정 고친 뒤). 회귀: typecheck·vitest 311·f3-layers(터미널 0 유지)·f6-gesture 224/0·f10-selmode 144/0·f5-zones 444/445(실패 1 = 알려진 낡은 두 손가락 이동 2배). 다음 = 사용자 test1 폰 확인

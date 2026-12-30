# INDEX — 탁자 손질 12-08 (마감 파트)

> 12-08 오후 마감(사용자 test1 확인 "좋아 맘에든다"). 전역 CLAUDE.md "색인 2단화"로 MEMORY·HISTORY에서 접음. 세션 시작 시 읽지 않는다. REF/history 파일은 옮기지 않았다. → `MEMORY.md` / `HISTORY.md` / `CURRENT.md`

## 파트 요약
| 작업 | 요약 | 문서 |
|---|---|---|
| 작업Q 1(큰 화면 키보드 기억) | 키보드 카메라 기억을 창 폭별로(`id@폭`, 옛 키는 폭이 맞을 때만 읽음) | `REF-kb-cam-memo.md` KQ0~KQ2 · "구현(12-08)" |
| 작업Q 2·3·4(위치 판·PC 키 흐름·PC 미니맵) | 위치 판(SpotPanel) = 화면 등록·이동·지우기, PC Ctrl+Alt 길게 -> 판, 폰 [위치], 판 없이 Ctrl+Alt+글자 이동 없음, PC 미니맵은 움직일 때만 | `REF-cam-spots.md` "작업Q"·"구현(12-08)" |
| 작업 7(탁자 이름 바꾸기·지우기) | 탁자 알약 메뉴 맨 아래, 기본 탁자엔 둘 다 없음(RQ1), 빈 이름 허용(RQ2), 지우기 문구 D1 | `REF-desk-1208.md` "작업 7" |
| 작업 9(휠 가속 확대) | 한 칸 8%·빠르면 칸당 최대 30%·방향 바뀜/0.25초 쉼 = 처음부터, 핀치 경계 22 | `REF-desk-1208.md` "작업 9" |
| 작업 10(DECIDE_PX 16) | 두 번 탭 끌기 확대/사각형 + 두 손가락 이동/확대 판정 10 -> 16px | `REF-desk-1208.md` 끝 |

- 커밋 `e0c1b71` · dev 머지 `50c04c1` · master 머지 `f4a6325` + 태그 `supervisor-261208-panel`
- 빌드 = `261208-panel`(test3 12-08 오후 교체) · `261208-panel-win` · 집 서버 묶음 `home-update/261208-panel`(프론트만, 마이그레이션·env 없음) → `REF-home-deploy-updater.md`
- 시험 스크립트: `f12-boards.mjs`(새) · `f11-spots.mjs`(Q·QM) · `f6-gesture.mjs`(W 휠 가속·P 판정 경계, `OWN=1` = 격리 서버) · `f10-selmode.mjs` · `f6-memo.mjs` K · `f3/f4-env.mjs` 빌드 경로 `cmd/supervisor`

## REF / history
- `REF-desk-1208.md` / `history/desk-1208.md`
- `REF-cam-spots.md` / `history/cam-spots.md` (12-07 파트와 같이 씀 → `INDEX-desk-1207.md`)
- `REF-kb-cam-memo.md` / `history/kb-cam-memo.md` (같음)

## MEMORY 줄 (원문)
- **진행 중 파트**: 탁자 손질 12-08(브랜치 `feat/spot-panel` — 작업Q 위치 판 → `REF-cam-spots.md` "작업Q" · 큰 화면 키보드 기억 → `REF-kb-cam-memo.md` KQ0~KQ2 · 탁자 이름·지우기 메뉴 + 휠 가속 → `REF-desk-1208.md`), 그 뒤 = 웹 푸시 조율(`CURRENT.md`) / 마감 파트(세션 시작 시 안 읽음, REF가 필요하면 INDEX부터) 목록·최근 순서 = `HISTORY.md` "마감 파트"

## HISTORY 줄 (원문)
- 탁자 손질 12-08(작업Q 위치 판 + 큰 화면 키보드 기억 = 구현·시험 통과 / 탁자 이름·지우기 = 재시험 중 / 휠 가속 = 결정, 구현 전) → `history/desk-1208.md` ↔ `REF-desk-1208.md` · `history/cam-spots.md` ↔ `REF-cam-spots.md` "작업Q" · `history/kb-cam-memo.md` ↔ `REF-kb-cam-memo.md` KQ0~KQ2 (둘 다 원래 `INDEX-desk-1207.md` 파트 파일)

## MEMORY에서 내린 불변 줄 원문 (12-30, 지금도 지킬 것)
> will-change만 12-09 FD1a로 바뀜: 보드 세 층은 PC = 늘 올림, 터치 기기 = 늘 안 올림 → `REF-rest-flicker.md`
- **불변(탁자 12-08)**: 위치 판 키 = 창 capture에서 keyHold(탁자 마운트) 다음에 등록돼야 함(순서 의존) · 휠 가속은 휠 이벤트만(터치·터치패드 핀치 = Ctrl+deltaY 22 미만은 그대로) · 창(`[role=dialog]`) 안 키는 탁자 길게 누르기로 안 샘 · 기본 탁자엔 이름 바꾸기·지우기 없음 · **보드 세 층 will-change는 배율로만 정하고 터치 기기 0.75 미만에선 안 올림**(올리면 폰에서 멈춰 있어도 타일이 비는 깜빡임, `REF-rest-flicker.md`) · 사용자 말 "포커스" = 고른 카드 푸른 테두리 → `INDEX-desk-1208.md`

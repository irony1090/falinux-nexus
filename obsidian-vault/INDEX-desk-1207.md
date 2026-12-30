# INDEX — 탁자 손질 12-06~07 (마감 파트 묶음)

> 마감한 작은 파트 4묶음(작업I 폰 핀치·카메라 깜빡임 · 작업K·L·M·N 탁자 손질 12-07 · 작업J 키보드 카메라 카드별 기억 · 작업O 화면 글자 등록). 12-07 저녁 마감 때 MEMORY 10k로 한 색인으로 접음(전역 CLAUDE.md "색인 2단화"). 세션 시작 시 읽지 않는다. REF/history 파일은 옮기지 않았다. → `MEMORY.md` / `HISTORY.md` / `CURRENT.md` / 앞 묶음 = `INDEX-desk-1205.md`

## 파트 요약
| 파트 | 마감 | 요약 | 커밋 |
|---|---|---|---|
| 작업I(폰 핀치·카메라 깜빡임) | 12-07 (집 서버 `261207-pinchrel` 배포 끝) | 1차 = 움직임 중 장식 크기 묶기 · 2차 = 카드·아래·위 세 층 늘 레이어 + 점 서서히 | 1차 `fa94101` · 2차 `79b5de4`·머지 `e3956e5` |
| 작업K·L·M·N(탁자 손질 12-07) | 12-07 | 모드 들어가면 포커스 해제 · 구역 포커스 버튼 여백 · 구역 크기 라벨 · 맞춘 카드끼리 자리 바꾸기(서버 `POST /cards/:id/swap`) | `36e1588`·머지 `a39042b` |
| 작업J(키보드 카메라 카드별 기억) | 12-07 (Fable, 사용자 폰 확인) | 폰 키보드 연 채 손으로 맞춘 카메라를 카드 기준으로 기억, 머리 띠 두 번 = 지움, 머리 띠 눌러도 키보드 유지 | `9c88b38`·머지 `a7b4acc` |
| 작업O(화면 글자 등록) | 12-07 (사용자 PC 확인) | Ctrl 길게 -> 글자 = 화면 등록, Ctrl+Alt+글자 = 이동, 입력 중 Shift·Ctrl은 떼야 전환 + 한글 조합 취소 | `9c8025b`·머지 `161141a` |

- 빌드 = 12-07 저녁 `261207-spots`(test3용)·`261207-spots-win`·집 서버 묶음 `home-update/261207-spots` (작업K·L·M·N·J·O 전부, 마이그레이션 없음) — test3 12-07 17:04 교체 · 집 서버 12-07 저녁 배포 끝 → `REF-home-deploy-updater.md`

## REF / history
- `REF-pinch-flicker.md` / `history/pinch-flicker.md`
- `REF-desk-1207.md` / `history/desk-1207.md`
- `REF-kb-cam-memo.md` / `history/kb-cam-memo.md`
- `REF-cam-spots.md` / `history/cam-spots.md`

## MEMORY 줄 (원문)
- **작업I 폰 핀치·카메라 깜빡임(12-07 마감)** → `REF-pinch-flicker.md`(불변: 카드·아래·위 층은 늘 `will-change`(움직일 때만 올리고 풀면 시작·멈춤에 깜빡) · 보드 좌표 층의 화면 px 고정 크기는 `over(s)`의 s·`--board-s`만, 카메라마다 바뀌는 값은 sx 말고 style)
- **탁자 손질 12-07(작업K·L·M·N, 마감 `a39042b`)** → `REF-desk-1207.md`(불변: 모드 전환 포커스 = `setDeskMode` 한 곳 · 맞바꾸기 잠금 = 탁자 행 -> 카드 id 오름차순)
- **작업J 키보드 카메라 카드별 기억(12-07)** → `REF-kb-cam-memo.md`(불변: 보드는 기억을 모름 = `onKeyboardCam` 알림·`refitKeyboard`만 · `tellKbCam`은 `animateTo` 앞)
- **작업O 화면 글자 등록(12-07)** → `REF-cam-spots.md`(불변: 등록 모드 키는 창 capture + stopImmediatePropagation · 길게 누르기 "뗄 때 전환" = `keyHold` `onRelease`)

## HISTORY 줄 (원문)
- 작업O 화면 글자 등록(12-07 구현·시험 끝, 사용자 PC 확인 대기) → `history/cam-spots.md` ↔ `REF-cam-spots.md`
- 작업J 키보드 카메라 카드별 기억(12-07 사용자 폰 확인 끝, 커밋 `9c88b38`·머지 `a7b4acc`) → `history/kb-cam-memo.md` ↔ `REF-kb-cam-memo.md`
- 탁자 손질 12-07(작업K 모드 포커스 해제·작업L 구역 포커스 여백·작업M 크기 라벨·작업N 맞춘 카드 맞바꾸기, 12-07 마감 `a39042b`) → `history/desk-1207.md` ↔ `REF-desk-1207.md`
- 작업I 폰 핀치 깜빡임 → `history/pinch-flicker.md` ↔ `REF-pinch-flicker.md` (12-06 1차·12-07 2차 마감 — 세 층 늘 레이어)

## MEMORY에서 내린 불변 줄 원문 (12-30, 지금도 지킬 것)
> will-change만 12-09 FD1a로 바뀜: 보드 세 층은 PC = 늘 올림, 터치 기기 = 늘 안 올림 → `REF-rest-flicker.md`
- **불변(탁자 12-06~07)**: 보드 카드·아래·위 층은 늘 `will-change` · 모드 전환 포커스 = `setDeskMode` 한 곳 · 보드는 키보드 기억을 모름(`onKeyboardCam`·`refitKeyboard`만) · 키 길게 누르기 취소는 keydown만 믿지 않음(한글 조합 = compositionstart·input·keyup) → `INDEX-desk-1207.md`

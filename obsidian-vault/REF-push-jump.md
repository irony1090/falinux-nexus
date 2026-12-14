# REF — NJ(알림 눌러 카드로) (2026-12-14~, 조율 끝·계획 대기)

> → 이력 `history/push-jump.md` · → `CURRENT.md` · 앞 단계 = `REF-public-page.md`(사용법 페이지·NX) · 보내기 API = `REF-web-push-api.md`

## 사용자 결정 (12-14)
| 번호(이름) | 결정 |
|---|---|
| NJ-1(어디서) | 앱 안 알림 목록 + 기기 알림 둘 다 |
| NJ-2(목록 행) | 지금대로: 행 = 펼치기, "열기" = 이동 |
| NJ-3(도착) | 카메라만 옮김(포커스 없음) |
| NJ-4(권한 없음) | 받는 사람이 그 프로세스를 볼 권한이 없으면 링크 없이(첫 화면) |
| NJ-5(링크 만드는 때) | 보낼 때. 셸 env `NEXUS_PUSH_LINK` = `/b/<탁자>?proc=<uid>` — 카드는 실행 뒤 생기므로 카드 id가 아니라 uid. 서버가 받은 링크가 이 모양이면 받는 사람마다 권한 확인 |
| NJ-6(옛 터미널) | 이 기능 전에 연 터미널은 지원 안 함 |

## 코드 사정 (12-14 조사)
- 누름 길은 이미 있음: `sw.js` `notificationclick`(열린 창 = `postMessage push:open` → `push.store` `navigateTo`, 없으면 `openWindow(link)`) · 목록 "열기" = `PushInbox` `navigate(link)` · 로그인 풀림 = `protectedLoader`가 원래 주소를 들고 감
- 비어 있는 것: ① uid가 `r.Exec` 안에서 생겨 env 조립보다 늦음 → 순서 바꿈 ② `Table.tsx`는 주소에서 `cam`만 읽음(`open`·`sel`·`focusId` 안 씀) → `?proc=`을 읽어 그 카드로 카메라(같은 탁자에 이미 있을 때도)
- 카드 = 프로세스 1:1(`cards.process_uid` UNIQUE), 카드가 `board_id`를 가짐

## 계획 (12-14 제시, 파트 1(PP) 다음)
| 작업 | 난이도 | 추천 모델 | 직접/에이전트 |
|---|---|---|---|
| NJ 서버: uid를 env 조립 전에 만들고 `NEXUS_PUSH_LINK`, 보낼 때 받는 사람마다 권한 확인해 링크 빼기 | 상 | Opus (직접) | 직접: 실행 순서·권한 |
| NJ 화면: `Table.tsx`가 `?proc=` 읽어 그 카드로 카메라(같은 탁자여도) | 상 | Opus (직접) | 직접: 처음 카메라 순서 |
| 시험: API 시험 + headless(알림 누름 → 카메라) | 중 | Sonnet xhigh (herdr 칸) | 에이전트 |

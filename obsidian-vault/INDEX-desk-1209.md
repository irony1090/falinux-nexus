# INDEX — 탁자 12-09 묶음 (마감 12-10, 배포 `261209-push`)

> 세션 시작 시 읽지 않는다. 이 파트의 REF가 필요할 때 여기서 고른다. → `MEMORY.md` · `HISTORY.md` · `CURRENT.md`

## 파트 요약
12-08 마감 뒤 고침(MF1·MF2·포커스 리팩토링·각도 35°) → 이동 모드(카메라 모드 + 위치 판) → 간이 이동 단추(QM) → 웹 푸시 알림(WP1~WP8) → 서버 이름 desk -> supervisor(RN). `261209-push`(master `505dd2f`)로 test3·집 서버 배포·푸시 수신 확인(12-10), RN은 dev 머지 `e31c0ca`(다음 빌드에 들어감).

## REF / history
| 묶음 | REF | history |
|---|---|---|
| 12-08 마감 뒤 고침 | `REF-desk-1208.md` | `history/desk-1208.md` "12-08 저녁" |
| 이동 모드 | `REF-move-mode.md` | `history/move-mode.md` |
| 간이 이동 단추(QM) | `REF-quick-move.md` | `history/quick-move.md` |
| 웹 푸시 알림 | `REF-web-push.md`(결정·조사) · `REF-web-push-api.md`(약속·코드 위치) | `history/web-push.md` |
| RN(desk -> supervisor) | `REF-test3-service.md` · MEMORY "이름 규칙" | `history/rename-supervisor.md` · `history/test3-service.md` "12-10" |

## 이 파트에만 해당하는 결정
- 없음 — 이 파트의 불변 결정(탁자 12-08 · 이동 모드 · 웹 푸시 VAPID 키 · 이름 규칙)은 다른 파트에도 해당해 MEMORY에 남김

## 옮긴 줄 원문 (12-10)
### MEMORY "진행 중 파트"
- **진행 중 파트**: FL(던져 맞추기, 12-10 조율) → `REF-fling.md` ↔ `history/fling.md` / 이동 모드(12-09, `feat/move-mode` 커밋 전) → `REF-move-mode.md` ↔ `history/move-mode.md` / 탁자 손질 12-08 마감 뒤 고침 — MF2(위치 판 포커스) + 포커스 리팩토링(`deskFocus.ts`, 12-08 밤 커밋·배포 끝) · 두 번 탭 끌기 각도 35° → `REF-desk-1208.md` · 폰 정지 깜빡임(고침·배포 끝, 실사용 확인 대기)·발열 조사 → `REF-rest-flicker.md` — 간이 이동 단추(12-09 밤~, `feat/quick-move`) → `REF-quick-move.md` ↔ `history/quick-move.md` — 웹 푸시 알림(12-09~, `feat/web-push`) → `REF-web-push.md`(결정)·`REF-web-push-api.md`(약속·코드 위치) ↔ `history/web-push.md` / 마감 파트(세션 시작 시 안 읽음, REF가 필요하면 INDEX부터) 목록·최근 순서 = `HISTORY.md` "마감 파트"

### HISTORY "진행 중"
- RN(서버 이름 desk -> supervisor, 12-10 `feat/rename-supervisor`): test3 운영 이름·코드·vault 경로 → `history/rename-supervisor.md` ↔ `REF-test3-service.md` · MEMORY "이름 규칙"
- 웹 푸시 알림(12-09~, 브랜치 `feat/web-push`): 송신 키 + 수신 공개키, 서버가 구역 관계 판정 → `history/web-push.md` ↔ `REF-web-push.md`(결정·조사) · `REF-web-push-api.md`(약속·코드 위치)
- 이동 모드(카메라 모드 + 위치 판 합치기, 12-09 `261209-move`) + 뒤 고침 ZL1a·ZL1b·ZL2·CM4b(12-09 저녁 `261209-label`, 집 서버·test3 배포 끝) → `history/move-mode.md` ↔ `REF-move-mode.md`
- 간이 이동 단추([이동] 길게 누름 + 십자키, 12-09 밤~ `feat/quick-move`) → `history/quick-move.md` ↔ `REF-quick-move.md`
- 탁자 12-08 마감 뒤 고침: MF1(모드 포커스, 배포됨) · MF2(위치 판 포커스) + 포커스 리팩토링·각도 35°(배포 `261208-focus`) → `history/desk-1208.md` "12-08 저녁" ↔ `REF-desk-1208.md`

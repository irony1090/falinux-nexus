# REF — NJ(알림 눌러 카드로) (2026-12-14 마감, `feat/push-jump` → dev 머지)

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

## 구현 (12-14 밤, 빠른안 · 사용자 주의 "주소로 인해 뜻하지 않게 다시 그곳으로 돌아가는 일")
- 서버 `pushJump.go`: `withPushLink` = 셸 env **맨 앞**에 `NEXUS_PUSH_LINK=/b/<hash>?proc=<uid>`(앞의 것이 이김 → 프리셋 같은 이름보다 셈). `Exec`·`ExecFile`이 uid가 생긴 뒤 launch 전에 붙임(인자 `linkBoard` = `spot.board.Hash`, 편집·편집기 = ""). 실제로는 uid가 worker로 보내기 전에 이미 있어 "순서 바꿈"이 필요 없었음
- 보낼 때 `pushJumpLinks`: 링크가 `/b/<12자 hex>?proc=<uid>`(다른 쿼리·조각 없음)일 때만 — 카드 없음 = 모두 "", 카드가 있는 탁자로 hash 고침, 받는 사람마다 `loadBoardAccess`+`cardLevel` ≥ 보기일 때만 링크. 그 밖의 링크는 그대로
- 화면 `Table.tsx` `Desk`: `?proc=`를 읽자마자 `setParams(replace)`로 주소에서 지움(**재발 방지: 남기면 새로고침·뒤로 가기마다 다시 튐**) → 카드가 있으면 보드 카메라가 생긴 뒤 `fitCardOn`(HD1 맞춤), 없으면 조용히. 같은 알림을 다시 누르면 새 요청 객체라 다시 감. 카드를 고르거나 포커스를 주지 않음
- 확인: go test(`pushJump_test.go`)·typecheck·vitest 561·`~/.cache/nexus-claude/ct/smoke/nj-shot.mjs` 18 통과. 시험 함정: 휠 = 배율(판 이동 아님), 왼쪽 끌기 = 판 안 옮김 → "카드로 갔다"는 주소 cam이 HD1 값과 같은지로 판정
- f15 시험: 칸 `nj1`(`w7:pJ`, 지시문 `~/.cache/nexus-claude/ct/nj-test-instructions.md`) — `scripts/check/f15-jump.mjs`
- f15 1차(칸 `nj1`): api 30·화면 179/2 — **NJ-B1(입력 중인 터미널이 카메라를 도로 가져감)**: 알림 누름은 서비스 워커가 `win.focus()` 뒤 `postMessage` → 창 포커스로 옛 터미널에 focusin → 보드 250ms 포커스 당기기가 도착 뒤에 터짐. 고침(사용자 "고쳐줘", Opus 직접): 보드 handle `dropFocusReveal()` + 도착 때 대상 아닌 카드 안 포커스 blur. 버린 안 = `restoreCam`마다 타이머 취소(보드 공용·키보드 맞춤과 엮여 범위 넓음). `f13-push` 한 줄(금지 이름 예 `NEXUS_PUSH` -> `TERM`, NX 뒤 낡은 기대)
- 12-15 사용자 폰: 알림 "열기"를 눌러도 카메라가 안 옮겨짐 -> 새로고침하니 됨 = 배포(`261214-guide`) 전에 연 탭이 옛 번들로 돌던 것으로 봄(코드 문제 아님). 비슷한 신고가 오면 먼저 새로고침 확인
- f15 2차: 칸 `nj2`

## herdr 칸 (12-15, Q10(herdr 칸 푸시 링크) 안 A(보낼 때 클라이언트 찾기) 채택)
- 문제: herdr 칸 셸은 herdr **서버**의 자식 → 서버를 띄운 카드의 `NEXUS_PUSH_LINK`를 모든 칸이 물려받음(그 칸을 다른 카드에서 봐도). Nexus가 넣는 값은 카드마다 맞음. tmux·screen도 같음
- herdr 0.9.5 API엔 "이 칸을 보는 클라이언트"가 없음(`pane.focused` "payload does not identify the client", `pane layout`·snapshot 크기 = 한 클라이언트 기준이라 실제 pty와 다름)
- 해법 = 전역 도우미 `~/.claude/tools/nexus-push-link.py`(전역 CLAUDE.md 푸시 규칙이 부름): 칸 pty 크기 ↔ 각 herdr 클라이언트(argv에 `server` 없음·env에 `HERDR_ENV` 없음) tty 크기. 기대 칸 = round((행-1)·탭 안 비율) - 테두리, round((열-4)·비율) - 테두리, 테두리 = 나뉜 탭이면 2(한 칸 탭 0), 오차 1. **딱 하나 맞을 때만** 그 클라이언트 env의 링크, 아니면 자기 env 링크
- 12-15 실측 확인: 칸 7개(한 칸 탭·좌우·위아래 나뉨) 모두 기대 카드, 아무도 안 보는 탭(w1) = 0개 -> 자기 링크. 시험 푸시 2·3 사용자 확인(2 = 정확히 그 카드)
- 한계: 크기가 같은 카드 둘은 못 가림 · 화면 틀(행 1·열 4)은 이 PC 실측(`NEXUS_HERDR_CHROME="행 열"`로 바꿈) · 확대(zoom) 칸·여러 herdr 세션은 실측 안 함 · 공개 안내 페이지(`/page/push`)엔 아직 안 적음(지시문 `nj-refocus-instructions.md`, Sonnet high) — 포커스 단계 + screen 전체


# history — PP(공개 페이지) · AL · AU · NX

> → `REF-public-page.md` · → `CURRENT.md`

## 2026-12-14
- 사용자 제안: 푸시 사용법을 서버 md 페이지로 두고 AI가 읽게(community 앗차 PP(공개 경로) 참고). 조율로 PP-1~8·AL·AU·NX 결정(표 = REF)
- 시안 https://claude.ai/artifact/BUcw5ptQtYtougkuwQj3z1 — v1 따로 페이지 `/pages` → 공개/비공개 추가 → 칸 폭 줄임·날짜·내려받기 → `/admin` 목록 카드 셋으로 바꿈, 공개 칸 오른쪽 벽
- 12-14 오후 착수(브랜치 `feat/public-page`, "진행해볼까" = Q10 시작 승인, 진행안 = 빠른안): NX → PP 서버(00012 `site_pages`, goldmark v1.8.7, `/page/{slug}`·`.md`·`?download`, `NEXUS_PUSH_GUIDE`, vite `^/page/` 프록시) → 스모크 30항목 통과(처음엔 시험 worker가 내 세션의 `NEXUS_PUSH_URL`을 물려받아 NX-1 확인이 무의미 → 변수 빼고 다시)
- PP 화면 = herdr `pp1`(Sonnet xhigh) 5분 · AL(목록 카드 셋·접기·주소 `@f`·장비 카드 머리 띠 버튼)·AU(`admin.layout.<page>` 기억·2000자 안내) = 내가. `npx prettier --write`로 ListCard 전체가 바뀌어 git 원본으로 되돌리고 다시 고침. 0개일 때 "장비0" 붙음 고침(숫자 0을 sub로 넘겨 FrameTitle이 빈칸 없이 그림)
- 사용자 결정: GE(전역 환경 변수, GE-1~4) · H2 조금 더 열어 둠 · 접어도 아래 카드 제자리 · 길이 안내 = 위 가운데 알약 · AR(자리 되돌리기: 빈 바탕 메뉴만, 목록 = 같은 x 세로·간격 32px, 그 밖 추천대로)
- 시험 칸 `pp2` 시작(f7 AL 맞춤 + `pages` 묶음) — 결과는 다음 세션
- 12-14 오후 늦게: f7 결과(701 통과·화면 문제 2) → 사용자 "추천대로" → Opus 직접: `LIST_GAP` 32·펼침 밀기(`pushBelow`)·AR(`resetLayout`, 새 파일 `adminLayout.ts`). "처음 화면 알약 가림"은 시험의 `cam=0,0,1` 탓. 칸 `ar1`(Sonnet xhigh)이 AR 시험 추가 → 장비 목록 줄 연 곳 버그 발견 → Opus 직접 고침 → `frame` 126/0 · `pages` 161/0. 사용자 승인으로 파트 1 커밋 `ef79c84` + dev 머지(`--no-ff`), push 안 함
- 12-14 밤 SG(서비스 안내, 브랜치 `feat/service-guide`): 사용자 "NEXUS_PUSH_GUIDE는 빼고 NEXUS_SERVICE_GUIDE 페이지에 기능 GUIDE들을 링크". 결정 = `/page/guide` 고정 · md에 직접 링크 · push는 보통 페이지. 바꾼 곳 = `globalEnv.go`·`sitePage.go`·`page.util.ts`·`PageListCard`(칩 "서비스 안내")·`PageEditCard`(`[data-guide-note]`)·globalEnv util/api, 시험 `f7-env`·`f7-pages`·`f15-jump`. Go test·typecheck·vitest 562 통과, f7 pages 166·env 77 모두 통과(칸 `sg1` Sonnet high, 고친 스크립트 없음)

# REF — PP(공개 페이지) · 관리자 탁자 목록 셋 · 관리 탁자 주소 기억 (2026-12-14~, 파트 1 진행 중 — 브랜치 `feat/public-page`)

> → 이력 `history/public-page.md` · → `CURRENT.md` · 짝 파트 = `REF-push-jump.md`(NJ(알림 눌러 카드로)) · 참고 = community `obsidian-vault/INDEX-public-path.md`(앗차 PP(공개 경로))
> 시안: https://claude.ai/artifact/BUcw5ptQtYtougkuwQj3z1 (① `/admin` 목록 카드 셋 + 페이지 편집 카드 ② `/page/push` 읽는 화면)

## 이름표
| 번호(이름) | 뜻 |
|---|---|
| PP(공개 페이지) | `/page/{주소}` md 문서. 관리자가 쓰고, 공개면 로그인 없이 읽음 |
| AL(관리자 탁자 목록 셋) | `/admin` 목록 카드의 탭(회원·장비)을 없애고 목록 카드 셋(회원·장비·페이지)으로 나눔 |
| AU(관리 탁자 주소 기억) | 관리 탁자 배치(`?t=`)를 브라우저에 기억해 빈 주소로 들어와도 복원 + 주소 길이 안내 |
| NX(NEXUS_ 허용) | 환경 변수 프리셋에서 `NEXUS_*` 이름 허용 |

## 사용자 결정 (12-14)
| 번호(이름) | 결정 |
|---|---|
| PP-1(누가) | 관리자만 만들고 고침 |
| PP-2(판) | 판 없음 — 저장하면 바로 바뀜 |
| PP-3(작성 화면) | md 입력칸 + 미리보기 나란히 |
| PP-4(사용법 주소) | `/page/push` 고정. 공개일 때만 셸에 `NEXUS_PUSH_GUIDE` |
| PP-5(공개/비공개) | (가) 초안: 비공개 = 관리자만 읽음, 그 밖엔 404. 새 페이지는 비공개로 시작. 공개 칸 = 같은 폭 두 칸, 편집 카드 오른쪽 벽(찰떡) |
| PP-6(읽는 화면) | 디자인 최소(흰 바탕·글 폭 720px), 제목 아래 "마지막 수정" 날짜, 아래 줄 "원문 md 보기"·"md 내려받기" |
| PP-7(원문) | `/page/{주소}.md` = 원문 md(AI 읽기·내려받기). 인증 없음(공개 페이지만) |
| PP-8(관리 화면 위치) | (나) 관리자 탁자 `/admin` 안 → AL |
| AL-1(목록 셋) | 탭 대신 목록 카드 셋(회원·장비·페이지, 닫을 수 없음), 접기/펼치기(접으면 머리 줄 + 요약 한 줄) = 시안대로 |
| AL-2(주소 변경) | 장비 목록 카드 머리 줄로 옮김 |
| AU-1(기억 범위) | 이 브라우저에서만(localStorage, 페이지마다 마지막 `?t=`) |
| AU-2(길이) | (가) 안내만: 2000자 넘으면 "열린 카드가 많습니다. 안 쓰는 카드를 닫아 주세요", 막지 않음 |
| NX-1(겹침) | 서버가 넣는 이름(`NEXUS_PUSH_URL`·`_LINK`·`_GUIDE`)과 겹치면 서버 값이 이김(서버 값을 목록 앞에, worker `addOnlyEnv`는 앞의 것을 남김) · `TERM`은 계속 막음 |

## 코드 사정 (12-14 조사)
- 관리 탁자 틀 = `feature/admin/AdminDesk.tsx`·`spec.ts`(`LIST_KEY` 하나 = 목록 카드), 배치 = `adminUrl.ts` `?t=키@x_y_w_h@부모키`, 카메라 = `useBoardUrl` `?cam=`. 메뉴(`PagePill`)는 빈 경로로 `navigate`
- `/admin` = `memberSpec.tsx` `adminSpec`(목록 카드 안 탭 회원·장비)
- 프리셋 이름 막기 = 서버 `envPreset.go` `checkVarName` + 화면 `feature/env/env.util.ts` `checkVarName`(시험 `env.util.test.ts`)
- 셸 env 조립 = `processApi.go`·`workerExec.go`가 `requireRunEnv(...)` 뒤에 `pushURLEnv(c)`를 붙임(NX-1 때 순서를 바꿈)
- 개발 vite 프록시는 `/api`만 → `/page`도 넣어야 함. 마크다운 라이브러리 없음(Go·npm 둘 다)
- 다음 마이그레이션 번호 = 00012(착수 때 다시 확인)

## 계획 (12-14 제시, Q10 답 대기 — 코드 안 건드림)
| 작업 | 난이도 | 추천 모델 | 직접/에이전트 |
|---|---|---|---|
| NX(NEXUS_ 허용): 서버 `envPreset.go`·화면 `env.util.ts` 막기 풀기(TERM 유지) + 서버 env를 목록 앞에 + 시험 | 하 | Opus (직접) | 직접: 지시문 비용이 더 큼 |
| PP 서버: `site_pages`(00012) + 관리자 API + `/page/{주소}` HTML·`.md`·내려받기, 비공개 404, goldmark, 공개 push면 `NEXUS_PUSH_GUIDE`, vite `/page` 프록시 | 상 | Opus (직접) | 직접: 공개·env 판단 |
| AL(관리자 탁자 목록 셋): `LIST_KEY` 하나 → 셋, 접기/펼치기 주소에, "주소 변경" 장비 목록으로 | 상(공용 틀 → `/devices`·`/updater` 영향) | Opus (직접) | 직접 |
| PP 화면: 페이지 목록 카드 + 편집 카드(md·미리보기·공개 칸·보기/삭제/저장) | 중 | Sonnet xhigh (herdr 칸) | 에이전트: API 약속을 먼저 정해 줌 |
| AU(관리 탁자 주소 기억): 페이지마다 마지막 `?t=` localStorage, 2000자 넘으면 안내 | 하~중 | Opus (직접) | 직접: AL과 같은 파일 |
| 시험: typecheck·vitest·Go `-race` + 새 API 시험 + 새 headless(목록 셋·편집·주소 기억) | 중 | Sonnet xhigh (herdr 칸) | 에이전트: 새 스크립트 = 코딩, 다시 돌릴 땐 high |
- 미리보기 렌더: 서버 렌더 API로 하나의 렌더러를 쓰는 쪽을 생각해 둠(화면에 md 라이브러리 안 늘림) — 착수 때 정함
- 빠른 진행안: API 타입을 먼저 정하면 PP 화면(`feature/page/` 새 폴더만)을 병렬로. `AdminDesk`·`spec.ts`·router는 나만. NJ는 env 조립 코드가 겹쳐 병렬 불가 → 파트 2
- 파트 순서: 파트 1 = PP(NX·PP·AL·AU) → 파트 2 = NJ(`REF-push-jump.md`)

## 진행 (12-14, 브랜치 `feat/public-page`, 커밋 전)
| 작업 | 상태 |
|---|---|
| NX(NEXUS_ 허용) | 끝: `envPreset.go`·`env.util.ts`(+시험) TERM만 막음, `processApi.go`·`workerExec.go` = `append(pushURLEnv(c), requireRunEnv(...)...)` |
| PP 서버 | 끝: 마이그레이션 `00012_site_pages.sql` · 쿼리 `sitePages.sql` · `router/sitePage.go`(+`sitePage_test.go`) · `pushURLEnv`가 `pushGuideEnv`도 붙임 · vite `^/page/` 프록시 · goldmark v1.8.7(GFM, 안전 모드) |
| 확인 | `~/.cache/nexus-claude/ct/smoke/pp-smoke.mjs` 30항목 통과(관리자 API·비공개 404·공개 HTML/원문/내려받기·vite 프록시·셸 env). **돌릴 때 `env -u NEXUS_PUSH_URL -u PUSH_KEY`** — 아래 "알게 된 것" |
| PP 화면 | 끝(herdr `pp1` Sonnet xhigh, 5분): `feature/page/`(목록·편집 카드, 초안 store, 미리보기 400ms, Ctrl+S, 삭제·닫기 확인 창). 메인이 0개일 때 "페이지0" 붙음 고침 |
| AL | 끝: `spec.ts` `lists`·`folded`·`onFold` · `AdminFrame` 접기 버튼·요약 · `AdminDesk` `withLists`(처음 = 첫 목록만 펼침, 옛 주소 = 빠진 목록을 아래에 접어 붙임)·`shownOf`(접힘 = 높이 64, 저장 h는 펼칠 때 높이) · `adminUrl` `@f` · member `DEV_LIST_KEY`=`ldev`·`MemberListBody tab`·`DeviceHeadActions`(주소 변경·대신 등록 → 장비 카드 머리 띠) · `useListState(page, fixed)` 카드마다 따로 저장 |
| AU | 끝: `AdminDesk`가 `?t=`·`?cam=`을 `admin.layout.<page>`에 기억, `?t=` 없이 오면 `<Navigate>`로 복원(/devices·/updater도) · 2000자 넘으면 위 가운데 안내 알약 |
| 확인 | 내 눈 확인 `~/.cache/nexus-claude/ct/smoke/al-shot.mjs`(처음·편집·새로고침·AU·긴 주소·옛 주소·/devices) 통과 |
| 시험 | herdr `w7:pH` `pp2`(Sonnet xhigh, 지시문 `~/.cache/nexus-claude/ct/pp-test-instructions.md`): f7 AL에 맞게 고치기 + 새 `pages` 묶음 + f7 전체 한 번 |
- 알게 된 것: 프로젝트에 prettier 설정이 없음 — `npx prettier --write` 하면 파일 전체가 80칸으로 바뀜(12-14 한 번 되돌림). 쓰지 말 것
- 사용자에게 보일 것: 목록 카드를 접어도 아래 카드는 제자리(빈틈 남음) · 길이 안내는 위 가운데 떠 있는 알약

## API 약속 (PP 화면이 쓰는 것)
| 요청 | 응답 |
|---|---|
| `GET /api/admin/pages?q=&f=all\|public\|private&page=&size=` | `{items:[{id,slug,title,public,size,updatedAt}], total, page, counts:{all,public,private}}` (회원·장비 목록과 같은 `pageList`, 정렬 = slug) |
| `GET /api/admin/pages/:id` | `{id,slug,title,public,size,updatedAt,body}` |
| `POST /api/admin/pages {slug,title,body}` | 201 같은 모양, 비공개로 시작 · 409 같은 주소 · 400 주소/제목/본문 |
| `PATCH /api/admin/pages/:id {slug?,title?,body?,public?}` | 200 같은 모양 |
| `DELETE /api/admin/pages/:id` | 204 |
| `POST /api/admin/pages/preview {body}` | `{html}` — 읽는 화면과 같은 렌더러(goldmark 안전 모드) |
- 규칙: 주소 `^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$` · 제목 1~120자 · 본문 256KB · `updatedAt` = 초(unix)
- 읽기: `/page/{slug}`(HTML, CSP `default-src 'none'`) · `/page/{slug}.md`(text/plain) · `?download` = 내려받기. 비공개는 관리자 세션만, 그 밖엔 404. 화면에서 "보기"는 `<a href target=_blank>`(SPA 라우터에 `/page` 없음)
- 지킬 것: goldmark에 `WithUnsafe` 넣지 않음(공개 페이지가 앱과 같은 출처 — 원시 HTML이 나가면 세션 쿠키가 걸린 출처에서 스크립트가 돎)

## 알게 된 것 (12-14)
- worker가 Nexus 셸 안에서 켜지면 worker 환경에 이미 `NEXUS_PUSH_URL`이 있어 E4(덮어쓰기 안 함)로 서버 값이 안 들어감(그 worker의 주소가 나감). 기존 동작, 이번 변경과 무관 — 시험 worker는 위 변수를 빼고 켬

## GE(전역 환경 변수) — 12-14 조율 끝, 파트 1 뒤·NJ 앞에 착수
| 번호(이름) | 결정 |
|---|---|
| GE-1(참조 방식) | (나) 편집 카드 옆에 변수 목록을 띄워 참고만. md 안 자리 표시 → 값 치환은 안 함 |
| GE-2(시점) | 파트 1(PP) 뒤, NJ 앞. `/admin` 네 번째 목록 카드(환경 변수) |
| GE-3(범위) | (12-14 사용자) `NEXUS_PUSH_LINK`(카드마다 다름)·`TERM`(강제) 빼고 관리자가 관리. 장비 자신의 환경은 목록에 안 보임. `NEXUS_PUSH_URL`·`_GUIDE` = "자동(지금 계산) / 직접 값"(비우면 자동, 자동일 땐 지금 계산 값을 흐리게, [자동으로 되돌리기]) — 확정. 관리자 변수 이름에서 `TERM`·`NEXUS_PUSH_LINK`는 막음 |
| GE-4(우선순위) | 확정: 장비 환경 > 관리되는 서버 값(`NEXUS_PUSH_URL`·`_GUIDE`)은 프리셋보다 셈(NX-1 유지) > 회원 프리셋 > 관리자가 만든 전역 변수(기본값 역할) |
- 지금 셸에 들어가는 값(12-14 조사): worker 장비 자신의 환경(`os.Environ`, E4로 가장 셈) · 서버 자동 `NEXUS_PUSH_URL`(PUBLIC_URL, 없으면 접속 주소) · `NEXUS_PUSH_GUIDE`(push 페이지 공개일 때, PP-4) · (예정 NJ) `NEXUS_PUSH_LINK` · 회원 프리셋 · worker가 덧붙이는 `TERM=xterm-256color`

## AR(관리 탁자 자리 되돌리기) — 12-14 구현·시험 끝(12-14 오후: `frame` 126/0 · `pages` 161/0)
- **구현(12-14)**: `src/feature/admin/adminLayout.ts`(새 파일, 단위 시험 `adminLayout.test.ts`) — `LIST_GAP` 32·`FOLD_H`·`shownOf`·`withLists`를 AdminDesk에서 옮김 + `pushBelow`·`resetLayout`·`sameLayout`. AdminDesk 메뉴 `reset`("자리 되돌리기", 흐림 = `sameLayout`)
- `resetLayout`: 목록 = (0,0)부터 세로, 나머지 = 부모가 놓인 차례(깊이 순, 같은 깊이는 배열 순 = 쌓임 순) `place(..., view 없음)` — 화면 가운데를 안 써서 늘 같은 결과(흐림 판정이 안정). 부모가 없으면 첫 목록 옆
- **펼침 밀기(시험에서 나온 "장비 카드 펼침 가림", 12-14 사용자 추천대로)**: 펼칠 때만 아래에서 겹친 카드를 32 띄워 사슬로 밂(`pushBelow`), 접을 때는 안 당김. 시험 칸 제안(맨 앞으로 올리기)은 페이지 카드가 뒤에 숨어서 버림
- "처음 화면 알약 가림"은 시험이 `cam=0,0,1`을 강제해서 난 것 — 실제 첫 진입(cam 없음)은 전체 맞춤 80%라 안 겹침(`~/.cache/nexus-claude/ct/smoke/ar-shot.mjs`로 1280x800·390x844 확인)
- 시험에서 나와 고친 것(12-14, Opus 직접): 장비 목록 줄에서 연 카드의 연 곳이 회원 목록(`list`) — `ListCard.tsx` 장비 줄이 `open`에 연 곳을 안 넘김(AL 전 탭 시절 그대로) → 장비 카드(`tab === 'devices'`)면 `DEV_LIST_KEY`. 간격 32·펼침 밀기 뒤 `place`가 20칸 다 막혀 겹치는 자리를 써서 드러남
- 남은 것: [전체] 뒤 [+ 페이지] 새 카드가 접힌 페이지 목록 카드 아래 절반을 덮음(시험 칸 참고 보고, 시험 항목 아님) — 안 고침, AR로 정리 가능
- 사용자: 접어도 아래 카드는 제자리(그대로 둠, 확정) + 앗차처럼 "배치를 처음으로 되돌리기" 필요 — 옮긴 카드·접어서 생긴 빈틈을 다시 정리
- 앗차 참고: community `ui/process/useProcessBoard.tsx` RS(자리 되돌리기) — 빈 바탕 길게 누르기 메뉴 "자리 되돌리기", 손으로 옮긴 자리·크기를 비워 규칙대로 다시 놓음(열린 카드·접힘 그대로), 다 보이게 카메라 맞춤, 옮긴 게 없으면 흐림
- 12-14 확정: 여는 곳 = 빈 바탕 메뉴만(배율 알약 "전체"에는 안 넣음) · 그 밖 추천대로(크기 처음대로·접힘 유지·카메라 전체·흐림·/devices·/updater도). 목록 카드 = 같은 x에 세로로 쌓음(사용자 확인: 비낌은 겹칠 때와 착각) — 사이 = **32px**(12-14 사용자, 처음 배치 `LIST_GAP`도 16 → 32로 바꿈 — 시험이 끝난 뒤 바꾸고, 시험 스크립트의 y 기대값(656 등)도 같이 맞춤) · 나머지 = `place`(겹치면 비낌)
- 제안: 같은 메뉴(빈 바탕 길게·오른쪽 누름, "전체 보기" 옆) · 목록 카드 = 맨 위부터 세로로 붙여 쌓기(접힘 높이 기준) · 나머지 = 연 곳 옆에 연 순서대로 다시 놓기(place) · 크기 = 처음 크기 · 지금 배치와 같으면 흐림 · /devices·/updater도
- 길이 안내 = 위 가운데 알약(사용자 확인 12-14)

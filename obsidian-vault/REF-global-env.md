# REF — GE(전역 환경 변수) (2026-12-14~, 브랜치 `feat/global-env`)

> → 이력 `history/global-env.md` · → `CURRENT.md` · 앞 파트 = `REF-public-page.md`(PP·AL·AU·NX·AR, 12-14 마감) · 다음 = `REF-push-jump.md`(NJ)
> 시안: https://claude.ai/artifact/JLKeUYLPifV58im1yA3Xft (① 환경 변수 카드 고치는 중 ② 페이지 편집 [변수]) · 로컬 사본 `~/.cache/nexus-claude/ct/ge-mockup/`
> 관리자가 모든 회원 셸의 환경 변수와 서버 값(`NEXUS_PUSH_URL`·`_GUIDE`) 직접 값을 정한다. `/admin` 네 번째 목록 카드 `lenv`

## 결정 (12-14 조율 끝, 파트 1 뒤·NJ 앞에 착수)
| 번호(이름) | 결정 |
|---|---|
| GE-1(참조 방식) | (나) 편집 카드 옆에 변수 목록을 띄워 참고만. md 안 자리 표시 → 값 치환은 안 함 |
| GE-2(시점) | 파트 1(PP) 뒤, NJ 앞. `/admin` 네 번째 목록 카드(환경 변수) |
| GE-3(범위) | (12-14 사용자) `NEXUS_PUSH_LINK`(카드마다 다름)·`TERM`(강제) 빼고 관리자가 관리. 장비 자신의 환경은 목록에 안 보임. `NEXUS_PUSH_URL`·`_GUIDE` = "자동(지금 계산) / 직접 값"(비우면 자동, 자동일 땐 지금 계산 값을 흐리게, [자동으로 되돌리기]) — 확정. 관리자 변수 이름에서 `TERM`·`NEXUS_PUSH_LINK`는 막음 |
| GE-4(우선순위) | 확정: 장비 환경 > 관리되는 서버 값(`NEXUS_PUSH_URL`·`_GUIDE`)은 프리셋보다 셈(NX-1 유지) > 회원 프리셋 > 관리자가 만든 전역 변수(기본값 역할) |
- 12-14 계획 승인: 편집 = 목록 카드 안 그 자리에서(GE-c) · 비밀 값 = 안내만 · **빠른안**(API 약속 파일 먼저 → 서버 GE-a·b 나, 화면 GE-c herdr 칸 동시) · **시안 먼저** https://claude.ai/artifact/JLKeUYLPifV58im1yA3Xft (로컬 사본 `~/.cache/nexus-claude/ct/ge-mockup/`, ① Main 고치는 중 ② Ref 페이지 편집 [변수]) 
- 12-14 시안 답: [변수] = 환경 변수 카드를 **그 자리에서 펼침**(새 참고 카드 안 만듦) · 카드 폭 560 괜찮음 · **켬/끔 있음**(관리자 변수 줄 왼쪽 스위치, 끄면 흐림 + 오른쪽 벽 "꺼짐" — 설정의 프리셋 줄과 같은 모양, `EnvTab.tsx` `Switch`) — 서버 값에도 둘지 확인 중
- **12-14 구현(브랜치 `feat/global-env`)**: 시안 확정("맘에 든다" — 서버 값엔 켬/끔 없음, DB엔 모든 행에 `enabled`라 나중에 화면만 바꾸면 됨)
  - 서버(나, 끝): `00013_global_env`(한 테이블 — 서버 값 이름의 행 = 직접 값, 없으면 자동 · `upper(name)` UNIQUE) · `router/globalEnv.go`: `GET /api/admin/env` → `{server:[{name,value|null,auto|null}], vars:[{id,name,value,enabled,updatedAt}]}` · `POST`·`PATCH /:id`·`DELETE /:id`(서버 값 행은 404) · `PUT /server/:name {value}`(null·'' = 자동) · 이름 400 = 규칙·TERM·NEXUS_PUSH_LINK·서버 값 이름, 409 = 대소문자 무시 겹침
  - 셸: `shellEnv(c, uid, presetIDs)` = 서버 값(직접 > 자동) + 프리셋 + 켜진 관리자 변수 — `processApi`·`workerExec` 둘 다. 옛 `pushURLEnv`·`pushGuideEnv` 없앰 → `pushBase`
  - 확인: `~/.cache/nexus-claude/ct/smoke/ge-smoke.mjs` 32항목 통과(셸: 프리셋이 관리자 변수를 이김, 꺼진 것 빠짐, 서버 직접 값이 프리셋을 이김) · `pp-smoke` 다시 통과 · go test 통과
  - 화면 약속 파일(내가): `src/feature/globalEnv/globalEnvKey.ts`(`ENV_LIST_KEY='lenv'`)·`api/globalEnv.api.ts` · GE-c 카드 = herdr 칸 `ge1`(지시문 `~/.cache/nexus-claude/ct/ge-screen-instructions.md`)
  - GE-d(나, 끝): `AdminDeskApi`에 `folded`·`fold`·`show` 추가(사용자 탁자 `MemberCards`는 빈 함수) · `PageEditCard` 머리 띠 [변수](`data-act="vars"`, 펼치고 두 카드 맞춤 / 다시 누르면 접음)
- 지금 셸에 들어가는 값(12-14 조사): worker 장비 자신의 환경(`os.Environ`, E4로 가장 셈) · 서버 자동 `NEXUS_PUSH_URL`(PUBLIC_URL, 없으면 접속 주소) · `NEXUS_PUSH_GUIDE`(push 페이지 공개일 때, PP-4) · (예정 NJ) `NEXUS_PUSH_LINK` · 회원 프리셋 · worker가 덧붙이는 `TERM=xterm-256color`


## 진행 (12-14 저녁)
- 화면 GE-c(칸 `ge1`, Sonnet xhigh): `globalEnv/component/GlobalEnvCard.tsx`·`globalEnvSpec.tsx`(560x640, 최소 416x320)·`api/queries.ts`·`store/edit.store.ts`(고치는 한 줄, 접어도 남음)·`util/globalEnv.util.ts`(+시험 6) · `memberSpec.tsx` lenv 연결. vitest 554
- 표시(시험용): `data-env-note` · `data-server`+`data-mode=direct|auto|none` · `data-act=edit-server|reset-auto|cancel|save` · `data-var`+`data-enabled` · `data-act=toggle-var|edit-var|delete` · `form[data-editing]` · `input[data-field=name|value]` · `data-env-off` · `data-fixed` · `data-error` · [변수] `data-act=vars`(aria-pressed)
- 칸이 바란 것(안 고침): 서버 값 이름 둘을 약속 파일에서 내보내기 · `FIXED_ENV`를 api 파일 밖으로(시험이 axios까지 읽음) · 값 4096바이트 화면 검사 없음(서버가 400)
- 눈 확인 `~/.cache/nexus-claude/ct/smoke/ge-shot.mjs`(흐름 13항목 통과)·`ge-zoom.mjs`(100% 모습) — 시안대로
- **나온 문제 → 고침(12-14, Opus 직접, 사용자 승인)**: 페이지 목록 줄로 연 편집 카드가 페이지 목록 카드를 덮음(목록 넷이 세로로 차면 `place`의 화면 쪽 20칸이 다 막혀 첫 자리 + 비낌(70% 넘게 가려야 비낌) → 부분 겹침). 파트 1 때 시험 칸이 본 "[+ 페이지] 새 카드가 접힌 목록을 덮음"과 같은 뿌리
  - 고침: `adminLayout.ts` `placeFree` — `place`가 겹치는 자리를 주면 연 카드 오른쪽·아래·왼쪽·위, 그것도 막히면 가장 오른쪽 카드의 오른쪽(관리 탁자만, 서버 place.go·사용자 탁자는 그대로). 단위 시험 3, `ge-shot` 다시 통과(편집 카드가 목록 오른쪽)

## AF·AM — 관리 탁자 손질 (12-14 저녁 조율, 같은 브랜치)
| 번호(이름) | 내용 |
|---|---|
| AF(접으면 따라옴) | 사용자: "펼쳐서 아래를 밀어냈으면 다시 접을 때 따라와야(내가 옮겼으면 안 움직임)". **(나) 확정**: 접을 때 그 카드 펼친 바닥 + 32(`LIST_GAP`)에 딱 붙어 있는(x 겹침) 카드를 사슬로 (펼친 높이 - `FOLD_H`)만큼 올림. 기록 안 둠(새로고침해도 같음). 옮긴 카드는 그 자리에 없으니 안 따라옴. **12-14 앞 결정 "접어도 아래 카드는 제자리"를 바꿈**. 버린 안 (가) 밀어낸 기록 기억 = 새로고침하면 잊고 처음부터 붙어 있던 카드는 안 따라옴. 자리 = `adminLayout.ts`(`pushBelow` 짝, 예: `pullBelow`) + 단위 시험 |
| AM(관리 탁자 모드) | 사용자: "관리자 쪽엔 선택모드·이동모드가 없네, 내 장비·업데이트도". 12-09 CM9(관리 탁자 모드 없음, `REF-move-mode.md`)를 바꿈. `AdminDesk` 하나라 셋 다 들어감. **위치 판 없음(2-a)** · **알약 = 사용자 탁자처럼 [전체 화면][배율][이동 모드](2-b, `ZoomPill camera`)**, [전체]는 빈 바탕 메뉴 "전체 보기"로 · 축소 이름표(`NameTags`)는 사용자 탁자 `Card` 모양 전용이라 이번엔 뺌(제안, 사용자 이견 없음) |

AM에 붙일 것(사용자 탁자 `pages/Table.tsx` 그대로 따라 함):
- 키: `watchAltChord` → `watchModeKeys`(Alt 길게·두 번 = 이동 모드, Alt 누른 채 = 간이, Ctrl 길게·두 번 = 선택 모드, 화살표 콜백 = 지금 `nav`). **의존(콜백)이 바뀌지 않게** — `REF-move-mode.md` "순서 의존"
- 상태: `camModeStore`·`selModeStore`·`quickModeStore`·`keyHoldStore`(Alt 누르는 동안 `camAlt`), 떠날 때 `setDeskMode('normal')`, 모드일 때 Esc = 끄기(입력칸 밖), MF2 포커스 해제(`bindDeskFocus` — 관리 탁자에 맞는지 볼 것)
- Board props: `camMode={camMode.on || camAlt || quick}` · `selecting`·`selectGrab`·`canSelect`·`onToggle={togglePick}`·`onSelectNone={clearPicks}`·`dblSelect`·`onSelectRect` · `pressHint` tap = 선택 모드 · `selectRef`는 `!camActive() && !selModeStore.get().on`일 때만 고름 · 카드가 닫히면 `keepPicks`
- 화면: `CamFrame` · `QuickPad onDir={nav}` · 메뉴 "이동 모드"/"선택 모드"(끝내기) · `ZoomPill camera`
- 시험: 단위 + headless 눈 확인(내가) → f7에 관리 탁자 모드 항목(칸)

**구현 (12-14 밤, Q14 = 빠른안)**
- AF: `adminLayout.ts` `pullBelow` — 접기 **전**(펼친 높이로 잼)에 부르고 그다음 folded를 켬(`AdminDesk` `api.fold`). 붙음 판정 = y 차이 1 미만 + x 겹침, 사슬은 올라온 카드의 바닥 + 32. 단위 시험 4개
- AM: `AdminDesk.tsx`에 위 목록 그대로. 다른 점: `canSelect` = 모든 카드(목록 카드 포함) · `bindDeskFocus`의 `kbOpen` = 늘 false(관리 탁자는 모바일 키보드 맞춤 없음) · 고름 정리 = `keepPicks(열린 카드)` · 화살표 고르기를 `stepDir`로 빼서 `QuickPad onDir`와 같이 씀(의존 = `pick` 하나라 안 바뀜)
- 확인: typecheck · vitest(admin 15) · `~/.cache/nexus-claude/ct/smoke/am-shot.mjs`(AF 5·AM 이동·선택·Esc·Alt·Ctrl 길게·페이지 옮기면 꺼짐, 1280·390 모두 통과). 폰 폭 선택 모드 끌기는 배율이 작아 머리 띠 `[data-card-head]`를 재서 눌러야 함(시험 쪽 함정)
- f7: 칸 `am1`(`w7:pJ`, 지시문 `~/.cache/nexus-claude/ct/am-test-instructions.md`) — `f7-lib` 목록 넷·`env`·`mode` 묶음 새로
- f7 1차(칸 `am1`): frame 128·pages 165·env 77·updater 146·mine·admin·account·settings·phone 통과, **mode 115/16** -> 고침(12-14 밤, 사용자 "진행" · AM-B2 = (가)):
  - AM-B1(간이 이동 안 켜짐): 십자키가 자리 기준으로 `[data-desk-tools]` 조상을 찾음 -> 관리 탁자도 알약·`QuickPad`를 그 상자(display: contents)로 감쌈
  - AM-B2(폰 알약 겹침, 390 폭 6~28px): **(가) 좁은 폭(xs)에서 왼쪽 알약 페이지 이름 글자 숨김**(로고 + ▾). 버린 안 (나) 가운데 알약 여백 줄이기 = 이동 모드 28px를 못 메움
  - MB1(메뉴 클릭이 샘, 모든 탁자·이번 전부터): 보드 오른쪽 누름 메뉴가 pointerdown만 막아 click이 밑 단추로 감 -> `Board.tsx` `eatClick`(고른 누름의 click 하나를 삼킴, 뗀 뒤 300ms 또는 다음 누름까지)
  - 작은 것: 모드 안내 글 폭 = 화면 - 24(줄바꿈, 사용자 탁자도 같이) · AR `resetLayout`이 `placeFree`를 씀(겹치면 둘레 빈자리)
  - 시험 2차: 칸 `am2`(지시문 `am-fix-test-instructions.md`) — `f14-quick` P11·`f11-spots` Q12 낡은 기대(관리 탁자 모드 없음)를 AM 기준으로 + MB1 항목

## 한 표 (12-30 사용자 "한곳에서 관리")
- supervisor가 셸에 늘 넣는 변수 = `router/shellVars.go`의 `shellVars` 표 하나. **변수를 늘리려면 여기 한 줄만** 더한다(이름·관리 여부·설명·값 만드는 함수). 넣기(`shellEnvAt`·`withTermVars`)·이름 막기·관리자 화면이 모두 이 표를 봄
- `site` = 서버 주소로 정해짐 / `term` = 터미널마다 다름(카드 없는 편집 실행에는 안 넣음) / 둘 다 없음 = worker가 넣음(`TERM`)
- `GET /admin/env` 응답에 `fixed: [{name, value|null, note}]` 추가. 화면에는 이름 목록을 적지 않음(옛 `FIXED_ENV`·`SERVER_NAMES` 지움). `NEXUS_AGENT_TOKEN`은 설명만(값을 응답에 넣지 않음)
- `NEXUS_MCP_URL`은 보기만(12-30 사용자 (가)): 잘못 고치면 모든 터미널의 AI 연결이 끊김
- 따로 남은 것: 안내 페이지 `user/site-pages/guide.md`의 변수 표(글이라 사람이 고침)

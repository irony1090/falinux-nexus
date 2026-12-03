# REF — React 탁자 프론트: F5(구역·방문자 화면) 구현·확인·찾은 것

> → `REF-react-rework-f5.md`(약속·결정·S5(서버 보강) 약속·구현 계획) · `REF-react-rework-s3.md`·`-s4`(서버 약속) · `REF-react-rework-front.md`(프론트 구현 지도) / → `history/react-rework-cards.md` · `CURRENT.md`
> 2026-12-03 시작. 진행 = 빠른 진행안, S5 ~ F5-3 = Fable 직접

## 구현 지도 (12-03)
| 곳 | 내용 |
|---|---|
| `src/feature/desk/api/zone.api.ts` | 구역·사람·초대 링크·누가 와 있나 API(약속 파일, 에이전트와 같이 씀) |
| `src/feature/desk/zone/snap.ts`(+ `snap.test.ts`) | 서버 `board/snap.go`와 같은 식: `slotRect`·`clampSplit`·`slotsFit`·`pushIn`·`zonesClash` + `snapSlotAt`(벽 36px(화면)·1/4 구간 = 귀)·`previewZone`(구역을 바꾸면 그 위 카드가 갈 자리) |
| `zone/zoneUi.store.ts` | 구역 설정 창이 보는 구역·그리기 모드. 개발 모드 `window.__zone.openSettings(id)` |
| `zone/zone.store.ts` | 끄는 동안 값: `draft`(구역 옮기기·크기·경계선 미리보기 + 카드 자리) · `draw`(그리는 구역) · `snap`(맞춤 미리보기, 0.6초 뒤 `armed`) · `lifted`(맞춤에서 끌어낸 카드). 놓으면 서버 -> `reload` -> 미리보기 지움 |
| `zone/ZoneLayer.tsx` | `ZoneUnder`(구역 몸, 카드 아래) · `ZoneOver`(이름표 탭·손잡이 여덟·경계선·맞춤 미리보기, 카드 위) · `ZoneDraw`(그리기 모드: window capture로 보드보다 먼저 누름을 받음) |
| `zone/ZoneSettings*.tsx` | F5-4(구역 설정 창) — herdr 칸 Sonnet xhigh |
| `pages/Invite.tsx` · `feature/invite/` | F5-6(초대 페이지) — herdr 칸 Sonnet xhigh. 손님 여부 = `auth.store` `isGuest()` |
| `pages/Table.tsx` | 구역 층 연결 · 바탕 메뉴(`menuFor`·`onPick`·`pressHint`) · 미리보기 카드 자리 덮어쓰기(`instant`) · 맞춤(`onDragOver`·`onDrop`·`onLift`·`grabSlop`) |
| 보드 유틸(`src/board`) 보탠 것 | `grabSlop(id)`(그만큼 끌어야 집힘, `gesture.ts` `liftSlop`) · `onLift(id)`(집는 순간, 크기를 돌려주면 잡은 점의 가로 비율 유지) · 마우스 오른쪽 클릭 = 드래그 유지 메뉴를 눌러서 고르는 방식으로(`ctxMenu`) |
| `app/router.tsx`·`authRoute.ts`·`RootLayout.tsx` | `/invite/:token` = `handle.open`(로그인 여부와 상관없이 열림, 자동 이동 안 함) |

## 동작 메모
- **이름표·손잡이·경계선은 `data-board-ui`** 라 보드가 누름을 안 가져감 -> 요소가 포인터를 잡아(`setPointerCapture`) 끌고, 보드 좌표 차이 = 화면 px / 배율. 화면에서 같은 크기 = `scale(calc(1 / max(var(--board-s), 0.5)))`
- **구역 크기 손잡이**: 못 가는 크기면 마지막으로 된 값에서 목표 쪽으로 격자 한 칸씩 가며 갈 수 있는 데까지(빨리 끌어도 한계에 붙음)
- **맞춤**: 주인 = 어느 구역이든 / 방문자 = 카드가 놓인 구역만(조작 이상). 칸이 종류 최소보다 좁으면 미리보기도 경계선을 옮긴 뒤의 칸. 맞춘 카드 = `canResize` 끔(크기 = 경계선) · 48px 넘게 끌어야 집힘 · 집히면 맞추기 전 크기로 · 놓으면 `unsnapCard`(자리 + `pre` 크기)
- **경계선**: 세로(`x`) · 열마다 가로(`yl`·`yr`) · 만나는 곳(`xyl`·`xyr`, 둘을 같이). 잡히는 폭 14px(화면) = 맞춘 카드의 이웃 쪽 변을 덮음(F5-Q10)
- **놓일 자리 그림자**: 맞춤 미리보기가 있는 동안 숨김(`canLandAt`)
- 타입 검사는 **`npx tsc --noEmit -p tsconfig.app.json`**(`-p .`은 `files: []`라 아무것도 검사 안 함 — 12-03 에이전트가 찾음, 그전 보고의 "tsc 통과"도 이 명령이었는지 의심할 것)

## 확인 (12-03, Claude 직접 — 저장소 시험은 "시험" 줄에서)
| 무엇 | 결과 |
|---|---|
| S5(서버 보강) | Go 단위 시험 통과 · 실제 호출 29항목 통과 |
| F5-2(구역 층) PC | 길게 눌러 메뉴 -> 그리기 -> 구역 · 이름표 끌기(카드 같이, 놓은 뒤 튐 없음) · 손잡이(밀어 넣기·한계) · 오른쪽 클릭 메뉴 · 과녁 · 겹치면 되돌림 = 19항목 통과 |
| F5-3(맞춤) PC | 머묾 -> armed -> 맞춤 · 누르기·30px 끌기 = 그대로 · 경계선·만나는 곳 · 종류 최소에서 멈춤 · 구역 키우기 = 비율 · 끌어내면 원래 크기 = 통과 |
| 폰 390 터치(배율 100%) | 길게 눌러 메뉴·밀어 고름 · 손가락으로 구역 그리기 · 카드 맞춤 · 이름표로 구역 옮기기 = 7항목 통과 |
| F5-4·F5-6 | 에이전트가 PC·폰 390 headless 통과, 스크린샷은 Claude가 봄 |

## 찾은 것 (고치지 않고 모음 — 사용자 보고 뒤 모델 정해 고침)
| 번호(이름) | 내용 | 원인 추정 | 어디서 |
|---|---|---|---|
| 찾음-F5-1(가득 찬 구역의 손님 쿠키) | 손님이 들어오다 409(구역 가득)를 받아도 세션 쿠키·서버 메모리 세션이 남음 -> `inviteInfo`는 `me=guest`, `GET /users/session`은 401, `DELETE /users/session`을 해야 풀림 | `invite.go` `acceptInvite`가 `startSession` 뒤에 인원을 검사(DB는 롤백, 쿠키·메모리는 남음) | F5-6 에이전트 |
| 찾음-F5-2(손님에게 403인 요청) | 손님이 탁자를 열 때 `GET /transfers`(`transfers.ts` `load`) · `GET /workers/instances`(`roster.ts`)가 403 | 회원 전용 API를 손님도 부름 -> F5-5(방문자 화면)에서 손님이면 안 부르게 | F5-6 에이전트 |
| 찾음-F5-3(작게 볼 때 터치로 카드 끌기) | 배율 50%에서 손가락으로 카드 머리 띠(화면 16px)를 끌면 안 집힘(100%는 됨) | 브라우저가 터치 누름의 대상을 가까운 버튼(카드 경로 줄 버튼, `data-board-ui`)으로 바꿔 줌 -> 보드가 누름을 무시. F2부터 있던 동작(F5 탓 아님) | Claude 폰 확인 |
| 찾음-F5-4(사람 목록 통째 바꾸기) | 누가 링크로 들어온 직후(화면 갱신 전) 주인이 단계를 바꾸면 그 사람이 빠질 수 있음 | `PUT /zones/:id/members`가 목록 통째 -> 한 명씩 바꾸는 API가 있어야 막힘 | F5-4 에이전트 |
| 찾음-F5-5(작은 것 둘) | "탁자를 찾을 수 없습니다" 버튼이 손님에게도 `내 기본 탁자로` · `Find.tsx`(찾기)를 거치면 `redirect`가 없어짐 | — | F5-6 에이전트 |


### 서버 시험 보강 결과 (12-03 낮, herdr 칸 `s5-test` Sonnet xhigh)
- `zones.py` 새 묶음 `snap` 262 · 262 통과(일부러 틀린 desk 여섯 가지를 다 잡음) · 라벨 띠로 깨진 기존 3건 고침 · `cards.py` 543 · 540 · 건너뜀 3 · `procs.py` 182 · 178 · 건너뜀 4 · `invites.py` 441 · `links.py` 340 실패 0. 전체 이어 돌리기(`snap` + `race`·`device`·`proc`)는 안 함. 로그 = 칸의 scratchpad `s5/`

| 번호(이름) | 내용 | 원인 추정 |
|---|---|---|
| 시험-S5-1(옛 기대 4건) | `zones.py` 카드의 구역 묶음 3건(구역을 옮기거나 줄이면 카드가 빠진다고 기대)·신호 1건(`CARDS:CHANGE` 기대) | 시험이 옛 규칙: F5-Q3(구역을 옮길 때 카드 같이)·분할-8(밀어 넣음) 뒤로는 카드가 안 빠짐. 서버는 약속대로 |
| 시험-S5-2(큰 맞춘 카드를 풀 때 크기) | 4000보다 큰 맞춘 카드에 `x`만 다르게 주면 맞춤은 풀리는데 칸 크기(예: 11984x5984)가 남음 | `placeCard`가 w·h 없이 맞춤을 풀 때 `pre` 크기로 돌리지 않음(프론트는 `pre`를 보내서 안 보임) |
| 시험-S5-3(줄인 구역의 경계선이 막힘) | 왼쪽에만 폴더를 맞추고 경계선 0.838인 구역을 폭 302로 줄이면 줄여지지만, 그 뒤 경계선 변경·같은 칸 다시 맞춤이 400 | 줄이기는 `SlotsFit`(종류 최소만)으로 보고, 경계선은 `Clamp`(빈 쪽도 구역 15%)로 봄 -> 두 검사가 달라 갈 수 없는 상태가 생김 |
| 시험-S5-4(맞춤·이동의 잠금 전 자격) | 코드만 읽음: `card.go` `relevel`이 잠그기 전에 읽은 자격을 씀 -> 사람을 빼는 순간 기다리던 방문자의 맞춤·이동이 통과할 수 있음 | `splitZone`에 넣은 "잠근 뒤 다시 확인"이 카드 쪽엔 없음 |
| 시험-S5-5(같은 칸에 카드 둘) | 같은 칸에 둘째 카드를 맞추면 받아서 겹쳐 놓임 | 약속에 없음 — 막을지 둘지 결정 |

- 개발 DB에 남은 것: 에이전트 시험 중 생긴 손님 행(든 구역 없음)은 정리 고루틴 대상 · desk 메모리에 409 뒤 세션 몇 개(찾음-F5-1, 재시작하면 없어짐)

## F5-5(방문자 화면) + 서버 시험 고침 결과 (12-03 오후, Opus 직접)
- **서버**: 시험-S5-2(큰 맞춘 카드를 풀 때 크기) = `placeCard`에서 맞춘 카드에 자리만 다르게 주면 `pre` 크기로 · 시험-S5-3(줄인 구역의 경계선이 막힘) = `fitZoneCards`가 크기를 바꿀 때 `SlotsFit` 대신 `Clamp`로 검사하고 맞춘 비율을 저장(프론트 `draftZone`도 `clampSplit`으로 같게) · 시험-S5-4(맞춤·이동의 잠금 전 자격) = `relevel`이 잠근 뒤 방문자 자격을 다시 읽음(부르는 곳 다섯 모두 탁자 행을 먼저 잠금) · 누가 와 있나 응답에 `zoneIds`(새 쿼리 `ListBoardZoneMembers`, 옛 `ListZoneMatesOnBoard` 지움) · 찾음-F5-1(가득 찬 구역의 손님 쿠키) = 손님 세션은 응답 직전에 시작 · 찾음-F5-2(손님에게 403인 요청) = `GET /workers/instances`를 `requireVisitor`로(S4 손님에게 여는 API 목록이 늘어남), `GET /transfers`는 프론트가 손님이면 안 부름
- **프론트**: `presence.store.ts`(탁자를 다시 읽을 때마다·`BOARD:PRESENCE`마다 다시 읽음) · 이름표 = 주인 "사람 N" / 방문자 "내 단계 · X" + "주인 이름"(`boardsStore.shared`의 `ownerNickname`) + 와 있는 사람 얼굴(주인 = secondary 색, 손님 = 점선) "N명"/"아무도 없음", 폰은 있을 때 "N명"만 · 방문자가 카드(같이 끌리는 카드 포함)를 구역 밖으로 끌면 빨간 점선(`zone.store` `out`, ZoneOver가 그림), 놓으면 제자리 + 알림 "구역 밖으로는 주인만 꺼낼 수 있습니다", 판정은 격자에 맞춘 놓일 자리로 · 탁자 없음 화면 버튼 = 손님은 "볼 수 있는 탁자로"(목록을 다시 읽고 `/`)
- **확인**: Go 빌드·`go test`(board·router) 통과, tsc·vitest 192 통과, desk 8022 다시 띄움(14:05). headless `scratchpad/s5/z5.mjs`(주인·방문자 두 창 + 폰 390, 시험 계정 `f5chk-visitor`를 개발 DB에 만들었다가 지움) 16항목 통과
- **시험 칸**: `s5-fix1`(w7:p3, Sonnet xhigh, 지시문 `scratchpad/f5-agents/s5-fix1.md`) = 시험-S5-1(옛 기대 4건) 고치기 + `snap`에 S5-2·3 확인 + `invites.py`에 `zoneIds`·409 쿠키 없음·손님 명부 + `cards.py`·`procs.py` 한 번

## F5-7(겹침·제스처) 결과 (12-03 오후, Opus 직접)
- **겹침-1(가려진 부분 보이기)** = `feature/desk/component/CardOverlaps.tsx`(보드 over 층 SVG, 위 카드 모서리 6px로 자름, 종류 색 점선 1.2px·45% + 면 3.5%). Table이 `items`(미리보기 자리 반영)로 계산, 끄는 카드는 빼고(`onLift`·`onDrop`의 `dragging`) 놓으면 다시. 세 번째 카드가 그 위에 있어도 표시가 그 위로 보임(시안과 같음)
- **제스처-1(두 손가락 = 어디서든 탁자)** = `gesture.ts`: 터치가 둘이 되면 어디를 눌렀든 보드가 둘 다 가져감(`spare` = 보드가 안 가져간 터치, `takeTwo`). 먼저 쥔 요소는 `lostpointercapture`로 자기 끌기를 버림(ZoneLayer `useWorldDrag` = `cancelDraft`, ImageCard = 손가락 지움). 이미지 카드 자체 핀치 없앰(F5-Q8). 단위 시험 3개 더함(19개)
- **찾음-F5-3(작게 볼 때 터치로 카드 끌기)** = 터치 누름은 `elementFromPoint`로 손가락 자리 요소를 다시 찾음(브라우저가 가까운 버튼으로 옮긴 대상을 되돌림)
- **초점-1(두 번 누르기 = 가로 맞춤)** = `CameraTools.tsx` `fitWidthOn`(여백 12px, 최대 200%, 세로가 넘치면 머리 띠가 화면 위 12px)
- **확인**: tsc·vitest 192(+3) 통과. headless `scratchpad/s5/z7.mjs` 8항목 통과(겹침 3 · 두 번 누르기 2 · 폰 두 손가락 2 · 폰 50% 머리 띠 끌기 1). 한 번은 두 번 누르기 단계에서 페이지가 240초 멈춤(그 뒤 4번은 재현 안 됨, 옆 칸 시험 부하와 겹친 때) -> `f5-zones` 결과에서 다시 볼 것
- **프론트 시험 칸**: `f5-zones`(w7:p2, Sonnet xhigh, 지시문 `scratchpad/f5-agents/f5-zones.md`, 대화 기록 `a3e7774e-…jsonl`) = `scripts/check/f5-zones.mjs` + 묶음 `layer`·`snap`·`settings`·`visitor`·`invite`·`overlap`. 5051을 `s5-fix1`(대화 기록 `df754b42-…jsonl`)이 쓰는 동안은 기다림

## 서버 시험 고침 칸 결과 `s5-fix1` (12-03 오후)
- `zones.py` 전체 1731·통과 1729·실패 1·건너뜀 1 · `invites.py` 468·467·1 · `cards.py` 543·540·0·3 · `procs.py` 182·178·0·4. 서버 고침을 되돌린 변이 빌드 6가지 모두 잡음. 대화 기록 `df754b42-…jsonl`, 로그 `scratchpad/f5-agents/s5-fix1/`
- 줄이기 한계: 경계선이 자동으로 옮겨지므로 앞 칸의 "폭 502·높이 342는 400"이 200이 됨(새 한계 폭 424·높이 304). 빈 쪽 15% 때문에 덜 줄어드는 경우(폭 302·310 = 400, 311 = 200)도 있음

| 번호(이름) | 내용 | 원인 추정 | 추천 |
|---|---|---|---|
| 시험-F5-1(장비 카드만 둔 구역의 장비 명부) | 장비 카드만 있는 구역의 손님·회원이 `GET /workers/instances`에서 그 장비를 못 받음(빈 배열) -> 장비 카드 켜짐·꺼짐 안 보임 | `ListVisibleWorkerInstances`·`FilterDeviceWatchers`가 `node_permission`(폴더 카드의 `root_node_id`)만 봄. 장비 카드 범위가 없음. CURRENT "안 본 것 = 손님의 장비 항목"이 이것 | Opus 직접 |
| 시험-F5-2(zones.py 탁자 50개 한도) | 전체 실행 때 `proc_kill`이 계정 A의 탁자 50개 한도에 걸려 예외(`proc`만 돌리면 69/69) | snap 묶음 함수가 자기 탁자를 안 지움(고치기 전부터) | 시험 스크립트 한 곳 |
| 시험-F5-3(4000 넘는 카드에 같은 크기를 줌) | 맞춘 큰 카드에 새 `x` + 지금 칸과 같은 `w`·`h` -> 맞춤은 풀리는데 종류 최대 4000으로 안 줄어듦 | `placeCard`가 크기가 바뀔 때만 `Fit` | Opus 직접(한 줄) |

## 프론트 시험 칸 `f5-zones` 결과 + 고침 (12-03 저녁)
- 저장소 시험 `scripts/check/f5-zones.mjs` + 묶음 `f5-layer`·`f5-snap`·`f5-settings`·`f5-visitor`·`f5-invite`·`f5-overlap`(+`f5-lib`), 5051·5062·임시 DB가 `f4-cards`·`desk/*.py`와 같아 동시에 못 돌림. 첫 결과 422·413·실패 9
- 고침(Opus 직접): 시험-F5-4(확대 중 탭 멈춤) = `Board.tsx` `animateTo` 진행 값 0 아래 막음 + `backdropGrid` 배율 방어(첫 rAF 시각이 t0보다 앞서 배율 음수 -> 격자 반복 무한, community 원본에도 같은 줄) · 시험-F5-5(이름표 버튼이 손잡이에 가려짐) = 이름표 zIndex 1 · 시험-F5-6(위 변 손잡이가 이름표에 가려짐) = 위 변 손잡이 안쪽(위 "구역 카메라" 표)
- 시험-F5-2(zones.py 탁자 50개 한도) = 칸 `s5-fix2`(Haiku)가 고침 -> `zones.py` 1743·0 실패 · 시험-F5-1·3 서버 고침 -> `invites.py` 468·0 실패
- 구역 카메라(카메라-1~4) 뒤: vitest 201(`zoneCam.test.ts` 6 더함) · Claude headless `s5/z8.mjs` 8항목 · `ONLY=layer` 82·0 실패(과녁 기대를 새 규칙으로 바꾸고 카메라 항목 4개 더함) · `overlap` 41·0
- 알고 둘 것: 화면 아래 오른쪽 축소 지도가 오른쪽 아래 꼭짓점 손잡이를 덮을 수 있음 · 이웃에 닿은 두 구역은 맞닿은 변 손잡이가 가까이 붙음

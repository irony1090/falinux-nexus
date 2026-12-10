# REF — React 탁자 프론트: F3(터미널 카드) 구현·시험

> → `REF-react-rework-f3.md`(약속: 지킴-1 ~ 지킴-10 · 새-1 ~ 새-8 · 복사-1 · 휠-1 · 단축키-1) · `REF-react-rework-front.md`(프론트 지도) · `REF-react-rework-s2.md`(서버 약속) / → `history/react-rework-cards.md` · `CURRENT.md`
> 2026-12-02 F3-1(조사) ~ F3-5(복사) Fable 직접 구현. F3-6(시험 스크립트) = herdr 칸 `f3-term`(Sonnet xhigh)

## 구현 (`apps/frontend-react/src`)
| 곳 | 내용 |
|---|---|
| `feature/process/api/process.api.ts` | 목록·조회·실행 셋(응답 `{process, card}`, 본문 `place`)·종료·크기·크기 주인·스냅샷. 시각 값은 unix 초 그대로 |
| `feature/process/store/term.store.ts` | 스토어 하나(`termStore` = `procs`·`owners`·`takenBy`·`gone`) + xterm 묶음 `Map`. `bindTerm(socket)`(앱 시작) · `ensure(hash, uids)`(탁자의 터미널 카드를 등록: 조회 -> 실행 중이면 스냅샷 -> **그 뒤에** xterm 생성) · `registerExec`(이 탭 실행 직후, F4가 씀) · `prune(hash, keep)` · `resetTerms`(로그아웃) · `kill`·`syncSize`·`takeSize`·`sendText`·`focusTerm`·`attach`/`detach`(붙인 곳을 쌓음) |
| `feature/process/util/seam.ts` | 이음매 계산을 순수 함수로 뺌: `afterOff`(스냅샷 뒤 보관분)·`liveCut`(실시간 묶음)·`fromStart` + 시험 `seam.test.ts` 14개 |
| `feature/process/util/` 나머지 | `xtermIme.ts`·`xtermQuery.ts`(그대로 옮김) · `touchScroll.ts`(손가락 이동 px를 배율로 나눔) · `scaleMouse.ts`(window capture, Ctrl+휠은 보정 안 함) · `clipboard.ts`(복사-나 ~ 복사-라 + Ctrl+C·V + Ctrl+휠은 xterm이 안 받음) · `keysOff.ts`(단축키-1, userPrefs `term.keysOff` = uid 목록) |
| `feature/process/component/TermView.tsx` | xterm 상자. 사본 판별 = 조상에 `[data-board-item]` 없음 -> 붙이기만. 원본 = `ResizeObserver` -> 150ms 뒤 fit(주인) 또는 주인 칸 수로 `resize`. xterm이 지금 이 상자에 붙어 있을 때만 크기를 건드림 |
| `feature/process/component/TermCard.tsx` | `TermCard`(머리 띠 칩·단축키 끄기·크기 가져오기·X 표·종료 확인창·PgUp·PgDn·안내 칩·볼 수 없음) · `TermSeat`(주인 자리 표시) |
| `feature/desk/component/CardFrame.tsx` | props `title`·`pill`·`actions`·`closeTitle` 더함 · **휠-1(카드 위 휠)**: 카드 뿌리에 native `wheel` 리스너(Ctrl 없으면 `stopPropagation`) · `data-card-kind`·`data-act="close"` |
| `pages/Table.tsx` | 터미널 카드 그리기 · 자리 표시(`hidden` + `watchers > 0`)는 탁자에 남김 · 카드 목록이 바뀌면 `ensure`·`prune` · 모아 보기에서 치운 카드를 누르면 `showCard` · 단축키 검사 `deskKeysOffAt` |
| `app/bootstrap.ts` · `desk.store.ts` | `bindTerm` · 로그아웃 때 `resetTerms` · `showCard` |

- 패키지: `@xterm/xterm` 6.0.0 · `@xterm/addon-fit` 0.11.0(옛 Vue와 같은 판, 글꼴·옵션도 같게)
- 개발 확인용 `window.__term`(DEV 빌드만): `handleOf(uid)` · `store`

## 구현하며 정한 것
| 항목 | 내용 |
|---|---|
| 이음매 끝 값 | 옛 Vue는 보관분을 쓴 뒤 "마지막 off"를 보관분의 마지막 값으로 덮었음 -> 보관분이 전부 스냅샷 안쪽이면 끝이 스냅샷 off 아래로 내려가, 스냅샷보다 먼저 만들어졌는데 늦게 도착한 묶음이 한 번 더 그려질 수 있음. 새 코드 = 둘 중 큰 값(`afterOff`, 시험 있음) |
| "앞 출력 없음" 안내 | 옛 것은 "새로고침인가"로 정했음. 새 것 = 스냅샷을 못 받았고 보관분이 처음(off 0)부터가 아닐 때만 |
| 정리 범위 | 탁자를 바꿔도 xterm 유지(새-1). 정리 = 그 탁자에서 카드가 사라진 것 중 끝났거나 종료 요청된 것(`boardOf`로 탁자 구분). 다른 탁자의 끝난 터미널은 그 탁자를 다시 볼 때까지 남음 |
| 제목 | 장비 파일 실행(`nodeId` 없음) = 파일 이름(`{WORKER_SHELL}` = "셸", `{WORKER_EDITOR}` = "편집 파일") + 실행한 폴더 / 노드 실행 = 노드 이름(`GET /nodes/:id` 한 번 읽어 모듈에 둠, 이름 바뀜 반영은 F4에서) + 장비 |
| 복사-다 보탬 | 마우스 모드에서는 **오른쪽 누름도 프로그램에 보고**되고 그 보고가 선택을 지움(메뉴가 뜨기 전에 "복사"가 꺼짐) -> xterm 선택이 있으면 오른쪽 `mousedown`을 xterm에 안 넘김(`contextmenu`는 그대로) |
| 탁자 단축키 넘기기 | xterm 키 처리(`attachCustomKeyEventHandler`)에서 Ctrl+Alt+화살표·숫자는 `false`(= PTY로 안 보냄) -> window의 탁자 처리로 감. 그 터미널이 단축키를 껐으면 xterm이 처리하고 탁자는 `deskKeysOffAt`으로 건너뜀 |
| Ctrl+휠 | xterm `attachCustomWheelEventHandler`가 Ctrl+휠을 안 받음(스크롤 안 함) -> 보드가 확대·축소 |

## 손으로 써 보기 (F3-Q1(손으로 써 볼 입구))
- `python3 scripts/check/supervisor/open-term.py [--cwd 폴더] [--cmd 실행파일] [--device desk-dev] [--board 탁자hash]` -> 개발 desk(8022)에 셸 터미널 카드 하나. 그 뒤 `http://127.0.0.1:8021`에서 그 탁자를 봄. 개발 계정 = `apps/frontend-react/.env.development.local`
- 필요한 것: desk 8022 · desk worker(`desk-dev`) · vite 8021(띄우는 법 = `CURRENT.md` "떠 있는 것")

## 직접 확인 (12-02, 실제 desk + headless Chrome, 탁자 배율 55%)
| 확인 | 결과 |
|---|---|
| 터미널 카드가 뜨고 프롬프트·입력·한글 출력 | 됨(칩 RUN, 제목 "셸") |
| 셸에서 끌어 10글자 선택(배율 55%) · 오른쪽 클릭 입력창 값 | 맞음 |
| 모드 1003을 켠 뒤 Shift+끌기 -> 마우스를 움직여도 선택 유지 -> 오른쪽 클릭 입력창 값 -> Ctrl+C 클립보드 | 됨(오른쪽 누름 보탬을 넣은 뒤) |
| OSC 52(포커스 있음) -> 클립보드 · 오른쪽 클릭 입력창 값 | 됨(한글 포함) |
| 머리 띠로 끄는 동안 xterm이 사본에, 놓으면 원본으로 | 됨(붙인 곳 2 -> 1) |
| typecheck · vitest | 통과 · 126(112 + 14) |

## 시험 (F3-6(시험 스크립트))
- `apps/frontend-react/scripts/check/f3-term.mjs`(1,199줄) + `f3-env.mjs`(임시 DB `nexus_f3term_tmp` · desk 5051 · vite 5062 · 시험용 worker 장비 `f3-chk`, `f2-env.mjs`를 import). herdr 칸 `f3-term`(Sonnet xhigh) 작성, 12-02 Claude가 다시 돌려 같은 결과 확인
- 실행: `cd apps/frontend-react && node scripts/check/f3-term.mjs`(약 130 ~ 140초, `ONLY=<묶음>`·`KEEP=1`·`SUPERVISOR_BIN`·`WORKER_BIN`). 실패 때만 `scripts/check/out/f3-<묶음>-N.png`
- **결과(12-02 고친 뒤)**: 185항목 · 통과 184 · 실패 0 · 건너뜀 1(고치기 전 = 176 · 173 · 실패 2, 아래 표는 그때 항목 수. 고치며 `owner` +4(빈 자리 누름) · `copy` +5(모드 재전송 재현))

  | 묶음 | 항목 | 실패 | 묶음 | 항목 | 실패 |
  |---|---|---|---|---|---|
  | open(열기) | 11 | 0 | drag(카드 끌기) | 12 | 0 |
  | io(입출력) | 11 | 0 | resize(크기) | 6 | 0 |
  | restore(복원) | 11 | 0 | close(닫기·종료) | 21 | 0 |
  | reconnect(재연결) | 6 | 0 | keys(단축키 끄기) | 16 | 0 |
  | owner(크기 주인) | 13 | 0(건너뜀 1) | copy(복사) | 20 | 0 |
  | scale(배율) | 15 | 0 | seat(자리 표시·방문자) | 20 | **2** |
  | wheel(휠) | 11 | 0 | error(콘솔·서버 오류) | 3 | 0 |
- 건너뜀 1 = 다른 계정이 크기를 가져갈 때 빼앗긴 탭의 안내 칩(`data-term-taken`): 서버 규칙(`sizeOwner.go` K4)상 칩은 스크립트 주인 계정이 다른 계정 탭에서 가져갈 때만 뜨고 다른 계정 탭은 연결된 탭의 크기를 못 가져감(403) -> 두 계정이 번갈아 주인이 되는 구성이 필요, 이번 범위 밖
- 시험이 실행하는 법: 앱에 실행 입구(F4)가 없어 탁자를 안 보는 별도 "실행 탭"이 REST로 실행(요청 탭엔 서버가 신호를 안 보내므로). 보는 탭은 `take-size`를 눌러 주인이 됨
- **시험 환경 함정**: 개발 vite(8021)가 떠 있으면 vite 8의 `vite:command-lock`이 같은 폴더의 두 번째 vite를 막음 -> 시험 환경은 `--bypass-lock`으로 띄움(`f3-env.mjs`, 12-02 `f2-env.mjs`에도 넣음 — 그 전엔 `f2-desk.mjs`가 "vite가 안 뜸"으로 실패)
- `f2-desk.mjs` 다시: 157/157(12-02, 고친 뒤에도) · `procs.py` 182 · 178 · 건너뜀 4(`nodeName` 항목 2개 더함) · tsc · vitest 131
- 시험-F3-1 재현 = `copy` (라): 누름을 받으면 40ms 뒤 마우스 모드를 다시 보내는 가짜 프로그램(`REMODE_PY`)이 끌기 움직임 보고 수를 셈. 수정을 끄면 `DRAGS=0`으로 실패함을 확인. `SHOT=1` = 자리 표시 화면을 `out/f3-seat-look.png`로 남김(모양 확인용)

## 고친 것 (12-02, 사용자 답 = F3-2는 가 방식, Fable 직접)
| 문제 | 고친 곳 | 내용 |
|---|---|---|
| 시험-F3-1(쉬었다가 끌면 드래그가 안 됨) | `process/util/mouseKeep.ts`(새) · `term.store` `bindMouseKeep` | **버튼이 눌린 동안**에만, 지금보다 낮은 마우스 방식 켜기만 든 `CSI ? … h`를 xterm에 안 넘김(`isLowerMouseSet`, 단위 시험 `mouseKeep.test.ts`). 떼어 놓은 동안엔 안 건드림(낮은 방식으로 정말 내려가는 프로그램을 막지 않게). 다른 인자가 섞인 한 줄(`?1000;1006h`)은 그대로 넘김 = 못 고침(그런 프로그램은 아직 못 봄). 실제 Claude Code(카드 29)로 확인: 모드 재전송 뒤에도 끌기 보고 13건·복사됨 |
| 시험-F3-2(방문자 화면의 스크립트 카드 제목) | 서버 `processDto.go` `withNodeNames` · 쿼리 `ListNodeNames` / 프론트 `nodeName` | process REST 응답에 `nodeName`(스크립트 실행만, 노드 읽기 권한을 따로 안 봄 = process를 볼 수 있으면 받음). 소켓 `PROCESS:UPDATE`엔 없어 스토어가 옛 값을 지킴. 프론트의 `GET /nodes/:id`(`useNodeName`) 지움. 이름이 바뀌면 다시 읽기 전까지 옛 이름 |
| 관찰-F3-3(주인 아닌 탭의 빈 자리) | `TermCard` 몸통 `onMouseDown` | xterm 밖 몸통을 누르면 `preventDefault` + `focusTerm` |
| 찰떡 정리 | `components/Chaltteok.tsx`(새, 공용) · `TermCard` | `CtGroup`(`edge` l·r = 벽에 닿는 끝만 곧게, `size` sm·md·lg) > `CtSeg`(`tone`, `onClick` 있으면 버튼) · `CtActions`(창 아래 끝 블록). 상태 칩 = 작은 알약 / PgUp·PgDn = 카드 오른쪽 벽 묶음 하나 / 크기 빼앗김 안내 = 오른쪽 벽 라벨 / 종료 확인창 = 끝 블록(Paper `overflow: hidden`) / 자리 표시 = 묶음 하나. headless 캡처로 모양 확인. **F4부터 새 버튼·라벨은 이 컴포넌트로** |
- 함정: emotion이 `:first-child`를 콘솔 오류로 알림(시험의 "콘솔 오류 없음"이 깨짐) -> 첫 칸 선택자는 `:not(* + *)`

## 사용자 확인·찾은 문제 (12-02, 위에서 고침)
- 사용자 직접 확인: 셸에서 복사 됨 · Claude Code에서도 복사 됨
- **시험-F3-1(쉬었다가 끌면 드래그가 안 됨)** — 사용자 "Claude Code에선 Shift를 안 누르면 드래그 자체가 안 되는 것 같다". 재현(headless, 실제 Claude Code v2.1.334): 한동안 입력이 없다가 누르면 Claude Code가 약 40ms 뒤 마우스 모드를 다시 보냄(`?1000h ?1002h ?1003h ?1006h`). xterm 6은 `?1000h`를 받는 순간 "끌기 보고 없음" 방식으로 내려가며 document의 `mousemove`(끌기 보고) 리스너를 떼고, 뒤따르는 `?1002h`·`?1003h` 때 **다시 달지 않음**(누를 때만 닮, `CoreBrowserTerminal` `onProtocolChange`) -> 그 끌기는 누름·뗌만 보고되고 움직임이 0건 -> 선택 안 됨. 바로 이어서 다시 끌면 됨(모드를 다시 안 보내므로). 옛 Vue도 같은 xterm이라 같은 문제였을 것
  - 고칠 방법(안): 지금 방식이 더 높은데(`drag`·`any`) 낮은 방식의 켜기(`?1000h`, `any`일 때 `?1002h`)가 오면 xterm에 안 넘김(`registerCsiHandler`). 프로그램은 보통 셋을 묶어 보내므로 결과가 같음
- **찰떡 미적용(사용자 물음)**: F2의 머리 띠 창 버튼 묶음만 찰떡. F3에서 넣은 것은 `REF-design-chaltteok.md`를 안 보고 MUI 기본 모양으로 넣음 = 상태 칩 · PgUp·PgDn(완전히 동그란 버튼 = 규칙에서 틀린 모양) · 종료 확인창 버튼(창 아래 끝 블록이어야) · 자리 표시 버튼 · 크기 빼앗김 안내 칩. 약속-4(찰떡 적용) 위반 -> 고칠 것(12-02 사용자 "네가 적절하다 싶을 때 해도 돼, 기억만 하고 있으면 돼")
- **시험-F3-2(방문자 화면의 스크립트 카드 제목)** — `f3-term.mjs` `seat` 실패 2건, 원인 하나. `TermCard`의 `useNodeName`이 `GET /nodes/:id`로 이름을 읽는데, 구역으로 들어온 방문자는 카드는 보지만 노드는 못 읽음(404) -> 제목이 `노드 4`로 나오고 콘솔에 404가 남음. 고칠 방법(안): 가) 서버가 카드·프로세스 응답에 이름을 실어 줌(카드로 판정 = S3 규칙과 맞음, 서버 고침) 나) 프론트만: 404면 `cmd` 파일 이름으로 대신(콘솔 404는 남음)
- **관찰-F3-3(주인 아닌 탭의 빈 자리)** — 크기 주인이 아닌 탭은 주인 칸 수로 그려 xterm 아래에 빈 자리가 생기는데, 그 자리를 누르면 xterm에 포커스가 안 감(약속에 없는 동작, 시험은 xterm 안쪽을 누름). 고칠 방법(안): 몸통 빈 자리 누름 = `focusTerm`
- 개발 탁자에 남긴 것: 카드 29 = Claude Code 터미널(재현용, `open-term.py --cmd claude`)


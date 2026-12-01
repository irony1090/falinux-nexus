# REF — React 탁자 프론트: Nexus 프론트·서버 조사 (옮길 것 목록)

> → `REF-react-rework.md`(결정) · `REF-react-rework-board.md`(community 보드) · `REF-react-rework-plan.md`(계획) / → `history/react-rework.md`
> 2026-11-30 조사 에이전트가 `apps/frontend/src`를 읽어 정리(줄 수는 근사). 스택 = Vue 3.5 · vue-router 5 · Vuetify 4 · @tanstack/vue-query 5 · axios · xterm 6(fit·serialize) · CodeMirror 6 · dayjs · js-cookie, SCSS 약 990줄

## 페이지
| 주소 | 화면 | 타일 판 |
|---|---|---|
| `/`, `/w/:hash` | `pages/index.vue` -> `TileWorkspace` | 보드(칼럼 흐름, 서버 저장) |
| `/devices` · `/admin` · `/updater` | `MemberPage`(+ updater 타일) | 관리 판(칼럼 흐름, 배치는 주소 `?t=`) |
| `/login` · `/signup` · `/find` | 106 · 72 · 98줄 | 없음 |

## 타일 종류 (서버 `tileKind.go`와 짝, 모두 `TileFrame.vue` 304줄이 감쌈)
| 종류 | 줄(약) | 주요 파일 | 바깥 라이브러리 | 배치 층에서 받는 것 |
|---|---|---|---|---|
| terminal | 1,780 | `processTerm.store` 535 · TerminalTile 238 · terminalRestore 156 · touchScroll 127 · process.api 189 | xterm·fit | 실제 px 상자(ResizeObserver -> fit -> PTY 크기) · `activeId` · 최소화 · 키보드 위 띄우기 |
| folder | 3,900(핵심 1,900) | FolderTileBody 618 · cellDrag.hook 364 · node.api 320 · nodeOps.store 292 · ShareDialog 289 | vue-query · CodeMirror | 자식 타일 크기 `newSize` · `activate(id)` · 페이지 가장자리 띠 · 위치 번호 `posOf` |
| device | 1,850 | DeviceTileBody 551 · transfers.store 257 · worker.api 195 | vue-query · 파일 끌어 놓기 | `rootTab` · `newSize` · `activate` |
| viewer | 600 | ViewerTileBody 285 · VideoViewBody 211 | 없음 | 자기 상자 크기 · 두 손가락 벌리기 충돌 표시 |
| 관리·업데이트 타일 | 약 5,500 | Member* · Upd* 8개 · `memberBoard.store` 231 | vue-query | 별도 N x M 칼럼 흐름 |

## 배치 층 (새 프론트에서 없어지거나 다시 정의)
- 핵심 = `node/store/tileGrids.store.ts` 389(칸 수·채우기·페이지·active·닫은 뒤 이웃) · `TileStrip.vue` 359 · `tileDrag.store` 270 · widget 폴더(판 계약 `pagerBoard.store` 47·`pagerDrag` 150·`TilePeek` 195·`tileOrder` 63·`tileSplit` 84·`tileDrop` 109)
- 판 계약(`PagerBoard`)의 낱말이 전부 칼럼·scrollLeft 기준이라 그대로 못 옮김

| 칼럼·페이지 전제 기능 | 자유 배치에서 |
|---|---|
| 페이지 점·"1-2 / 3" | 없어짐 |
| 미니맵(`TilePeek`) | 판 전체 축소 보기로 |
| 알약 끌기(칼럼 훑기·active 한 칸) | 다시 정의 |
| Ctrl+Alt+숫자·위치 번호 `posOf`(= 흐름 순서) | "번호"의 뜻을 새로 정함 |
| `?focus` + `revealCol` | 그 카드로 카메라 이동 |
| 가장자리 띠(끌다 페이지 넘김) | 끌다 가장자리에서 카메라 자동 이동 |
| 닫은 뒤 active = 같은 번호 이웃 | 공간·z 기준 규칙 필요 |
| 타일 크기 0.5/1 · "이 화면에선 다르게 보임" | w·h px |
| 개요 보기(줄인 판 + 다른 보드, 보드 간 끌기) | 축소(배율 < 1) |
| 최소화(배치에서 빠짐)·터미널 탭 | 유지하되 다시 정의 |
| 키보드 위 띄우기(`tileFloat` = 칸 rect 읽음, `position: fixed`) | **transform 아래에선 fixed가 안 먹음** -> 다시 설계 |

## 배치 저장 (서버)
- 표 `tile_trees`(작업 공간마다 한 행, `tree` JSON + `version`). 문서 = `{rootId, order[], tiles{id: Tile}}`, 서버 미러 `cmd/supervisor/router/tileDoc.go` `tileItem`(`size{w,h}` = 0.5 또는 1만 허용)
- `GET/PUT /api/tiles[/:hash]` 본문 `{tree, version}`, 409 = 그 사이 다른 저장. Vue `tileTree.store` 517줄 = 300ms 모아 보냄 · 409면 대기 중 조작을 서버 트리에 다시 얹음 · 3번 충돌이면 다시 읽음
- 서버가 타일을 넣는 곳(터미널·보기 타일, `tilePlace.go` 269줄) · 보드 간 이동 `POST /workspaces/:hash/tiles/move {tileId, to, after}`
- **확인(11-30 Claude)**: Vue 스토어는 타일을 `JSON.parse(JSON.stringify())`로 복사 = 모르는 필드를 그대로 돌려보냄. 서버는 Go 구조체로 읽으므로 **구조체에 필드를 더해야** 보존됨

## 그대로 복사할 수 있는 것 (Vue를 안 씀)
- 공통: `api.util` 87 · `dragSession` 175 · `index.util` 352 · `userPrefs.util` 36 · `socketWake.util` 10 등
- xterm 보조: `touchScroll.util` 127 · `xtermIme.util` 23 · `xtermQuery.util` 25
- API 모듈(vue-query 없는 것): tile 121 · board 58 · process 189 · transfer 98 · settings 19 · user/account/email
- 거의 순수: `websocket.hook` 375(핵심은 일반 코드, `ref`/`watch`/`provide`만 Vue)

## 조심해서 옮길 것 (지켜야 할 것)
| 영역 | 파일 | 지켜야 할 것 |
|---|---|---|
| 터미널 스토어 | `processTerm.store` 535 | xterm 인스턴스는 스토어에(컴포넌트는 DOM만 붙였다 뗌) · 모르는 uid 출력 64KB/10초 보관 · 스냅샷과 실시간 이음매(`off`) · `replaying` 중 질의 응답 막기 · 재연결 = 먼저 resync 표시 후 스냅샷 · 선택 있으면 Ctrl+C = 복사 |
| 터미널 화면 | ProcessTerminal 84 | 크기 주인 = fit -> resize -> `syncSize`, 주인 아님 = PTY 칸 수 고정 + 스크롤 상자 · 150ms 모음 · 0/NaN 건너뜀 |
| 한글 입력 | `xtermIme.util` | 빈 `compositionend` 뒤 두 번째 `insertText` 막기, `term.open` 뒤 호출 |
| 터치 스크롤 | `touchScroll.util` | 10px 탭 여유 · 가로는 브라우저에 · 일반 버퍼 = `scrollLines`, alt 화면 = 가짜 휠 · 관성 0.95 |
| 모바일 키보드 | `virtualKeyboard.hook` 74 · TileWorkspace · `tileFloat` 42 · TerminalKeyBar 93 | 열림 = 보이는 높이 < 기준 - 120 · 열린 동안 body 높이 고정 + `overflow: clip` · 포커스 터미널만 fixed로 띄움 · 키 줄 40px |
| 소켓 | `websocket.hook` 375 · `tabId.util` 40 | 무제한 재연결 2초 -> 30초 · `wake()` · CONNECTING 5초 넘으면 버림 · PING 탐침 |
| 트리 동기화 | `tileTree.store` 517 | 조작은 바꾸기 전에 검사·여러 번 해도 같은 결과 · `gen`으로 늦은 응답 버림 · 재연결 때 resync |
| 끌기 | `dragSession` 175 · `cellDrag` 364 | 마우스 = 거리 / 터치 = 길게 누르기 · 끈 뒤 400ms 클릭 무시 |

## UI 부품 (MUI로 바꿈)
- Vuetify 태그: `v-icon` 110 · `v-list-item` 37 · `v-btn` 34 · `v-card` 20 · `v-menu` 18 · `v-dialog` 15, 아이콘 = MDI 글꼴. 테마 색 `terminal`·`share`·`acct1`~`acct6`
- 찰떡 입력칸 `Ct*` 6종(15~28줄) + `CtCode` 198(CodeMirror) · TileScroll 97 · StickyBox 155 · Skeleton · AppDialog 134(내용 v-html) · 알림

## 정적 SPA 전제
- API 주소 = `VITE_API_URL` 또는 `location.origin` + `/api`, 소켓 주소도 거기서. 빌드 = `scripts/build/frontend.sh`(`VITE_API_URL=`, `--outDir build/<이름>/web`). supervisor가 `WebDir`를 Echo Static `HTML5: true`로 내보냄. 쿠키 인증 `withCredentials`

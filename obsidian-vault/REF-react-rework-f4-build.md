# REF — React 탁자 프론트: F4(폴더·장비·이미지·영상 카드) 구현·시험

> → `REF-react-rework-f4.md`(약속: 범위·지킬 규칙·F4-Q1(폴더 두 번 누름) ~ Q6(장비 카드 메뉴)) · `REF-react-rework-f4-test.md`(F4-6(시험) 스크립트·찾은 것) · `REF-react-rework-front.md`(프론트 지도) · `REF-design-chaltteok.md` / → `history/react-rework-cards.md` · `CURRENT.md`
> 2026-12-02 F4-1(공용 바탕) Opus 직접 -> F4-2(폴더 카드)·F4-3(장비 카드)·F4-4(이미지·영상 카드) herdr 칸 셋(Sonnet xhigh) 동시 -> 공용 고침 Opus 직접

## F4-1(공용 바탕) 구현 (12-02 Opus 직접)
| 곳 | 내용 |
|---|---|
| 서버 `router/videoPos.go`(새) + 쿼리 `SaveVideoPosition` | `GET/PUT /api/viewers/video/position` 되살림. 저장 조건 = 그 파일의 영상 카드가 **내가 볼 수 있는 탁자**(내 탁자·내가 든 구역)에 있을 때만(옛 = 내 타일 트리에 보기 타일) — 닫힌 뒤 늦게 온 저장이 행을 되살리지 않게(P1) |
| `common/api/queryClient.ts` | react-query 클라이언트를 모듈로(소켓 신호가 React 밖에서 무효화) |
| `common/dialog/dialog.ts` + `components/AppDialog.tsx` | 공용 알림·확인 창(Vue appDialog 대신, 글자 그대로 = escape 불필요). `alertDialog`·`confirmDialog`(danger면 Enter 안 묶음)·`openDialog`(버튼 key). RootLayout에 한 번 |
| `feature/node/api/node.api.ts` · `store/nodeSignals.ts` | 노드 API + 훅(`useListChildren`·`useGetNode`·`useNodePath`·`useNodeRuns`) + 무효화. `NODE:*` -> `invalidateNode`, `STATUS`·`PROCESS:UPDATE`·`CARDS:CHANGE` -> 실행 목록(300ms 모음), 다시 붙으면 전부 |
| `feature/worker/` | `api/worker.api.ts`(+ 영상 위치) · `api/transfer.api.ts` · `store/roster.ts`(명부 + `DEVICE:CHANGE`·`ZONES:CHANGE`) · `store/transfers.ts`(Vue 전송 스토어를 createStore로, 서버 칸 `tileId` = 카드 id 글자) · `hook/useWorkerDir.ts` · `util/` |
| `feature/desk/cardActs.ts` | `goIn`(카드 안 이동) · `openFrom`(새 카드 + F4-Q3(같은 파일 카드)) · `execScript`·`openDeviceDir`·`execFile`·`adoptProcess`(place = 지금 탁자 + 그 카드 -> `registerExec` -> `applyCard` -> `revealCard`) · 인스턴스 고르기(`pickStore` + `component/InstancePick.tsx`) · `runOn`(카드별 진행 `busyStore` + 실패 알림) |
| `feature/desk/useCardTitle.ts` | 종류별 자동 제목(폴더 = 노드 이름, 장비 = 경로 끝 + 인스턴스 라벨, 이미지·영상 = 파일 이름 + 인스턴스) — CardFrame·모아 보기 목록·이름표가 같이 씀 |
| `feature/desk/component/dir/` | `CardBody.tsx`(`CardScroll`·`PathBar`·`CardNav`·`Crumb`) · `PathInput.tsx` · `DirGrid.tsx`(`DirGrid`·`DirCell`·`DgBtn`·`DgLbl`) · `RowMenu.tsx`(`RowMenu`·`InfoRows`) · `useItemPress.ts` |
| `feature/desk/cardBody.ts` + `pages/Table.tsx` | 종류 카드 계약 `CardBodyProps {card, selected, onPick, onClose?}` + BODY 표(폴더·장비·이미지·영상) + `revealStore` 받아 고르기(요청 번호로 한 번만) + `InstancePick` + 아래 줄 `TransferPill` 자리 |
| 자리만 | `feature/folder/FolderCard.tsx` · `device/DeviceCard.tsx`·`TransferPill.tsx` · `viewer/ImageCard.tsx`·`VideoCard.tsx` -> herdr 칸 셋이 채움 |

- 확인: typecheck · vitest 131 · 개발 desk headless(폴더 카드 제목 "내 루트"·모아 보기 목록·영상 위치 GET 200/PUT 204·콘솔 오류 없음(밖에서 닫은 카드 다시 읽기 404만))
- 지시문(scratchpad `f4/brief-common.md` + `brief-folder`·`-device`·`-viewer`): 칸마다 자기 폴더만, 공용은 읽기만(필요하면 "공용 요청"), 끌기는 F4-5로 남기고 `data-node-id`·`data-entry-path`만 붙임, CodeMirror 없음 -> 내용 편집은 textarea(나중), 시험은 칸마다 자기 탁자를 만들어 개발 환경에서

## F4-2(폴더 카드) · F4-3(장비 카드) · F4-4(이미지·영상 카드) — herdr 칸 셋 결과 (12-02 오후)
| 칸 | 폴더(줄) | 담은 것 | 칸의 headless |
|---|---|---|---|
| `f4-folder` | `feature/folder/` 1,649 | `FolderCard.tsx` + `component/`(칸·경로 줄 도구·창 셋(이름·내용 편집 = textarea·장비)·실행 목록 팝업·접속 점) · `hook/useSelection.ts`(카드별 선택) · `store/clipboard.ts`·`nodeOps.ts`(`pasteNodes`·삭제) · `util/path.ts`·`rules.ts`·`text.ts` + 시험 23 | 78/78 + 추가 33/33 + 오류 8/8 |
| `f4-device` | `feature/device/` 1,197 | `DeviceCard.tsx` · `DeviceTools.tsx`(보내기 메뉴) · `EntryGrid.tsx` · `TransferPill.tsx` · `UnregisteredDialog.tsx` · `NewFileDialog.tsx` · `pathText`·`entryText` + 시험 | 90/90 + 15/15 + 미등록 7/7 |
| `f4-viewer` | `feature/viewer/` 약 700 | `ImageCard.tsx` · `VideoCard.tsx` · `zoom.ts`(+ 시험 12, 저장 키 `c<카드 id>`) · `ViewNotice.tsx` · `useDeviceOnline.ts` | 마우스 50/50 + 끊김·터치 24/24 |

- 칸이 정한 것(그대로 둠): 폴더 칸 메뉴에 `새 카드` · 편집 단계 미만이면 `내용 보기`(읽기만) · 다른 폴더로 가거나 선택 항목을 지우면 선택 끝 · 380px 미만 카드는 선택 묶음 아이콘만. 장비 머리 띠 ⋮는 주인만 · 올릴 수 없는 카드에 파일 놓기 = 거부. 이미지 다시 불러올 때 주소에 `&r=`(Chrome이 같은 주소의 옛 그림을 씀) · 포인터 좌표 ÷ 탁자 배율 · 3px 넘게 움직여야 끌기 · 저장 위치로 옮기기 전 0초는 저장 안 함
- **장비 `새 파일` = 조작 20**(12-02 사용자 확정): 장비 디스크의 일반 파일을 편집기로 엶(Nexus 스크립트 노드 아님 = 폴더 카드 `새로 -> 새 스크립트`, 편집 30). 같은 20의 `여기서 셸`로도 파일을 만들 수 있어 30으로 올려도 막는 것이 없음
- 칸의 실수(외부로 나간 것 없음): 폴더 칸 `git status` 한 번(읽기만) · 영상 칸 시험 계정 비밀번호를 자기 세션 로그에 한 번 출력 · 장비 칸 첫 실행이 위 폴더에 파일 둘을 올렸다 지움. Claude도 남은 데이터 확인 중 개발 DB 비밀번호를 대화 로그에 한 번 출력(`dev.env` 읽을 때 가림 패턴이 안 맞음 -> 이후 `set -a; . dev.env`로 변수만 씀)
- 확인 못 한 것: 실제 방문자 계정 · Windows 장비 · 실기기 터치 · Firefox · 미등록 가져오기 성공 경로 · 인스턴스 둘 이상 고르기 창 · 삭제·붙여넣기 부분 실패 알림

## 공용 고침 (12-02 오후 Opus 직접, 칸들의 "공용 요청" 모음)
| # | 문제 | 고친 곳 |
|---|---|---|
| 1 | 터치로 목록이 스크롤되지 않음(폴더·장비·모아 보기) — 보드 CSS가 `data-board-scroll` 터치를 끄는데 `data-board-ui` 안이라 보드도 안 움직임 | `board/view/Board.tsx`: `data-board-ui` 안(또는 같은 요소)의 스크롤 칸 = `touch-action: pan-x pan-y`. 장비 카드 임시 처리 지움 |
| 2 | 첫 폴더 카드를 화면에서 열 입구 없음 | `RootCardBody.tsx`: 탭 둘 `[카드 목록 \| 내 루트]`(약속 모음-2(탭 둘)). 내 루트 = 맨 위 "내 루트 전체를 카드로 열기" + 루트 폴더(누름 = 폴더 카드)·스크립트(누름 = 실행). `data-root-tabs`·`data-tab`·`data-root-list`·`data-root-open` |
| 3 | 메뉴(포털) 안 누름이 React 트리로 칸·경로 줄까지 올라감 | `RowMenu.tsx`: Menu에서 click·pointerdown/up·mousedown·contextmenu 멈춤(칸들의 자체 막음은 그대로 둠) |
| 4 | 칸 버튼이 경로 후보 목록 위에 그려짐 | `CardScroll` 스크롤 몸통 `isolation: isolate` |
| 5 | 꺼진 primary·danger `CtSeg` 안 흐림 · `DgLbl`(onClick 없음)이 `title`·`data-*`를 버림 · 버튼이 브라우저 기본 글꼴 | `Chaltteok.tsx` · `DirGrid.tsx` · `main.tsx` 전역 `button, input, textarea, select { font-family: inherit }` |
| 6 | `HScroll` 두 벌 | `feature/desk/component/dir/HScroll.tsx` 한 벌 |
| 7 | 영상 카드 내려받기 진행 줄 없음(F4-Q5(전송 목록 자리)) | `feature/worker/component/TransferRow.tsx`·`CardTransfers.tsx` · `util/transferText.ts`(+ 시험)로 옮김, 장비·영상 카드가 같이 씀 |
| 8 | 끌기 사본인지 알 값 없음(DOM으로 판별) | 보드 `ItemContext.copy`(Ghost가 그릴 때 true) -> `CardBodyProps.copy`. 영상 카드가 씀(터미널 `TermView`는 아직 DOM 판별) |
| 10 | 카드 겹침(제 확인에서) | **버그 아님**: 부모·`at` 없이 API로 연 카드는 (0,0) + 70% 넘게 가릴 때만 비킴(자리-3). 화면에서 여는 카드는 늘 부모가 있음 |

- 미룸: **9(내용 편집 창이 카드에 속함 -> 카드를 닫거나 탁자를 바꾸면 저장 안 한 내용이 사라짐)** = F4-5(끌기) 뒤에 창을 탁자 한 곳에 두는 설계로
- 확인: typecheck · vitest 183 · Claude headless(새 탁자에 다섯 카드 콘솔 오류 0 · 내 루트 탭 두 가지 열기 + 이음선 · 터치 끌기로 장비 목록 185px · 메뉴 바깥 누름이 칸을 안 고름) · 칸 시험 다시: 폴더 78/78·33/33, 영상 50/50·24/24, 장비 89/90(실패 1 = "끝 근처 스크롤 -> 다음 페이지" 1.5초 기다림이 셋 동시 실행에서 모자람 — 상세 값은 600으로 통과 쪽, 시간 문제)
- **함정 — vite 빈 파일**: 큰 파일(`Board.tsx` 등)을 고치는 순간 vite가 빈 내용을 잡아 앱 전체가 흰 화면(`does not provide an export named ...`). 고친 파일을 `touch`하면 풀림. 고친 뒤 headless가 로그인에서 멈추면 먼저 의심
- 칸 시험 스크립트(재부팅 때 사라짐, F4-6(시험)에서 참고): 장비 = `/tmp/claude-1000/-home-jh-bae-irony-nexus/a9d04616-a727-47b7-93e7-f12e20094250/scratchpad/f4/script/`(`fixtures.sh` 뒤 `run.mjs`) · 폴더 = `.../c682316b-5573-44f4-b6f2-c86c5dd74ae9/scratchpad/f4folder/`(`scenario.mjs`·`extra.mjs`) · 영상 = `.../85fb397b-e388-4077-9b7a-6f86928cb9d3/scratchpad/viewer/`(`fx/`를 ffmpeg로 다시 만든 뒤 `setup` -> `main` -> `offline` -> `teardown`)

## F4-5(끌기) + 미룬 9(편집 창 자리) 구현 (12-02 저녁 Opus 직접)
| 곳 | 내용 |
|---|---|
| `common/util/dragSession.ts` | Vue `DragSession` 옮김: 마우스 6px / 터치·펜 0.5초 길게 누르기, 시작 전 10px 움직이면 취소(스크롤), Esc·창 벗어남 = 취소, 끝난 뒤 0.4초 click·contextmenu 버림, `blockTouch(root)`(끄는 동안 touchmove preventDefault — 터치 시작 전부터 비수동 리스너) |
| `feature/desk/drag/cellDrag.ts` | 공용 엔진 `useCellDrag`(F4-5a(끌기 바탕)): 터치 = 들기 -> 8px 움직이면 끌기, 안 움직이고 떼면 `check`(칸끌기-A). 놓을 곳 판정 순서 = ① 쓰는 쪽 `ownJudge`(자기 목록) ② 다른 카드 `useDropTarget` 등록(`judge(payload, hit, copy)` -> `Into`) ③ 탁자 빈 곳(`[data-board-item]`·`[data-board-ui]` 아님) = `newCard` -> `openFrom(parent, {...nc, at})` + `showLanding`(KINDS `def` 크기). 매 프레임 = 목록 끝 32px 자동 스크롤 + 탁자 가장자리 28px 카메라 이동(`BoardHandle.nudge` 새로). Ctrl 바뀜 = 다시 판정. `dragView` 스토어(칩·강조) |
| `feature/desk/drag/DragChip.tsx` | 칩(아이콘·이름·외 N개 + "→ 놓으면 일어날 일") + 끌기 애니메이션 전역 `<style>`(`@property --dg-dwell`·`dg-dwell`·`dg-land`·`dg-jelly`, sx 안엔 @property를 못 둠). Table에 한 번 |
| `feature/desk/drag/useFlip.ts` | 순서가 바뀌면 칸이 미끄러짐(Vue TransitionGroup 대신 FLIP). 판정은 offset이라 transform이 판정을 안 흔듦 |
| `feature/folder/hook/useFolderDrag.ts` | F4-5b(폴더 칸 끌기) = Vue `cellDrag.hook.ts` 옮김: 칸 가장자리 = 순서 미리보기, 넣을 수 있는 폴더 가운데 ½ = 0.6초 머물면 넣기, 그 밖 = 반씩 앞·뒤, 빈 자리 위 = 그대로(흔들림 방지 ②), 놓기 = `orderNodes`(X들을 Y 뒤로) / 넣기 = `pasteNodes`(Ctrl = 복사) + 옮긴 칸 줄어들기·못 옮긴 칸 되살리기. **칸 찾기는 offset을 쓰고 화면 px ÷ 카드 배율**(탁자 배율로 그려지므로). 다른 카드에서 온 칸 받기 = 폴더 칸 위면 그 폴더, 아니면 이 카드 폴더 |
| `feature/device/DeviceCard.tsx`·`EntryGrid.tsx` | F4-5c(장비 칸 끌기) 같은 엔진(끌기-Q1 = 터치 지원). 다른 장비 카드 = 그 폴더로 `copyTo`(파일만, 같은 장비 같은 폴더는 막음). 빈 곳 = 하나면 디렉토리 -> 장비 카드, 이미지·영상 -> 보기 카드(F4-Q3(같은 파일 카드) 그대로) |
| 미룬 9 | `feature/folder/store/scriptEdit.ts` + `component/ScriptEditHost.tsx`(RootLayout에 한 벌, AppDialog 앞) — 카드를 닫아도 쓰던 내용이 남음. 로그아웃이면 닫음 |

- 확인(Claude headless): 폴더 = 순서(d3를 d1 앞) · 0.6초 머물러 넣기(s1 -> d2, 테두리 차오름·강조 스크린샷 확인) · 빈 곳 = 새 폴더 카드(이음선) · 다른 카드로 옮기기 / 장비 = 장비 사이 보내기 · 디렉토리·이미지를 빈 곳 = 새 카드 · **터치 길게 눌러 끌어 보내기** · 터치 길게 눌렀다 떼기 = 체크 / 편집 창 = 카드를 지워도 창·내용 남음. 콘솔 오류 0(밖에서 지운 카드 다시 읽기 404만)
- 칸 시험 다시(끌기 뒤 누르기 규칙이 바뀜 = 길게 누르기 체크가 끌기 엔진으로): 폴더 78/78·33/33, 장비 90/90 전부 통과
- 만들며 잡은 것: ① `o.dropped?.(into, copy, into.run())` — dropped가 없으면 인자도 안 불려 run이 안 됨(장비 놓기가 아무 일도 안 함) -> run 먼저 ② 장비 카드 `scroll` ref를 선언 전에 읽어 그리기 오류(TDZ, typecheck로 안 잡힘) ③ vite 빈 파일 함정 두 번 더(`touch`)

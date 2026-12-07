# REF — React 탁자 프론트: M-0(조사) 결과 (옛 DB에 든 것 · desk와 차이)

> 12-04 `REF-react-rework-m.md`에서 나눔(10k 초과) / → `REF-react-rework-m.md`(M 단계·옮김 규칙·도구) · `history/react-rework-m.md` · `CURRENT.md`

## M-0(조사) 결과 — test3 `nexus_build` (12-04, 읽기만)
### 표 모양 (옛 goose 24 <-> desk goose 7, `information_schema` 칼럼 비교)
| 묶음 | 표 | 차이 |
|---|---|---|
| 모양이 같음(그대로 복사 가능) | `users`·`devices`·`processes`·`worker_instances`·`user_sessions`·`user_settings`·`video_positions`·`update_*` 8개·`updaters`·`email_tokens`·`email_attempts` | `users.is_guest`(desk에만, 기본값) |
| 조금 다름 | `nodes` | `ord` numeric -> bigint · `position_x/y` 없어짐 |
| 옛 것에만(변환 필요) | `tile_trees`(보드 한 행 = `tree` JSON) · `node_shares` · `process_shares` | -> `boards`·`cards` / `zones`·`zone_members` |
| desk에만 | `boards`·`cards`·`card_hides`·`zones`·`zone_members`·`zone_invites` | - |

### 든 데이터 (test3)
| 표 | 행 | 메모 |
|---|---|---|
| `users` | 10 | 보드 있는 회원 8 |
| `devices` | 4 | 주인 1명 |
| `nodes` | 89 | FOLDER 50 · SCRIPT 39 |
| `tile_trees`(보드) | 10 | 타일 합 43, **종류는 전부 folder**(터미널·장비·보기 타일 0). 타일 = `{id, uid, type, nodeId, parent, size{w,h = 0.5/1}, shownAt}`, 문서 = `{rootId, order[], tiles{}, fwd, back}` |
| `node_shares` | 5 | 주인 3 -> 폴더 200을 67(10)·66(20)·65(30) 세 단계로 · 폴더 14·222를 65(10) |
| `process_shares` · `processes` | 0 · 0 | 살아 있는 터미널 기록 없음(이 PC worker는 집 서버에 붙어 있음) |
| `user_sessions` · `user_settings` | 5 · 1 | |
| `update_deployments` | 7 | bundles·files·devices = 0 |
- 뜻: test3는 데이터가 작고 실사용은 집 서버 -> **실제 옮김 대상은 집 서버 DB**(안 봄, M-1 전에 볼지 물음). test3는 옮김 도구의 연습 대상

### 기능 차이 (코드)
| 본 것 | 결과 |
|---|---|
| HTTP 경로(옛 133 · desk 133, `grep` 등록 줄 비교) | 옛 것에만 = 공유(`/nodes/:id/shares`·`/processes/:id/shares`·`/shares/mine`)·타일 문서(`PUT /tiles`·`/:hash/tiles/move`·`/bind`·`/processes/:id/tile`)·`/viewers`·`/tabs/active` = 전부 카드·구역 API로 바뀐 것. 그 밖의 경로는 desk에 다 있음 |
| 소켓 토픽 | desk에 더해짐 = `BOARD:PRESENCE`·`BOARDS:CHANGE`·`CARDS:CHANGE`·`ZONES:CHANGE`, 옛 것에만 있는 것 없음(`grep` 기준) |
| 남은 TODO | `pages/Table.tsx` 설정 "앱 단축키 끄기" 연결 · `cmd/supervisor/router/subscribe.go` active 배지 |
| BACKLOG에서 갈아타기 전에 볼 것 | 다크 테마("F7 또는 M 전에"라고 적어 둠) · 탁자 알림 · 업데이트 글 편집기(textarea) |
| 빌드 스크립트 | `scripts/build/`에 supervisor·frontend(Vue)·worker·updater만 있음 -> desk·React용 없음(M-3) |
| worker | 브랜치에서 worker·protocol이 바뀜(`root.go` 뿌리 밖 거절, `protocol/messages.go` +13줄, master 대비 10파일) -> 갈아탈 때 **새 worker 배포 필요**. 옛 worker <-> desk, 새 worker <-> 옛 supervisor 호환은 안 봄(M-3·M-4에서 확인) |
- 안 본 것: 집 서버 DB · test3가 실제로 `nexus_build`를 쓰는지(vault 기록 기준, env 파일은 안 열어 봄) · 화면 단위 기능 대조(경로 대조만 함)
- 조사 임시 파일(재부팅 때 사라짐): scratchpad `m0/`(칼럼·경로 목록)

## M-0(조사) 집 서버 (12-04, 결과 받음)
- 회사에선 집 서버에 ssh·원격 불가 -> 사용자가 집 서버에서 돌릴 읽기 전용 스크립트를 만듦: `build/home-update/261204-m0-survey.ps1` + `261204-m0-survey.sql`(`BEGIN READ ONLY ... ROLLBACK`, 집계만 — 이름·메일·키·경로 안 나옴, 결과 = 같은 폴더 `261204-m0-survey.txt`). test3 `nexus_build`에서 오류 0 확인
- 보는 것: 행 수 · 회원당 보드 수 · 타일 종류·크기·JSON 키 · 터미널 타일과 process 대응 · 남의 노드를 가리키는 폴더 타일 · `nodes.ord` 소수·중복(bigint 변환) · 공유 묶음(사람·단계 목록이 같은 공유 노드 수, 한 노드에 단계 섞임, 공유 안의 공유) · process 공유 · 설정 키
- test3에서 같은 스크립트 결과(참고): 남의 노드를 가리키는 폴더 타일 5 · 한 노드에 단계 섞임 1(폴더 200) · 사람·단계 목록이 같은 공유 노드 묶음 1(노드 2개) · 공유 안의 공유 0 · `ord` 소수 0·중복 0 · 노드 깊이 최대 3

### 집 서버 결과 (12-04 사용자가 돌려 `build/home-update/261204-m0-survey.txt`로 가져옴, goose 24)
| 본 것 | 값 |
|---|---|
| 회원 · 세션 · 설정 | 2(관리자 1, 미인증 0) · 5 · `tileBarAt` 2행 |
| 장비 · worker 인스턴스 | 5(주인 1명, 키 전부 있음) · linux 4 + windows 1 |
| 노드 | 17(FOLDER 5 전부 루트·장비 지정, SCRIPT 12, 깊이 최대 2, `ord` 소수 0·중복 0) |
| 보드 · 타일 | 3(회원당 1·2) · 11 = folder 5 · terminal 4 · device 2. 크기 = 0.5x0.5 8개 · 터미널 0.5x1 3개. 최소화·`bound`·`shortcutsOff` 0. 부모 없는 타일 = 루트 3개뿐 |
| 터미널 타일 <-> process | 4개 모두 `processes` 행 있음. `processes` 11 = `PROCESS`(실행 중) 4 · `FAILED` 7 (조사 SQL의 alive 칸은 `RUNNING`/`PENDING`으로 물어 0으로 나옴 — 상태 이름이 `PROCESS`) |
| 공유 | 폴더 공유 1(받는 사람 1, 단계 10, 자식 7) · 남의 노드를 가리키는 폴더 타일 1 · process 공유 0 · 단계 섞임 0 · 공유 안의 공유 0 |
| 업데이트 | updater 1(windows) · bundles 3 · files 217 · devices 2 · deployments 13 · step_runs 73 · locks 2 |
| 영상 이어보기 · 이메일 토큰 | 0 · 0 |
- **뜻**: 옮길 보드·공유가 아주 작음(보드 3·타일 11·공유 1) -> M-1(옮김 규칙 조율)에서 "타일·공유를 변환할지, 공통 표만 복사하고 탁자는 비운 채 시작할지(공유 1건은 손으로 구역)"부터 물음. 꼭 옮겨야 하는 것 = 회원·세션·장비 키(worker가 다시 붙음)·노드·실행 중 process 4·업데이트 자료
- device 타일 키 = `back id instance nodeId parent path size type` · terminal = `id nodeId parent size type uid` · folder = `back fwd id nodeId parent shownAt size type uid`


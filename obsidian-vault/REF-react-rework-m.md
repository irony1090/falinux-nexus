# REF — React 탁자 프론트: M(옮기고 갈아타기·옛 것 지우기)

> → `REF-react-rework-m-home.md`(M-3b 집 서버 묶음·리허설) · `REF-react-rework-m-survey.md`(M-0(조사) 결과: test3·집 서버) · `REF-react-rework-theme.md`(갈아타기 전에 넣은 테마) · `REF-react-rework-plan.md`(전체 계획) · `REF-react-rework.md` "옛 것 지우기"(지울 것·조건) · `REF-react-rework-wants.md`(구역-20·구역-Q18) / → `history/react-rework-m.md` · `CURRENT.md`

## 단계 (12-04 초안, 사용자 "추천대로" = F7 커밋 먼저 + M-0부터)
| 단계 | 내용 | 난이도 | 모델 | 상태 |
|---|---|---|---|---|
| M-0(조사) | 옛 DB에 든 것 · desk 표와 대응 · desk에 없는 기능. 읽기만 | 중 | Fable 직접 | **끝(12-04)**: test3 + 집 서버 |
| M-1(옮김 규칙 조율) | 옛 보드·타일 -> 탁자·카드, 옛 공유 -> 구역(구역-Q18), 회원·세션·장비 키·설정 | 최상 | Fable 직접 | **끝(12-04)**: M-Q3 = 안 A(복사만) · M-Q4 = 안 1(주소 물려받음) · M-Q5 = test3 -> 곧바로 집 서버 |
| M-2(옮김 도구) | 옛 DB -> desk DB 복사 프로그램 `cmd/deskmove` | 최상 | Fable 직접 | **끝(12-04)**, 임시 DB에서 확인 |
| M-3(빌드·배포 준비) | desk + React 빌드 스크립트 · 집 서버 묶음 · worker를 desk에 붙이는 절차 | 상 | Opus 직접 | - |
| M-4(갈아타기) | test3 먼저 -> 집 서버. 되돌릴 길(옛 DB·옛 빌드 보관) | 최상 | Fable 직접, 걸음마다 사용자 확인 | - |
| M-5(옛 것 지우기) | `cmd/supervisor`·`internal/supervisor`·`apps/frontend`·옛 시험 삭제 | 중 | Sonnet xhigh 칸 | - |
| 시험 | 옮긴 DB로 desk 시험 스크립트·headless | 중 | Sonnet high 칸 | - |
- 빠른 진행안 = M-3만 M-1·M-2와 동시에(다른 파일). 나머지는 앞 단계 의존

## M-1(옮김 규칙) — 조율 중 (12-04)
- **M-Q3(타일·공유 옮기기) = 안 A(복사만)** (12-04 사용자 "안A면 충분할것같고, test3에 노드들만 살아있으면 되. 보드나 공유 전부다 죽어도돼"): 옛 보드·타일·폴더 공유·process 공유는 **안 옮김**(집 서버·test3 둘 다). 구역-Q18(지금 있는 공유 옮기기)·구역-20(지금 있는 공유는 탁자에 놓음)도 이것으로 끝 = 공유는 갈아탄 뒤 손으로 구역을 그려 다시
- 규칙 초안(Claude 제안, M-Q4·M-Q5 답 대기)
  | 옛 표 | 옮김 | 메모 |
  |---|---|---|
  | `users` | 전부, id 그대로 | `is_guest` = 기본값(false) |
  | `user_sessions` | 전부 | ~~env `SESSION_KEY`를 그대로 쓰면 로그인이 유지됨~~ **틀림(12-04 리허설 찾음-B)**: desk 쿠키 이름 = `supervisor_sid`, 옛 서버 = `sid`(`cmd/supervisor/router/supervisorRouter.go:77`) -> 행은 옮겨져도 브라우저는 다시 로그인해야 함 |
  | `devices` · `worker_instances` | 전부 | env `KEY_SECRET`을 그대로 써야 worker 키가 맞음 -> worker는 주소만 같으면 그대로 다시 붙음 |
  | `nodes` | 전부, id 그대로 | `ord` numeric -> bigint(소수·중복 0 확인됨, 소수가 있으면 도구가 멈춤) · `position_x/y` 버림 |
  | `processes` | 전부(끝난 것 포함) | 실행 중인데 카드 없는 process = desk 카드-바(고아 안전망)가 주인의 기본 탁자에 카드로 놓음. 끝난 것은 desk 자동 삭제 규칙이 치움 |
  | `user_settings` · `video_positions` | 전부 | |
  | `updaters` · `update_*` 8개 | 전부 | 보관소 폴더(env `UPDATE_STORE_DIR`)도 같은 곳을 가리키게 |
  | `email_tokens` · `email_attempts` | 전부 | 30분짜리라 사실상 빈 표 |
  | `tile_trees` · `node_shares` · `process_shares` | **안 옮김** | 탁자 = 첫 접속 때 기본 탁자가 만들어짐(`loadBoards`) |
  - 복사 뒤 id 순번(sequence)을 최댓값 뒤로 맞춤 · 옛 DB는 읽기만(되돌릴 길)
  - desk env 키 이름은 옛 supervisor와 같음(`SESSION_KEY`·`KEY_SECRET`·`WEB_DIR`·`UPDATE_STORE_DIR`·`VIEW_CACHE_DIR`·메일 3개) -> 옛 env 파일에서 DB 이름만 바꿔 씀
- **M-Q4(갈아타는 방식) = 안 1(주소·포트를 그대로 물려받음)** (12-04 사용자): 옛 supervisor를 끄고 같은 주소에 desk를 켬. 옛 DB는 손대지 않고 보관(되돌리기 = desk 끄고 옛 supervisor 켜기, 그 사이 desk에서 만든 것만 잃음)
- **M-Q5(갈아타는 순서·때) = test3 -> 곧바로 집 서버** (12-04 금 사용자 "주말이라 1하고나서 3으로 바로 가야할것같아"): "며칠 써 보기" 없음. **정정(12-04 사용자 "회사에선 현재 집서버용 nexus로 접근할 수 있어")**: 회사에서 ssh·원격은 안 되지만 집 서버 Nexus 화면(터미널 `IRONY-SERVER-WORKER`·업데이트 app)으로는 접근됨 -> 집 서버 묶음도 회사에서 업데이트 app으로 올려 적용 가능. 단 갈아타는 대상이 그 접근 경로 자체라 **desk가 안 뜨면 회사에서 접근이 끊김 -> 묶음이 스스로 옛 것으로 되돌아가야 함**. 집 서버 적용 시점(오늘 회사 / 주말 집) = 사용자에게 물음(M-Q7)
- 집 서버 배포 방식(조사 12-04): 업데이트 app 묶음(`steps.json` + `nexus-steps/*.ps1`, 최근 = `build/home-update/261124-pin/`: stop -> dbdump -> backup -> copy -> start -> prune, rollback 있음) → `REF-home-deploy-updater.md`. test3 = systemd 사용자 서비스 + `build/CURR/` 링크(`REF-test3-service.md`). **이 PC worker는 집 서버에 붙어 있었음** -> test3를 끊어도 사용자 터미널·Claude 세션은 안 끊김. **12-04 15:17 사용자가 주소 옮기기(주소-2, `REF-supervisor-move.md`)로 test3 desk에 옮김** -> 집 서버를 갈아탈 때도 안 끊김. 대신 집 서버 옛 DB에는 이 PC 터미널 3개가 실행 중으로 남아 옮긴 뒤 장비 꺼진 카드로 놓일 수 있음(카드-바(고아 안전망))
- **worker 호환(12-04 코드 확인)**: 브랜치의 프로토콜 변경 = `Root`·`Code` 필드 추가뿐(전부 `omitempty`) -> 옛 worker <-> desk 접속·동작 가능(방문자의 "뿌리 밖 거절"만 안 걸림 = 손님을 받기 전에 새 worker), 새 worker <-> 옛 supervisor도 가능. **갈아타는 날 worker를 같이 바꿀 필요 없음**

## M-2(옮김 도구)·M-3a(빌드 스크립트) — 12-04 (Fable 직접)
- 사용자 "시간이 된다면 오늘 회사에서 다 끝내고 안된다면 집에서 직접 배포할 수도 있어" -> 계획대로 진행. 집 서버 적용 = 오늘 되면 회사에서(집 서버 Nexus 업데이트 app), 안 되면 집에서
- **도구 `apps/core/cmd/deskmove`**(`main.go` 하나): `deskmove -env <옛 supervisor env> -to <새 DB 이름> [-from <옛 DB>] [-check] [-drop]`
  | 걸음 | 내용 |
  |---|---|
  | 미리 보기(`-check`면 여기서 끝) | 옛 DB goose 버전 출력 · 옛 표가 복사 목록·버림 목록에 전부 있는지(모르는 표면 멈춤) · `nodes.ord` 소수 0 · 새 DB를 만들 권한(`rolcreatedb`/`rolsuper`) 또는 이미 있음 |
  | 새 DB | 없으면 `CREATE DATABASE … TEMPLATE template0 ENCODING 'UTF8'` · 있고 회원·탁자가 있으면 멈춤(`-drop` = 지우고 다시) · desk goose 마이그레이션 적용(`internal/supervisor/db/migrations` embed) |
  | 복사 | 옛 DB = 읽기 전용 스냅샷 트랜잭션 하나 / 새 DB = 트랜잭션 하나. 표마다 `COPY (SELECT …) TO STDOUT` -> `COPY … FROM STDIN`(글자 형식 그대로 이음). 표 순서 = 새 DB FK로 계산. 칸 = 양쪽 공통(새 DB에만 있는 칸은 기본값, 옛 DB에만 있는 칸은 `dropCols`에 있어야 함, 자료형이 다르면 `casts`에 있어야 함 — 아니면 멈춤) |
  | 맞춰 보기 | 표마다 옛 행 수 = 복사 행 수(다르면 ROLLBACK) · id 순번 `setval` · COMMIT -> `MOVE OK` |
  - 옛 DB에는 쓰지 않음. 실패하면 새 DB엔 빈 표만 남아 다시 돌릴 수 있음. 출력은 영어(Windows 콘솔)
- **확인(Claude 직접)**: test3 `nexus_build` -> 임시 `nexus_move_tmp`: 18개 표 행 수 일치 · 다시 돌리면 거절 · `-drop` 다시 복사 · `users`·`devices`·`user_sessions`·`nodes` 내용 md5 일치 · 빌드한 desk를 5052에 옮긴 DB로 띄움(화면 200 · `/api/boards` 401 · 로그 오류 0). 임시 DB·프로세스 정리함. 안 본 것 = 옮긴 계정으로 실제 로그인(비밀번호 모름 -> 갈아탄 뒤 사용자 확인)
- **빌드 스크립트**: `scripts/build/desk.sh`·`deskmove.sh`·`frontend-react.sh` + `scripts/build.sh` 대상에 `desk|deskmove|frontend-react`(`frontend`와 `frontend-react`는 같은 `web/` 자리 -> 한 폴더에 하나). desk 묶음 = `scripts/build.sh <폴더> desk worker deskmove frontend-react`
- embed env: `cmd/supervisor/env` = `cmd/supervisor/env` 복사 + 태그 `# DESK-261204` + `DB_NAME=nexus_build_desk`(그전 내용은 `dev.env`와 같았음) · `cmd/worker/env` 태그 `# WORKER-DESK-261204`. env 키 이름은 옛 supervisor와 desk가 같음(코드 `Getenv` 비교)
- **빌드본 `build/261204-desk/`**(Linux: desk·worker·deskmove·`web/`, 테마 포함·커밋 전 소스) — 12-04 만듦
- **test3 갈아타기 절차(준비됨, 사용자 확인 뒤 실행)**: ① `build/desk.env` = `build/supervisor.env` 복사 + `DB_NAME=nexus_build_desk`(chmod 600) ② `nexus-supervisor` stop ③ `deskmove -env build/supervisor.env -to nexus_build_desk` ④ 새 서비스 `nexus-desk.service`(옛 unit 복사, `ExecStart=build/CURR/desk -env ../desk.env`) + `build/CURR/desk` 링크 -> enable·start, `nexus-supervisor` disable ⑤ 확인(8013 화면·로그인). worker 서비스는 안 건드림(옛 worker도 desk에 붙음, 이 PC worker는 집 서버에 붙어 있음). **되돌리기 = `systemctl --user stop nexus-desk` -> `start nexus-supervisor`**(옛 DB `nexus_build` 그대로)

## M-4a(test3 갈아타기) — 12-04 11:33 끝 (사용자 "m-q8.추천대로")
- 한 일: `build/desk.env`(supervisor.env 복사 + `DB_NAME=nexus_build_desk`, 600) · `~/.config/systemd/user/nexus-desk.service`(옛 unit 복사, `ExecStart=build/CURR/desk -env ../desk.env`) · `build/CURR/desk -> ../261204-desk/desk` · 11:33:15 `nexus-supervisor` stop -> `deskmove`(18개 표 행 수 일치, `MOVE OK`) -> `nexus-supervisor` disable · `nexus-desk` enable·start -> 11:33:30 8013 LISTEN(끊김 15초)
- 확인: 로컬 화면 200 · `/api/boards` 401 · https://test3.falinux.com 200(React 화면 `index-CjrTUL1u.js`) · 서비스 로그 오류 0 · 새 DB goose 7. worker 재접속은 볼 것이 없음(갈아타기 전에도 test3에 붙은 worker 0, 마지막 접속 12-03 22:45)
- 옮긴 계정 로그인·노드 목록 = **사용자 확인 "로그인과 노드는 그대로야"(12-04 낮)** -> test3 갈아타기 끝
- **지금 test3 = `nexus-desk` 서비스(8013, DB `nexus_build_desk`, 빌드 `build/261204-desk`)**. 옛 것 = `nexus-supervisor` 서비스(disabled·꺼짐, DB `nexus_build` 그대로, 빌드 `build/261124-pin`). worker 서비스 `nexus-worker`는 그대로(옛 worker, 집 서버에 붙어 있음)
- **되돌리기**: `systemctl --user disable --now nexus-desk && systemctl --user enable --now nexus-supervisor`
- 화면만 바꿀 때(테마·로고 고침 뒤): `build/261204-desk/web`을 다시 빌드해 바꿈(desk는 `web/`을 요청 때 디스크에서 읽음 — 재시작 불필요한지는 바꿀 때 확인)
- 주의: desk 시작 로그의 `Loaded {…}` 줄에 DB 비밀번호가 평문으로 찍힘(옛 supervisor와 같은 동작) -> `journalctl -u nexus-desk` 출력을 그대로 붙이지 말 것

## M-5(옛 것 지우기) 결과 (12-04 밤, 브랜치 `chore/m5-remove-old`)
- 사용자 답: M5-Q1(옛 API 시험) = desk로 옮김 · M5-Q2(`cmd/supervisor` 이름 바꾸기) = 안 바꿈(BACKLOG) · M5-Q3(git 밖 파일) = 폴더째 지움 · 진행 = 빠른 진행안
- **지움**: `cmd/supervisor` · `internal/supervisor` · `apps/frontend`(Vue, git 밖 `.env`·`node_modules` 포함) · `internal/broadcaster`·`internal/worker/manager`(이미 아무도 안 씀) · `internal/supervisor/boundary_test.go`(경계 규칙 검사 — 지킬 대상이 사라짐) · `scripts/build/{supervisor,frontend}.sh` · 옛 시험 `scripts/check/*`(화면 시험·`dropped/`·`run.sh`·API 시험 4개)
- **고침**: `sqlc.yaml`(superdb 뺌) · `build.sh`(대상 = desk·worker·frontend-react·updater·deskmove, 생략 = desk worker frontend-react, 태그 비교 경고 뺌) · `.gitignore` · README 2개 · `cmd/supervisor/main.go` 안내 문구 · React 주석의 옛 경로 5곳
- **옮김(herdr `port-tests`, Sonnet xhigh)**: `scripts/check/supervisor/{email-api,updates-api,updater-run,updater-deploy}.py` + 실행기 `api-run.sh`(임시 DB `nexus_deskapi_tmp`·5051, 인자로 시험 하나만, 끝까지 돌고 실패 이름 모음). 확인 항목 수 옛 것과 같음 · **230 · 44 · 34 · 49 전부 PASS** · desk 코드 고칠 일 없었음 · `pkill -f`를 PID 종료로 바꿈
- **시험(herdr `m5-check`, Sonnet high)**: go build·vet · go test 64(+하위 16) · sqlc compile · tsc·vitest 240 · `build.sh` Linux(desk·worker·web)·Windows(.exe 4개) · `go mod tidy -diff` 바뀔 것 없음 → 전부 통과
- 손대지 않음(BACKLOG "갈아탄 뒤 정리"): 옛 빌드 폴더 · 옛 DB(`nexus_build`·집 `nexus`·개발 `nexus`) · test3 `nexus-supervisor` 서비스


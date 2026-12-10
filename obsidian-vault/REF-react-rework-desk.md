# REF — React 탁자 프론트: desk 서버 구현 지도 (`cmd/supervisor`)

> → `REF-react-rework.md`(RR7(새 supervisor = 복사)·경계 규칙) · `REF-react-rework-plan.md`(단계) · `REF-react-rework-s1.md`(S1(탁자 저장) 약속) / → `history/react-rework.md` · `CURRENT.md`
> 2026-12-01 S0(desk 뼈대) 끝. herdr 칸 `desk-s0`(Sonnet xhigh)가 만들고 Claude가 빌드·시험·경계·옛 코드 변경 없음을 다시 확인

## 구조
| 위치 | 내용 |
|---|---|
| `apps/core/cmd/supervisor/` | `main.go` · `constants/` · `process/` · `router/`(옛 70개에서 13개 뺌 + `helpers.go`) · `dev.env` · `env`(첫 줄 태그 `# DESK-DEV`) · `log/`·`view-cache/`·`update-store/`(gitignore) |
| `apps/core/internal/supervisor/` | `bind`·`store`·`mail`·`updstore`(복사) · `db/migrations/00001_init.sql`(옛 24개를 하나로) · `db/query/`(`shares.sql`·`tileTrees.sql` 대신 `perm.sql`) · `db/gen`(패키지 `supervisordb`) · `boundary_test.go` · `board/`(순수 규칙, S1) |
| 옛 쪽에서 바뀐 것 | `sqlc.yaml`(세 번째 대상)·`.gitignore`뿐 |

- 뺀 router 파일: `share` `shareAccess` `tile` `tileDoc`(+시험) `tileKind` `tileNotice` `tileOrderMigrate` `tilePlace` `workspace` `videoTile` `viewerList` `active`
- 판정 함수 `node_permission`·`process_permission`: S0 = "내 것만" -> S3(카드로 판정)에서 본문을 다시 씀(`00004_zone_share.sql`)
- 경계 시험 `internal/supervisor/boundary_test.go` = `go list -deps nexus/cmd/supervisor`에 옛 supervisor 패키지가 있으면 실패

## S0에서 꺼 둔 것 (`grep -rn "TODO(S\|TODO(F" cmd/supervisor internal/supervisor`)
| 꺼 둔 것 | 위치 | 되살릴 단계 |
|---|---|---|
| 실행 -> 터미널 카드, 강제 종료 판정, 끝난 process 정리, 보기 사본 정리, 실행 목록의 카드 위치, 크기 주인·보는 중의 "그 탁자를 보는 탭" | `procCard.go` 등 | **S2(프로세스 카드)에서 되살림(12-01)** → `REF-react-rework-s2.md` "구현" |
| 공유 판정(`node_permission`·`process_permission`)·방문자·`/users/presence` | `zone.go` 등 | **S3(카드로 판정)에서 다시 씀(12-01)** → `REF-react-rework-s3-build.md` "구현". 공유받은 루트·`shareCount`·이동과 삭제 뒤 공유 재계산·`requireNoLowerShare`는 새 모델에 없음 |
| `onTabActive`(받기만) | `subscribe.go` | F2(탁자·카드 틀) |

- 응답에서 `position`·`shareCount` 없어짐(프론트 약속 변경)
- 남은 TODO(12-01 S3 뒤): `TODO(S4 구역·방문자)` 1(초대 링크 손님은 "볼 수 있는 사람"에 안 넣음) · `TODO(F2 탁자·카드 틀)` 1
- 남은 흔적: 안 쓰는 쿼리 `GetVideoPosition`·`DeleteVideoPosition`·`ListNodeAncestors`(`tabs.go`의 `viewing`은 S1 카드 신호 구독·S2 크기 주인 후보가 씀)

## 개발 실행
| 대상 | 값 |
|---|---|
| desk | `apps/core/cmd/supervisor`에서 `go run . -env dev.env` -> `127.0.0.1:8022`, DB `nexus_desk`, 로그 `cmd/supervisor/log/supervisor.log` |
| desk worker | `apps/core/cmd/worker`에서 `go run . -env local.env`(gitignore, API 키 있음) -> 장비 `desk-dev`, sqlite `worker-local.db`, 로그 `cmd/supervisor/log/worker.log` |
| 계정 | `deskadmin` / `Desk!2026`(관리자, 첫 회원) |
| 쿠키 | 이름 = 코드 상수 `supervisor_sid`(`supervisorRouter.go`). 옛 것은 `sid` — `SESSION_KEY`는 쿠키 이름이 아니라 **서명 키**(지시문이 틀렸던 곳) |
| 끄기 | `go run`은 부모(`go`)와 자식(바이너리)이 따로 뜸 -> 둘 다 PID로 `kill`. `pkill` 금지 |

## 함정 (S0에서 알게 된 것)
- `VIEW_CACHE_DIR`·`UPDATE_STORE_DIR` 상대 경로 = `cmd/supervisor` 기준(`view-cache`·`update-store`로 적음)
- 첫 가입도 이메일 **입력**은 필요(면제는 인증뿐)
- `exec`에는 소켓으로 받은 `X-Tab-Id` 필요, 스크립트 첫 줄 `#!` 없으면 `exec format error`
- 노드 `PATCH` 본문 = `{"name":{"valid":true,"value":"..."}}`(`patch.Field`)
- sqlc: `id BIGSERIAL`만 쓰고 PK를 뒤에 `ALTER`로 걸면 NOT NULL을 못 읽어 `pgtype.Int8`로 생성 -> `BIGSERIAL NOT NULL`(또는 `PRIMARY KEY`를 열에)
- SQL 함수는 만들 때 본문을 검사 -> 표 뒤에 만듦. `update_lockable`은 `update_uses_sig` 다음
- `pg_dump`가 `CHECK`·`WHERE`의 `IN (...)`을 `= ANY(ARRAY[...])`로 바꿔 냄 -> 원본 모양으로 되돌려 씀
- desk 로그는 worker 접속 성공을 안 남김(거부만) -> 확인은 `/api/devices`의 `online`

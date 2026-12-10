# REF — React 탁자 프론트: S4(구역·방문자) 구현·시험

> → `REF-react-rework-s4.md`(약속) · `REF-react-rework-s3.md`(카드로 판정) / → `history/react-rework-cards.md` · `CURRENT.md`

## S4-1(링크 거절) — 12-02 밤, herdr 칸 `s4-links`(Sonnet xhigh, 21분), 지시문 = scratchpad `s4/brief-s4-1.md`
- 약속: worker로 가는 경로 요청에 `Root`(공유 뿌리, 빈 값 = 제한 없음 = 주인·옛 supervisor)를 더하고, worker가 링크를 다 푼 실제 경로로 "뿌리 아래"를 다시 확인. 밖이면 `outside` -> desk가 404

| 요청 | worker가 하는 일 | desk 파일 |
|---|---|---|
| 목록 · 자동완성 · 이름 겹침 확인 | 밖이면 `outside`. 밖 링크 항목은 남기되 원본 값(`targetPath`·`linkTarget`·`targetDir`·`exec`)을 비움 = 방문자 화면엔 끊긴 링크 | `workerDir.go` |
| 파일 열기·묶어 받기 | 밖이면 `outside`, zip을 훑는 중 밖 링크는 건너뜀 | `workerRead.go` · `workerFile.go` · `download.go` |
| 올리기·전송 받는 쪽 | 받을 폴더와 `.part` 확인(desk가 먼저 물음 — 전송 거절은 응답 뒤에 와서) | `upload.go` · `copy.go` · `transfer.go` · `transferList.go` |
| 전송 보내는 쪽 | 파일 열기와 같은 확인 | `copy.go` |
| 실행 | cwd·실행 파일·편집 대상 확인 | `workerExec.go` · `process.go`(`ExecFile`·`launch`에 root 인자, 칸 물음 1) |
| 방문자 카드 열기 | 새 뿌리가 부모 뿌리의 실제 경로 아래인지 worker에게 확인(칸 물음 2 = 사용자 "(2) 지금 고침") | `card.go` |

- 그 밖: `internal/protocol/messages.go` · worker 새 `cmd/worker/router/root.go`(`underRoot` 한 곳)·`root_test.go`(8개) · 새 시험 `scripts/check/supervisor/links.py`
- 안 고친 요청: 주소 옮기기(주인만) · 조각 읽기·쓰기·닫기·종료·크기·입력(경로 없음) · 스크립트 노드 실행(방문자가 경로를 안 넣음)
- 칸이 정한 것: 단계가 같으면 **바깥쪽 뿌리**로 확인(방문자가 연 안쪽 카드가 범위를 못 넓힘. 대신 주인이 공유 폴더 안의 밖 링크를 따로 카드로 열어도 방문자에겐 404) · 확인 못 하면 전부 `outside`(끊긴 링크·`..`·권한 없음 -> 403 대신 404가 될 수 있음) · Windows junction은 직접 풀기(`EvalSymlinks`가 안 따라감)·`:`와 끝의 점·빈칸 이름 거절 · 거절된 실행은 process 행 FAILED

| 시험 | 통과 · 실패 · 건너뜀 |
|---|---|
| Go build·vet·test(Windows 크로스 vet 포함) | 통과 |
| `links.py`(새, 9초) | 324 · 0 · 0. 판정을 끈 변이 빌드를 단위 시험·`links.py`가 잡음 |
| `zones.py` · `procs.py` · `cards.py` | 1,420 · 0 · 2 / 178 · 0 · 4 / 540 · 0 · 3 |

**남은 것**
| 이름 | 내용 |
|---|---|
| 시험-S4-1(worker 꺼진 동안 카드 열기) | worker가 꺼져 있으면 `card.go`의 확인을 못 해 조작 이상 방문자가 밖 링크를 새 카드로 열 수 있음(201). 주인이 원래 카드를 닫으면 원본이 보임. 막는 법 = 접속 안 한 인스턴스는 방문자 열기를 409(`zones.py`가 201을 기대해 시험도 고침) — **12-02 밤 사용자 "지금 막음" -> 막음**(칸 `s4-links`, 지시문 scratchpad `s4/brief-s4-1b.md`): `card.go` 접속 안 함 = 409, 잠근 뒤 확인을 거쳤고 부모 뿌리가 그대로일 때만 엶(아니면 403) · `links.py` 340 통과 · `zones.py`의 201 기대 항목은 접속한 시험 worker로 옮김(권한·크기 확인 유지)·낡은 "링크 거절 건너뜀" -> 실제 확인 5개, `ONLY=open,device` 557 통과(1차 57 실패 = 칸의 시험 수정 잘못, 고침) · 남은 묶음·`cards.py`·`procs.py`는 S4-5에서 |
| 보호의 한계 | 조작 이상 방문자는 "여기서 셸"로 어차피 뿌리 밖에 감. 이번 고침이 막는 것 = 보기 단계(손님 포함)와 셸을 안 쓰는 경로 |
| 배포 | **옛 worker는 `Root`를 무시 = 보호 없음.** 손님을 받기 전에 worker를 새로 배포해야 함. 개발 desk·worker도 다시 안 띄움 |
| Windows 미확인 | 빌드만 함. junction 풀기·드라이브 글자·대소문자·짧은 이름·권한 없는 상위 폴더 |

## S4-3(서버 구현) — 12-02 밤, Claude(Opus) 직접
| 곳 | 한 것 |
|---|---|
| migration `00006_invites.sql` | `users.is_guest` · `zone_invites` · `zone_members.invite_id`(FK CASCADE) + CHECK(손님 = 단계 10) |
| 쿼리 `invites.sql`(새) | 링크 만들기·목록·찾기·잠금(`FOR SHARE`)·끊기 · 회원 넣기(높은 쪽 단계) · 손님 계정·행 · 구역 없는 손님 정리(`FOR UPDATE`) · 누가 와 있나 |
| 쿼리 고침 | `CountUsers`·관리자 목록·닉네임 찾기 = 손님 뺌 · `DeleteZoneMembers` = 회원 행만 · `ListZoneMembers` += `invite_id`·`is_guest` · `ListAllUserSessions` += `is_guest` |
| `invite.go`(새) | API 표(약속) 전부 · `dropGuests`·`cleanupGuests`(구역 없는 손님 계정·세션 삭제 -> 커밋 뒤 `endLogins`) · `guestLeave` · 주기 정리(`min(가장 이른 기간 끝, 1분)`, 새 링크면 깨움) · desk 시작 때 정리(`sweepInvitesAtStart`, 세션 읽기 전) · `BOARD:PRESENCE`(`notePresence`) |
| `user.go` | `requireSession` = 회원만(손님 403) · `requireVisitor`·`currentLogin` · `userResponse.guest` · 로그아웃이 손님이면 `guestLeave` |
| `loginSessions.go` | 세션 기억에 `guest` |
| 손님에게 연 처리기(`requireVisitor`) | 내 세션 · `/subscribe` · 탁자 읽기 · **나를 넣은 탁자(`/boards/shared`, 약속에 없던 것 — 손님 화면이 갈 탁자를 알게)** · **카드 읽기(`GET /cards/:id`, 약속에서 빠뜨림 — 카드 신호 뒤 다시 읽기, S4-4 칸이 짚음)** · 누가 와 있나 · 폴더 목록·노드·실행 목록 · 장비 목록·자동완성·파일 보기·probe · 장비 실행 목록 · 터미널 스냅샷 · process 접속 표시 · 영상 위치 읽기 |
| `zone.go` | 사람 응답 += `guest`·`inviteId` · 사람 목록 바꾸기가 손님 행 안 건드림·손님 id 400·손님 합쳐 100명 · 구역 지우기 = 손님 정리 |
| `procCard.go` | "모두 치웠나"·"N명이 아직 봄"에서 손님 안 셈 |
| `tabs.go`·`sizeOwner.go`·`subscribe.go` | 탭이 탁자를 보기 시작·그만둠·끊김 -> `notePresence` |

- 경로 이름: `/invites/:key` 하나(DELETE = 링크 id, GET·accept = 토큰) — echo는 같은 자리의 경로 이름이 다르면 섞임
- 시험: go build·vet·test 통과. headless = S4-4(`invites.py`, 칸 `s4-test`)

## S4-4(새 시험) — 12-02 밤, 칸 `s4-test`(Sonnet xhigh), 지시문 scratchpad `s4/brief-s4-4.md`·`-stage2.md`
- `scripts/check/supervisor/invites.py`(1,285줄), 묶음 `make`·`info`·`member`·`guest`·`wall`·`end`·`members`·`presence`·`race`. 전체 136초(`end`가 정리 고루틴을 기다려 70초)
- 결과: 407 · 394 · 실패 13(전부 `presence`, 다시 돌려도 재현). 변이 빌드 둘(영상 위치 저장을 손님에게 허용 · 이미 손님이면 회원 전용 링크 통과)을 `wall`·`guest`가 잡음
- 서버 응답 모양 메모(F5): 오류 본문 = `{"message": ..., "type": "CLIENT"}`

| 찾은 것 | 내용 | 상태 |
|---|---|---|
| 시험-S4-2(누가 와 있나 자격) | 구역에 없는 회원도 탁자 hash로 `TAB:VIEW`를 보내면 주인의 목록에 닉네임과 함께 나오고 `BOARD:PRESENCE`를 받음. 구역에서 빠진 회원도 탭이 열려 있으면 남음. 사람 빼기 때 신호 없음. 원인 = `setView`가 자격을 안 보고, `boardPresence`가 주인에게 거르지 않고, `notePresence`가 보는 탭 전부에 보냄 | **고침(12-02 밤 사용자 "추천대로", Opus 직접)**: `boardAudience`(주인 + 그 탁자 구역의 사람)로 목록·신호를 거름 · `signalPresence` = 사람이 들거나 빠질 때(`afterZoneChange`의 `users`)·손님 나감·기간 지남 |
| 시험-S4-3(손님의 같은 구역 둘째 링크) | 손님이 같은 구역의 다른 링크를 열어도 행은 처음 링크에 묶인 채(`ON CONFLICT DO NOTHING`) -> 처음 링크가 끝나면 둘째 링크가 살아 있어도 빠짐 | **고침(사용자 "추천대로")**: `AddGuestMember`가 더 늦게 끝나는 링크로 옮겨 묶음(`ON CONFLICT DO UPDATE ... WHERE` 기간 비교) |
| 못 본 것 | 손님의 장비 목록·파일·probe, 터미널 스냅샷·접속 표시, "모두 치웠나"·강제 종료에서 손님 빼기(장비·process 필요) | — |
- 고친 뒤 다시 돌림(12-02 밤, 칸 `s4-test` compact 뒤): `ONLY=presence,guest,members,end` 192 · 0 실패. 시험-S4-3 확인(이른·늦은 링크 양쪽, 이른 링크가 기간 지남)·빠진 회원 때 주인 신호 확인을 더함. 안 본 것 = 옮겨 묶기와 처음 링크 끊기의 동시 실행 · 변이 빌드

## S4-5(다시 돌리기) — 12-02 밤, 칸 `s4-rerun`(Sonnet high), 지시문 scratchpad `s4/brief-s4-5.md`, 로그 `s4/rerun5/`
| 시험 | 통과 · 실패 · 건너뜀 | 지난 것과 차이 |
|---|---|---|
| Go build·vet·test | 통과 | — |
| `cards.py` · `procs.py` | 540 · 0 · 3 / 178 · 0 · 4 | 같음 |
| `zones.py` | 1,425 · 0 · 1 | 링크 거절 건너뜀이 실제 확인으로(남은 건너뜀 = 사람 100명 경계) |
| `links.py` · `invites.py` | 340 · 0 · 0 / 441 · 0 · 0 | 새 시험 |
| `f2-desk` · `f3-term` · `f4-cards` | 217 · 0 · 0 / 184 · 0 · 1 / 421 · 0 · 1 | 같음 |
| typecheck · vitest | 통과 · 183 | 같음 |

**S4 끝에 남은 것**
- **worker 배포 전에는 링크 거절이 안 걸림**(옛 worker는 `Root`를 무시). 손님을 실제로 받기 전에 새 worker 배포 필요 — 배포는 사용자에게 물음
- 개발 desk(8022)는 다시 안 띄움 = 옛 코드(migration `00006`도 개발 DB에 아직 안 들어감, 다시 띄울 때 들어감)
- 안 본 것: 손님의 장비 목록·파일·probe·터미널 스냅샷·"모두 치웠나" 손님 빼기(장비·process 필요) · 옮겨 묶기와 처음 링크 끊기의 동시 실행(둘 다 탁자 행을 먼저 잠가 줄을 섬) · Windows의 링크 판정
- 화면(F5)이 알아 둘 것: 오류 본문 = `{"message", "type"}` · 장비가 꺼져 있으면 방문자 카드 열기 409 · 손님 쿠키 = 회원과 같은 `supervisor_sid`, `GET /users/session`의 `guest`

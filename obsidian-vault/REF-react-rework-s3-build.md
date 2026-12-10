# REF — React 탁자 프론트: S3(카드로 판정) 구현·시험

> → `REF-react-rework-s3.md`(약속: 구역·사람·판정·방문자) · `REF-react-rework-plan.md` · `history/react-rework-build.md` · `CURRENT.md`
> 2026-12-02 `REF-react-rework-s3.md`가 10k자에 닿아 "구현"·"시험"·"구현 순서" 절을 통째로 옮김

## 구현 (12-01, S3-1(구역과 사람) ~ S3-3(방문자 읽기·신호·다시 맞추기) Fable 직접)
| 곳 | 내용 |
|---|---|
| `00004_zone_share.sql` | `zone_members` · `cards.root_node_id`·`root_path` · 함수 `node_under` · `node_permission`·`process_permission` 본문 다시 씀(process는 터미널 카드로만, 노드로는 안 봄) |
| 순수 규칙 `board/zone.go` | `ZoneOf`(50%) · `FitZone`(구역 안으로 밀어 넣기) · `PathUnder`(장비 경로) · 종류 능력 `NodeRoot`·`PathRoot`·`OwnerOnly` |
| `router/zone.go`(새) | 자격 `boardAccess.cardLevel`(카드 단계는 여기 한 곳) · `visibleToVisitor` · 구역 API 넷 · `rezoneCards` · 신호(`noteZone`·`publishCardsTo`·`publishZones`) · `viewBoard`(주인 = `BOARD:<hash>`, 방문자 = `ZONE:<id>`)·`resubscribeBoard` |
| `router/card.go` | `requireCard(min)`·`relevel` · 열기(`requireUnderParent`·`FitZone`) · 자리(방문자는 같은 구역만) · 이동(`requireInRoot`, 주인이면 뿌리도) · 닫기(조작 이상) |
| `router/procCard.go` | `cardAudience`(주인 + 구역 사람) · `resolveExecPlace`(process 주인의 탁자에만, 방문자는 부모·뿌리 아래) · `reconcileProcCards`(= 출력 구독 `syncProcessViewers` + 크기 주인 + 강제 종료 ① + `sweepHiddenCard`) |
| `router/workerDir.go` | 장비 인가 한 곳 `requireDeviceAccess` -> `deviceGrant.require(min, 경로...)`: 목록·보기 10 / 내려받기·실행·셸·전송 보내기 20 / 올리기·전송 받기 30. 주인만 = `requireDeviceDir`(미등록 process·주소 옮기기) |
| 쿼리 | `zones.sql`(새) · `ListProcessViewers`(주인 + 카드 구역의 사람) · `ListChildrenVisible`(자식마다 판정) · `ForceAbandonedKills`(주인 + 구역의 조작 이상) · `ListDeviceCardRoots` · 보기 사본·영상 위치 정리에 구역 사람 포함 |

- **잠금(S1 규칙을 고침)**: 자리·크기(`PATCH /cards/:id`)도 이제 탁자 행을 먼저 잠금 — 카드의 `zone_id`를 구역 자리와 맞게 적으려면 구역을 바꾸는 요청과 한 줄로 서야 함. 구역 API 넷도 탁자 행 먼저
- **신호**: 요청이 건드린 카드가 있던 구역(`lockCard`·`requireCard`가 적어 둠) + 커밋 뒤 그 카드가 놓인 구역에 `CARDS:CHANGE` -> 카드가 지워지거나 구역을 나가도 그 구역 방문자가 받음(읽으면 404 -> 화면에서 지움). 구역이 바뀌면 `ZONES:CHANGE {hash, by}`(주인 탁자 토픽 + 구역 토픽) -> 탁자를 다시 읽음. "나를 넣은 탁자"가 바뀐 사람에게 `BOARDS:CHANGE`
- **순서 의존(`afterZoneChange`)**: 신호(빠질 사람도 아직 구독 중) -> 구독 다시 맞추기 -> 터미널 카드 다시 맞추기
- 방문자가 실행한 장비 파일 process의 주인을 폴더 주인으로 고침(`ExecFile(ownerID, startedBy)`, 옛 것은 실행한 사람이 주인)
- `TODO(S3 ...)` 17곳 = 0. 노드 이동·삭제 뒤 "공유 재계산"은 없어짐(process는 터미널 카드로만 판정, 단계는 아래로 갈수록 같거나 높아 "아래 낮은 공유" 검사도 없음)
- **알고 둘 동작**: 방문자가 연 카드는 자기 뿌리(연 자리)를 가짐 -> 주인이 부모 카드를 다른 폴더·루트 목록으로 옮겨도 그 카드의 공유는 남음(주인 탁자에 보이는 카드라 닫거나 구역 밖으로 빼면 끊김)
- 직접 확인(12-01, 두 계정): 구역 밖 카드·폴더 404 · 보기 단계 이동·자리·노드 만들기 403 · 조작 단계 뿌리 아래 이동·뿌리 위 403·구역 밖으로 400·부모 없이 열기 403·뿌리 밖 열기 403·`at`을 구역 밖으로 줘도 구역 안 · 주인 이동 -> 뿌리 따라감 · 루트 목록 -> 공유 끊김 · 구역 옮김·지움 -> 바로 404. `cards.py`(450 · 447 · 3)·`procs.py`(180 · 176 · 4) 그대로

## 시험 (12-01 밤, S3-4(시험 스크립트))
- `scripts/check/supervisor/zones.py`(herdr 칸 Sonnet 작성, 임시 DB + 5051 + 시험용 worker `zoneschk-dev`, 약 110초): **1,339항목 · 통과 1,337 · 실패 0 · 건너뜀 2**(사람 100명 경계·링크 거절). `ONLY=api,cards,read,perm,root,open,signal,race,device,proc`(worker 없이 = api·cards·read·root·open·signal). 묶음 끝마다 불변식(모든 카드의 `zoneId` = 직접 계산한 값) 검사. `cards.py` 450 · 447 · 3, `procs.py` 180 · 176 · 4 그대로
- 처음 결과 = 실패 2(새는 곳 1건) + 약속에 없던 동작 -> 사용자 답("추천대로") 뒤 Fable 직접 고침

| 번호(이름) | 문제 | 고친 것 |
|---|---|---|
| 시험-1(못 보는 카드의 종류가 샘) | 방문자가 못 보는 구역의 이미지·영상·터미널 카드를 `parentId`로 주면 404가 아닌 400 | `openCard`·`resolveExecPlace`: 방문자 단계 검사를 종류 검사(`CanParent`) 앞으로. 그래서 보기 단계가 보이는 이미지 카드에서 열면 400이 아니라 403 |
| 시험-2(`members` 키 없음) | 사람 없는 구역은 주인 응답에 키가 빠짐 | `omitzero`(nil만 뺌) -> 주인에게 `[]` |
| 시험-3(본문에 `members` 없이 PUT) | 200 + 모두 빠짐 | `validate:"required"` -> 400 |
| 시험-4(새로 든 사람의 신호) | 이미 그 탁자를 보던 사람을 새 구역에 넣으면 `ZONES:CHANGE`를 못 받음 | 새로 든 사람의 계정 토픽으로 따로 보냄 |

- **약속에 없던 동작(그대로 둠)**: 장비 뿌리 밖 경로 거절 = 전부 404(`..`·형제·이름 앞부분만 같은 폴더·대소문자 다름·빈 경로) · 모아 보기 카드가 구역 위면 `zoneId`는 차고 방문자에게만 숨김 · 이미지 카드의 파일을 폴더처럼 목록 = 400 · **시험-5(보기 단계의 복사)**: 보기(10)도 뿌리 안 스크립트를 자기 루트로 복사(`POST /nodes/:id/copy`) = 200 — **그대로 둠(12-02 사용자 "추천대로")**: 보기 단계면 내용을 읽을 수 있어 복사를 막아도 숨겨지는 것이 없음
- **링크(symlink) 관찰 = 지금 샘**(`BACKLOG.md`에 미룸): 공유 폴더 안의 뿌리 밖 링크로 보기 단계가 목록·파일 보기 200, 조작 단계가 내려받기 등록 200. 응답 `path`는 글자만 뿌리 아래
- 시험이 결함을 잡는지(변이 빌드, 저장소 밖 복사본): `cardLevel`이 늘 20 = 761 중 80 실패 · `PathUnder`가 늘 true = 553 중 174 실패 · `placeCard` 탁자 잠금 제거 = 불변식 20판 중 5판 깨짐

## 구현 순서
| 번호(이름) | 내용 | 난이도 | 추천 모델 |
|---|---|---|---|
| S3-1(구역과 사람) | `zone_members`·뿌리 열, 구역 API, 겹침 금지, 카드 구역 계산 | 상 | Fable (직접) |
| S3-2(판정) | DB 판정 함수 셋, 카드 API의 단계 검사, 방문자 제한, 장비 경로와 worker 거절 | 최상(새면 보안 문제) | Fable (직접) |
| S3-3(방문자 읽기·신호·다시 맞추기) | 나를 넣은 탁자 목록, 방문자용 읽기, 구역 토픽, 바뀐 뒤 다시 맞추기, `TODO(S3 ...)` 17곳 | 최상(순서 의존) | Fable (직접) |
| S3-4(시험 스크립트) | 계정 셋(주인·보기·조작 또는 편집)으로 권한 표 전부, 구역 드나들기, 뿌리 밖 접근, 동시 | 중(양 많음) | Sonnet xhigh (herdr 칸) |

# REF — React 탁자 프론트: S2(프로세스 카드) 약속 — 실행·닫기·종료·정리

> → `REF-react-rework-s1.md`(S1(탁자 저장) 약속: 표·카드 JSON·잠금 순서) · `REF-react-rework-server-rules.md`(서버-4(프로세스 카드 자리): 카드-가 ~ 카드-바·각자 닫음 확정) · `REF-process-kill.md`(지금 종료 규칙) · `REF-react-rework-desk.md`(S0에서 꺼 둔 것) / → `history/react-rework.md` · `CURRENT.md`
> 2026-12-01 Claude 초안 -> **같은 날 사용자 확인 끝("제안대로 좋아")**. 서버(`cmd/supervisor`)와 프론트 F3(터미널 카드)이 같이 지키는 약속

## 범위
| S2(프로세스 카드)에서 함 | 뒤 단계로 |
|---|---|
| 실행하면 터미널 카드가 같이 생김(실패하면 process 종료) | 방문자가 실행(카드-나(방문자가 실행), 같은 구역 안에 놓기) = S3(카드로 판정)·S4(구역·방문자) |
| 터미널 카드 닫기 = 각자 닫음(표 `card_hides`)·다시 보기·모두에게서 치우기 | "볼 수 있는 사람"에 구역 사람 넣기 = S4. S2는 주인 한 명 |
| 강제 종료 ①(조작 이상이 모두 닫음) 되살림 | 보기 단계 사람의 닫기(실행 중에도 그냥 닫힘) = S4 |
| 끝난 process·카드 자동 삭제, 고아 안전망, 탁자 지울 때 살아 있는 카드 옮기기 | 터미널 카드 `state`(글자 크기 등) = F3에서 필요하면 |
| S0에서 꺼 둔 것 되살림: 실행 목록의 카드 위치·크기 주인 후보·보는 중 표시·보기 사본 정리 | — |

## 표
| 표 | 열 | 메모 |
|---|---|---|
| `card_hides`(각자 닫음) | `card_id` -> cards ON DELETE CASCADE · `user_id` -> users ON DELETE CASCADE · `hidden_at` · PK(`card_id`, `user_id`) | process를 담는 카드(`HoldsProc`)에만 씀 |
| `cards`(그대로) | `process_uid` UNIQUE -> processes(uid) ON DELETE CASCADE | process 1 : 카드 1(카드-다(계정마다 복사 없앰)). process 행이 지워지면 카드도 지워짐 |

## 실행 -> 카드 (카드-가(실행한 카드 옆))
- 실행 API 셋(`POST /processes/exec` · `POST /workers/:mainKey/:subKey/exec` · `POST /workers/.../unregistered/:uid/adopt`)의 본문에 **`place: {hash, parentId?, at?}`** 를 더함. 없으면 내 기본 탁자·모아 보기 카드 주변
- 응답 = `{process: <지금 process 응답>, card: <카드 JSON>}`

| 순서 | 하는 일 |
|---|---|
| 1 | 인가(노드·장비) + 탁자 인가 + 부모 카드가 있으면 그 자리를 기억 |
| 2 | process 등록 -> worker에서 시작(지금 그대로) |
| 3 | 탁자 행 잠금 -> 자리 계산(S1 규칙, 터미널 기본 크기 720x450) -> 카드 넣기(`process_uid`). 부모가 그 사이 닫혔으면 **부모가 있던 자리(1에서 기억한 것) 기준**, 부모는 `null`(카드-라(부모가 닫혔으면)). 요청이 오기 전에 이미 닫혀 있던 부모면 S1 열기와 같이 모아 보기 카드 주변 |
| 4 | 3이 실패하면 process 강제 종료(카드 없는 process를 남기지 않음. 옛 `appendTerminalTile` 보상과 같음) |
| 5 | 커밋 뒤 `CARDS:CHANGE` |

- 열기 API(`POST /boards/:hash/cards`)로는 여전히 못 만듦. `process_uid` UNIQUE가 "하나만"을 보장

## 닫기 (`DELETE /cards/:id`, 터미널 카드) — 카드-마(닫기 = 종료) 확정 = 각자 닫음
| process 상태 | 닫기 요청 | 결과 |
|---|---|---|
| 실행 중, 종료 요청 전 | 조작 이상 | 400(먼저 종료 요청 = 지금 규칙 "실행 중엔 닫기 막힘") |
| 종료 요청됨(아직 실행 중) · 끝남 | 누구나 | **내 화면에서만 치움**(`card_hides`에 행). 응답 = 카드 JSON(`hidden: true`) 또는 아래 삭제 응답 |
| (치운 뒤 판정) 볼 수 있는 사람이 **모두** 치움 + **끝남** | — | 카드 행 삭제. 응답 = `{id, raised: []}`(S1 닫기와 같은 모양), 신호 = 모두에게 |
| (12-12 바꿈) 모두 치움 + **아직 실행 중**(종료 요청됨) | — | **끝날 때까지 남김**: 행을 두고 응답 = 카드 JSON(`hidden: true`) -> 모아 보기 목록에 흐린 줄 + `종료 중` 칩. process가 끝나면(`applyStatus` 끝남 -> `sweepEndedCard` -> `sweepHiddenCard`) 행 삭제·신호 모두에게. `?all=1`은 그대로 바로 삭제 |
| `DELETE /cards/:id?all=1` | 주인만 | 모두에게서 치우기 = 카드 행 삭제(실행 중·종료 요청 전이면 400) |

- S2에서 "볼 수 있는 사람" = 탁자 주인 한 명 -> **주인이 닫으면 카드 행이 지워짐(12-12부터 실행 중이면 끝날 때)**. 순서 의존: `sweepHiddenCard`는 탁자 행을 잠근 뒤 실행 중을 읽음(닫기와 끝남이 엇갈려도 뒤에 도는 쪽이 지움, `procCard.go` 주석). 판정은 함수 하나(`cardAudience`)로 두고 S4에서 구역 사람을 넣음
- 다시 보기 = `POST /cards/:id/show`(내 치움 기록을 지움, 응답 = 카드 JSON)
- 카드 JSON에 더하는 값(터미널 카드만, **요청한 사람 기준**): `hidden`(내가 치웠나) · `watchers`(주인에게만: 아직 안 치운 다른 사람 수 = 자리 표시 "N명이 아직 봄"). `GET /boards/:hash`는 내가 치운 카드도 `hidden: true`로 돌려줌 -> 프론트는 탁자에 안 그리고 모아 보기 카드에 흐리게(모음-5(각자 닫은 것 다시 보기)), 주인이면 옅은 테두리 자리 표시
- 자리 계산은 치운 카드도 피함(카드 행이 있으므로. "빈자리" = 그대로 둠, 서버-4 표)

## 종료·정리
| 항목 | 규칙 | 시점 |
|---|---|---|
| 강제 종료 ①(조작 이상이 모두 닫음) | 종료 요청 뒤 10초가 지났고, 조작 이상인 사람 중 그 카드를 보는 사람이 없으면(카드 행 없음 또는 그 사람들이 모두 치움) SIGKILL. S2 = 주인만 셈 | 2초 주기 검사(S0에서 꺼 둔 것 되살림) + **카드를 닫은 커밋 뒤 바로**(유예가 이미 지났으면 주기를 안 기다림) |
| 강제 종료 ②(다시 종료) · 내려 둠(DROPPED) | 지금 그대로 | — |
| 끝난 process 자동 삭제 | **카드가 있으면 끝난 지 7일 뒤**, 카드가 없으면 24시간 뒤(옛 값) process 행 삭제 -> 카드도 같이(FK) + `CARDS:CHANGE`. 7일 = 상수 하나 | 1시간 주기 |
| 고아 안전망(카드-바(고아 안전망)) | 살아 있고 종료 요청 전인데 카드가 없는 process -> **process 주인(= 노드 주인)의 기본 탁자**, 모아 보기 카드 주변에 카드를 넣음 | 주인이 `GET /boards`·`GET /boards/:hash`를 부를 때 |
| 탁자 지우기 | 살아 있는 process의 카드는 기본 탁자로 옮김(자리 다시 계산, 부모 `null`, 치움 기록 지움). 끝난 process의 카드는 탁자와 같이 지움 | `DELETE /boards/:hash` |
| 보기 사본·영상 위치 정리 | 이미지·영상 카드가 가리키지 않는 사본을 지움(옛 "보기 타일이 없는 사본") | 1시간 주기 |

## S0에서 꺼 둔 것 되살림 (값만 카드 기준으로)
| 곳 | 새 기준 |
|---|---|
| 실행 목록(`/nodes/:id/runs` 등) | 살아 있는 process + **카드가 있는 끝난 process**. 줄마다 `cardId`·`boardHash`·`hidden`(카드가 없으면 `null`) -> 누르면 그 카드로 이동 |
| 크기 주인 후보 | 조작 이상 계정의 탭 중 **그 카드가 놓인 탁자를 보는 탭**(`TAB:VIEW` hash)이고 그 사람이 안 치운 경우만 |
| 보는 중 표시(presence) | 그 탁자를 보는 탭이 있으면 "보는 중" |

## 신호
| 일 | 받는 곳 | 내용 |
|---|---|---|
| 터미널 카드 생김·지워짐·옮겨짐(탁자 지우기) | `BOARD:<hash>` | `CARDS:CHANGE {hash, ids, by}`(S1과 같음) |
| 각자 치움·다시 보기 | 그 사람의 `USER:<id>`(다른 탭·기기) | `CARDS:CHANGE {hash, ids, by}` — 그 탁자를 보는 탭만 다시 읽음. `watchers`가 바뀌므로 주인에게도(S4부터 뜻이 있음) |
| process 상태·종료 요청 | 지금처럼 `PROCESS:<uid>`·`PROCESS:UPDATE` | 카드는 안 바뀜(프론트가 process 상태로 칩을 그림) |

## 잠금 순서 (S1 규칙에 더함)
- 탁자 행 -> 카드 행 -> 노드 행 / process 행. **process 행을 지우는 길(자동 삭제)은 그 카드가 놓인 탁자 행을 먼저 잠금**(카드가 FK로 같이 지워지므로, 노드 삭제와 같은 이유)
- 닫기(치움) 판정과 "다시 보기"가 엇갈리지 않게 둘 다 탁자 행 먼저
- 강제 종료 ① 판정은 지금처럼 UPDATE 한 문장(같은 순간 다시 보기를 누르면 SIGKILL이 갈 수 있음 = KP4(동시성 한계) 그대로)

## 사용자 확인 (12-01, 전부 확정 = 추천대로)
| 번호(이름) | 물음 | Claude 추천 |
|---|---|---|
| S2-Q1(끝난 카드 자동 삭제 기간) | 옛 보드는 끝난 터미널 타일을 **24시간** 뒤 자동으로 치웠음. 서버-4에서 정한 "끝난 뒤 7일"을 **모든** 끝난 프로세스 카드에 쓰나(혼자 쓰는 탁자 포함) | **확정 = 7일로 통일**(규칙 하나). 혼자 쓸 때 오래 남는 게 싫으면 닫으면 됨 |
| S2-Q2(혼자일 때 닫기 = 삭제) | 볼 수 있는 사람이 나뿐이면 닫는 순간 카드가 지워져 **다시 보기가 없음**(옛 보드도 끝난 터미널을 닫으면 끝). 모아 보기 카드의 "흐리게 남김"은 다른 사람이 아직 볼 때만 생김 | **확정 = 그대로**(옛 동작과 같음) |
| S2-Q3(실행 자리 `place`가 없을 때) | 실행 요청에 탁자 정보가 없으면 | **확정**(Claude가 정함) = 기본 탁자·모아 보기 카드 주변(고아 안전망과 같은 자리) |

## 구현 (12-01, S2-1(표·쿼리) ~ S2-3(닫기·종료·정리) Fable 직접)
| 곳 | 내용 |
|---|---|
| `00003_card_hides.sql` | 표 `card_hides` |
| `router/procCard.go`(새) | `resolveExecPlace`(실행 전 탁자 인가·부모 자리 기억) · `placeProcCard`(자기 트랜잭션·요청 컨텍스트 안 씀) · `insertProcCard` · `spotOnBoard`(자리 기준 = `at` / 부모 / 부모가 있던 자리 / 모아 보기 카드) · `execCard`(실패하면 강제 종료) · `adoptOrphanCards` · `cardViews`(`hidden`·`watchers`) · `closeProcCard` · `showCard` · `moveLiveProcCards` · `procCardViewing` · `cardAudience`(S2 = 주인, S4에서 넓힘) |
| 순수 규칙 `internal/supervisor/board` | `hide.go`(`AllHidden`·`Watchers`) · 종류 능력 `ShowsFile` · `KindsWhere` |
| 쿼리 | `CreateProcCard`(`ON CONFLICT (process_uid) DO NOTHING`) · `ForceAbandonedKills` · `ListExpiredProcesses`(카드 유무로 기간 둘) · `ListOrphanProcesses` · `LockBoards`(여럿은 늘 id 순서) · `MoveCardToBoard` · `ListViewerCards` · `DeleteOrphanVideoPositions` · 실행 목록 셋에 카드 위치 |
| 되살린 것 | `killGrace.go`(`forceKills`) · `processPurge.go` · `viewCache.go`(`runViewSweep`) · `nodeRuns.go` · `sizeOwner.go` · `presence.go`. `TODO(S2 ...)` 12곳 = 0 |

- 실행 API는 인가 뒤 `EndTx` — worker를 기다리는 동안 DB 연결을 안 잡고, 그 요청이 만든 기본 탁자가 카드 넣는 트랜잭션에 보이게
- 실행과 고아 안전망이 겹칠 때: 고아 안전망은 막 실행한 것(15초)을 안 봄 + 카드 넣기는 이미 있으면 그 카드를 돌려줌(겹쳐도 실행이 되돌려지지 않음)
- `execResult`: 곧바로 끝나 메모리에서 빠진 process는 DB 행으로 응답(옛 코드는 nil 참조)
- 크기 주인 다시 맞추기(`resyncSizeOwner`)를 부르는 곳: 탭이 보는 탁자 바뀜(그대로) + 고아 안전망 · 치움·다시 보기 · 탁자 지우며 옮김. 실행 직후는 안 부름(옛 것과 같음, 비면 그 탭의 다음 resize가 가져감)
- 시험에서 줄여 쓰는 env(Go duration): `SUPERVISOR_ORPHAN_GRACE`(15s) · `SUPERVISOR_PURGE_BARE_AGE`(24h) · `SUPERVISOR_PURGE_CARD_AGE`(168h) · `SUPERVISOR_PURGE_EVERY`(1h). 종료 유예 10초·주기 2초는 상수
- 직접 확인(12-01, 개발 worker `desk-dev`): 실행 -> 카드(부모 아래)·실행 중 닫기 400·종료 요청 뒤 닫기 `{id, raised: []}`·13초 뒤 `FAILED` 137 `forced`·끝난 카드 닫기·실행 목록 `cardId`

## 시험 (12-01, S2-4(시험 스크립트) = herdr 칸 `desk-s0`, Claude가 다시 돌려 같음)
- `scripts/check/supervisor/procs.py`(1,428줄, 약 80초): desk 두 대(5051 + 자동 삭제용 5052, 임시 DB 둘) + 시험용 worker 둘(`procs-chk`·`procs-chk-p`). `ONLY=exec,close,size,runs,board,orphan,kill,race,purge` · `RACE_ROUNDS`
- 결과 = **180항목 · 통과 176 · 실패 0 · 건너뜀 4**. 찾은 문제 없음. `cards.py`도 그대로(450 · 447 · 3)
- 시험이 잡는지: 탁자 행 잠금을 뺀 빌드 -> "동시에 실행 8번" 실패(자리·`z` 겹침) / 고아 유예 0초 -> "고아 안전망 대 실행" 실패(카드가 기본 탁자로 샘)
- 건너뜀 4: 카드 넣기 실패 시 강제 종료(DB 오류를 못 만듦) · 다른 사람이 치움과 `watchers` > 0 · 다른 사람이 보는 중의 강제 종료 ①(둘 다 S3 뒤 방문자가 생겨야) · 보기 사본 정리(주기를 못 줄임). 대신 `card_hides`에 직접 넣어 읽기·다시 보기·크기 주인·강제 종료 ① 확인
- 관찰: 종료 요청 응답의 `forced: false`는 키가 빠짐 · plain 스크립트 종료 = `FAILED` 143

## 구현 순서
| 번호(이름) | 내용 | 난이도 | 추천 모델 |
|---|---|---|---|
| S2-1(표·쿼리) | `00003_card_hides.sql` · 카드/치움/판정 쿼리 · 강제 종료 ① 쿼리 · 자동 삭제 쿼리 | 상 | Fable (직접) |
| S2-2(실행 -> 카드) | 실행 API 셋 + 보상 + 고아 안전망 + 탁자 지우기 | 최상(순서 의존) | Fable (직접) |
| S2-3(닫기·종료·정리) | 각자 닫음·다시 보기·모두에게서 치우기 · 주기 검사 둘 · 실행 목록·크기 주인·보는 중 | 최상(종료 판정 재발 방지) | Fable (직접) |
| S2-4(시험 스크립트) | `scripts/check/supervisor/procs.py`(임시 DB + 5051 + **worker도 따로 띄움**): 실행 -> 카드, 닫기 표, 강제 종료 ①(`trap '' TERM` 스크립트), 자동 삭제(시간 값을 env로 줄여), 고아 안전망, 동시(실행 대 부모 닫기, 닫기 대 다시 보기) | 중(양 많음) | Sonnet xhigh (herdr 칸) |

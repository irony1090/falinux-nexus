# history — 모아 보기 카드 `내 장비` 탭 (작업B)

> → REF `REF-root-devices.md` · → `CURRENT.md`

## 2026-12-05
- 사용자 요청 "루트 카드에서 등록된 장비들을 볼 수 있는 탭, 내 장비 페이지의 리스트부터 그대로". 조율: 목록 + 검색 + 주소 변경 + 등록, 주소 변경 대상 = 열린 장비 디렉토리 카드 instance, 줄 = 장비 상세 카드를 탁자에 새 카드로(서버 종류 추가)
- 빠른 진행안(사용자 선택): 서버 = herdr 칸 w7:p5 Opus 에이전트(`rootdevsrv`, 지시문 scratchpad `root-devices-server.md`) / 프론트 = 메인 직접. 서버 build·vet·go test 43 PASS(+ workers.sql 새는 길 고침, TestFitZone OwnerOnly 제외). 프론트 typecheck·vitest 276
- 시험 = herdr 칸 w7:p4 Sonnet xhigh(`rootdevtest`, 지시문 `root-devices-test.md`, 새 시험 `f8-rootdev.mjs` + f7-admin·f4-cards·f5-visitor·f2-desk 회귀)
- 시험 결과(12-05 저녁, 약 40분): `f8-rootdev` 153/155(삭제 묶음 2 FAIL = 닫기 요청 중복: `DeviceCard.tsx:45` 404 닫기 + `:125` 삭제 뒤 닫기가 둘 다 `DELETE /cards/:id` -> 둘째 404 알림, 두 창이면 3/3). 회귀 f2-desk 217/217 · f5 visitor 76/76 · f4-cards 남은 5 · f7-admin 1 = 이번 변경과 무관한 낡은 시험(viewer 핀치 F5-Q8, barat 바깥 누름 좌표, f7 frame 옛 축소 버튼). 시험 쪽 고침 = `f4-shared.mjs` 탭 둘 -> 셋. 확인할 것 = 상세 카드 이름 붙이기 안 됨 · 구역 안내 띠 없음 · 주소 변경 창 문구 "열린 장비 카드" · 폰에서 폭 480 카드 삭제·닫기가 화면 밖
- 고침(사용자 "추천대로", 12-05 저녁, 메인 직접): ① `desk.store.ts` `closeCard` = 같은 카드 요청 중이면 안 보냄 + 404 = 조용히 지움 ② 구역에 놓인 devinfo·devnew에 ZoneNote 띠(`AdminSpec.frameNote`, `useMemberHost`가 zoneId 보고 넣음, `AdminFrame`이 머리 띠 아래 그림) ③ `DeviceMoveDialog` `what` 문구(모아 보기 탭 = "열린 장비 디렉토리 카드"). 그대로 둠 = 상세 카드 이름 붙이기 없음(제목 = 장비 이름) · 폰에서 폭 480 카드가 화면 밖(다른 카드도 같음). 낡은 시험 6건 -> BACKLOG. 다시 시험 = herdr w7:p4 Sonnet high `rootdevretest`
- 다시 시험(Sonnet high): f8 delete·move·visitor 46/0, 닫기 중복 한 창 10번·두 창 8번 = 알림 0(두 창은 둘째 닫기 404를 조용히 처리), f7 mine 68/0, typecheck·vitest 276. 시험 추가 = f8 띠·창 문구, f7-member 창 문구. **작업B 시험 끝 -> 사용자 실기기 확인·커밋 물음**

## 2026-12-05 밤 — test1 확인 뒤 추가 요청 ①②③ (B-Q6 버튼 묶음 · B-Q2′ 대상 고침 · B-Q7 줄에서 장비 디렉토리)
- 사용자가 test1에서 "주소 변경 버튼이 없다" -> 실제로는 `1 / 3` 앞의 흐린 아이콘(꺼짐)이라 버튼으로 안 보였음. 앗차 글 사진 두 장으로 확인(앗차 = 사용자가 화면 사진을 올려 주는 곳, 사진은 `/api/images/<id>`로 직접 열면 크게 보임)
- 프론트(나, Fable): `ListCard.tsx` `MoveButton` 없앰 -> `MemberListBody`의 `move`·`onDir`, `parts.tsx` `Row`의 `end`, `RootCardBody.tsx` `DeviceTab`, `cardActs.ts` `openOwnDeviceDir`, `desk.api.ts` `folderIdOf`, 장비·이미지·영상 카드·실행·미등록 process가 `folderIdOf`를 씀. typecheck·vitest 276 통과, test1 화면 확인(묶음·줄 끝 묶음)
- 서버(Fable herdr 칸): 판정 한 곳 `workerDir.go` `ownerRoute`(folderId 0 = 장비 주인만, 관리자 예외 없음) + `deviceAccess`·`deviceFolder`, 읽기 도우미 `queryFolderID`, 섞기 거절 `procCard.go` `sameFolderRoute`·`card.go`(부모와 nodeId 있음/없음이 다르면 400), `zone.go` `visibleToVisitor` + `Kind.Folderless`, 구역 사람 쪽 조회(`workers.sql` 명부·DEVICE:CHANGE, `videoPositions.sql`, `cards.sql` 보기 사본)에 `c.node_id IS NOT NULL`. 마이그레이션 없음. go test 50 PASS, HTTP 확인 129 PASS(임시 DB)
- 서버 보고 원문 = `/tmp/claude-1000/s/478938239935/scratchpad/owner-devdir-server-report.md`(scratchpad, 지워질 수 있음)
- **열린 문제 — 터미널 카드**: 터미널 권한(`process_permission`)은 "그 터미널 카드가 놓인 구역의 사람"을 봄(실행한 카드의 폴더는 안 봄). 폴더 없는 장비 디렉토리 카드에서 연 터미널 카드가 구역 안에 놓이면 편집 단계 방문자가 주인 장비 셸에 입력 가능. 서버 에이전트는 숨기기를 권함 -> 사용자에게 물음
- 낡은 시험: `scripts/check/desk/cards.py:629·635·640`(nodeId 없음 = 거절) -> 시험 에이전트가 고침
- 8022를 새 서버 코드로 다시 띄움(두 번째), 시험 에이전트(Sonnet xhigh, `w7:p4`) 지시문 = scratchpad `owner-devdir-test.md`

## 2026-12-05 밤 — 추가 요청 ①②③ 시험 결과 (Sonnet xhigh 칸, 약 38분)
- Q(터미널 숨김) = (나) 그대로(사용자). 관찰: 터미널 카드가 구역 밖에 놓이면 방문자에게 안 보임 / 구역 안(주인이 옮김 또는 부모 오른쪽 빈자리가 구역 안)이면 편집 단계 방문자에게 level 30 — 정한 대로라 안 고침
- `f8-rootdev` 14묶음 모두 통과(묶음별 마지막 실행): tab 27 · detail 24 · register 22 · delete 13 · move 15 · visitor 14 · api 31 · group 32 · target 19 · rowdir 47 · ownerapi 110 · phone 15 · error 3 · cleanup 2. 첫 실행 실패 2건은 시험 탓(낡은 기대·콘솔 필터)
- 권한 표: 주인 201/200, 다른 회원·관리자·방문자(폴더 공유로 보는 장비 포함) 장비 API 15종 모두 404, 방문자 열기 403, 복사 한쪽만 남의 장비 404, 0 아닌 folderId는 전과 같음
- 회귀: f2-desk 217/217 · f5 방문자 76/76 · f7-admin 562/1(알려진 `축소`) · f4-cards 465/5(알려진 viewer 4 + barat 1) · `desk/cards.py` 549/0 · typecheck · vitest 276 · go test 50
- 고친 시험: `f8-rootdev.mjs`(묶음 group·target·rowdir·ownerapi 추가), `f7-member.mjs`, `scripts/check/desk/cards.py`(nodeId 없음 = 주인 201)
- 앱에서 본 것(안 고침, 사용자에게 물음): ① 닫히는 카드가 사라지는 연출용 사본으로 한 번 더 마운트돼 장비 목록을 다시 요청(`Board.tsx:1168`, 언제부터인지 모름) ② 구역에 놓인 폴더 없는 카드에 "구역 사람에게 보이지 않는 카드" 띠 없음 ③ 같은 줄 디렉토리 버튼을 다시 누르면 카드가 하나 더 생김 ④ 240px에서 필터 줄 가로 스크롤(맨 위 줄은 안 겹침)
- 고침(Opus, 12-05 밤): 문제1(구역 띠) = `CardFrame.tsx`가 폴더 없는 카드(`kinds.ts` `folderless`)를 구역 위에서 주인에게 띠로 알림 · 문제2(카드 또 생김) = `openOwnDeviceDir`가 같은 모아 보기 카드에서 같은 instance로 연 폴더 없는 카드가 있으면 그 카드로. 문제3(다시 마운트) = 작업A 아님, F5(`7beb64c`)부터 있던 사라짐 연출 사본 -> BACKLOG

## 2026-12-06 새벽 — 마감
- 사용자 test1 직접 확인 -> "vault 정리 커밋 머지" -> 작업B 커밋 `fd67476`, master 머지 `78800b8`(작업A 머지 `f1038c9` 뒤). 배포 = `REF-home-deploy-updater-1204.md` "12-06 내 장비 탭 묶음"

## 2026-12-15 — MD1(내 장비 탭 늘 새로)
- 사용자 "내 장비 탭에서도 장비 디렉토리 카드를 여러 개 열 수 있으면 좋겠어" → 안 1(늘 새로)·안 2(있으면 물어봄)·안 3(메뉴로 새로) 중 **안 1** 고름. 12-05 문제2(다시 누르면 카드 또 생김) 고침을 되돌린 것
- 고침(Opus 직접): `cardActs.ts` `openOwnDeviceDir`에서 같은 카드 찾아 `revealCard` 하던 3줄 지움 · `f8-rootdev.mjs` "새로고침 뒤 · 같은 버튼 다시"를 기록(`info`) → 판정(`n0+1`)으로
- 시험: typecheck 통과 · `ONLY=rowdir` 47/48(새 판정 2 -> 3장 통과). 실패 1 = "내 장비 페이지·관리자 목록에는 디렉토리 버튼 없음"(`[data-board-item="list"] [data-act="move"]` 15초 대기 초과) — **변경 전 코드로도 같은 실패(2 -> 2장, 51/52)** = 이번 일과 무관, 안 고침. 커밋 전
- 사용자 test1 확인(12-15): "좋아 잘된다"

## 2026-12-15 — MD2(내 장비 탭 미등록 버튼)
- 사용자 "미등록 process는 항상 장비 디렉토리를 열어야 하잖아, 내 장비 탭에서 바로 할 수 없을까" → 줄 끝 묶음에 칸 하나 더하기(사용자 "더하자, 잘리면 오른쪽 버튼들을 장비 밑으로") · 가져온 터미널은 모아 보기 카드 옆(사용자 "괜찮아") · 같은 장비에 instance가 여럿이면 고르기(사용자 요구)
- 서버는 안 고침: 미등록 API 3종이 이미 `folderId 0`(`ownerRoute`)을 받음
- 고침(Opus 직접): `ListCard.tsx` `DeviceRow`·`MemberListBody`에 `onUnreg`(`[data-act="unregistered"]`, 꺼짐 조건·title = 📁와 같음) · `parts.tsx` `Row` = end 있으면 `flex-wrap`, 줄 버튼 `flex-basis 170px`(`END_WRAP_AT`) 밑이면 묶음이 아랫줄 오른쪽 벽으로 · `cardActs.ts` `pickOwnInstance`로 고르기를 떼어 📁와 같이 씀 · `RootCardBody.tsx` 모아 보기 카드에 고른 instance를 얹은 사본(`nodeId null`)으로 `UnregisteredDialog`
- 시험 `ONLY=rowdir` 64/65: 새 확인(줄 끝 세 칸·꺼짐·instance 1개 = 바로 창·`folderId 0`·여럿 = 고르기 창 "미등록 process: 장비"·240px 줄바꿈) 통과. 실패 1 = F8R1(예전부터). 가져오기는 시험 환경에 미등록 process를 못 만들어 자동 시험 안 함 → test1에서 사용자 확인
- NW1(240px 탭·필터 넘침): 처음 넣은 240px 확인이 368px용 `overflowOf`를 써서 탭 줄·필터 줄의 설계된 가로 스크롤을 넘침으로 잡음 → 시험을 장비 줄·줄 끝 버튼만 보게(`rowsOutOf`) 고침, 화면은 그대로
- 커밋 `f3403f9`(dev)

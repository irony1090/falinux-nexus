# history — React 탁자 프론트: M(옮기고 갈아타기·옛 것 지우기)

> → `REF-react-rework-m.md` / ← `history/react-rework-admin.md`(F7) / → `CURRENT.md`

## 2026-12-04 — F7 마감 커밋 · M 시작 (Fable 직접)
- 사용자 `/model` Fable -> M 단계 초안 M-0(조사) ~ M-5(옛 것 지우기) 보임 -> "1. 마감커밋먼저 2. 추천대로(M-0부터, test3 먼저)"
- F7 마감 커밋 `1a39c1e`(브랜치 `feat/react-desk`, push·머지 안 함)
- M-0(조사) test3: 공통 표는 모양이 같음(`nodes.ord`·`position_x/y`·`users.is_guest`만 다름) · 변환할 것 = `tile_trees`·`node_shares`·`process_shares` · test3 데이터는 작음(보드 10·타일 43 전부 folder·공유 5) · 경로는 공유·타일 문서 것만 옛 것에 남음 · desk·React 빌드 스크립트 없음 · worker 바뀜 → `REF-react-rework-m.md`
- 12-04 낮: M-Q1 = 집 서버 조사(스크립트 `build/home-update/261204-m0-survey.*`, 사용자가 돌려 결과 가져옴: 회원 2·보드 3·타일 11·공유 1·실행 중 process 4) · M-Q2 = 테마 변경을 설정에(테마-Q1~Q3 "추천대로"), 계획 표 보임
- 12-04 낮: 테마 = 빠른 진행안(herdr 칸 `theme` Opus) · M-Q3(타일·공유 옮기기) = 안 A(복사만), test3도 노드만 살면 됨 -> 구역-Q18 끝 · worker 호환 확인(프로토콜 추가 필드뿐) · M-Q4(갈아타는 방식)·M-Q5(순서·때) 물음
- 12-04 낮: 테마 구현 끝(칸 Opus) + Claude 색 조정(`raised`·바탕 밝게) -> 시험 칸 `theme-test` · M-Q4 = 안 1(주소 물려받음) · M-Q5 = test3 -> 곧바로 집 서버(주말, 써 보는 기간 없음) -> M-2~M-4 계획 표 보임
- 12-04 낮: M-2(옮김 도구 `cmd/deskmove`) 작성·임시 DB 확인(행 수·md5·다시 돌리기·`-drop`) · 빌드 스크립트 대상 desk·deskmove·frontend-react · 빌드본 `build/261204-desk` · 5052 리허설 통과 · REF `-m`이 12.6k -> `-m-survey`·`-theme`로 나눔 · M-Q8(test3 지금 끊기) 물음
- 12-04 11:33: **M-4a(test3 갈아타기)** — `nexus-supervisor` stop -> `deskmove` MOVE OK -> `nexus-desk` 서비스 8013(끊김 15초), 화면·API·로그 확인. 로그인 확인은 사용자에게 부탁 · 로고(사용자 "로고가 제대로 안나오는것같아") 조사: 탭 아이콘이 다른 그림·메뉴 글자뿐·`mail-logo.png` 없음 -> 칸 `fix-logo`(Sonnet xhigh)에 테마 찾은 것 둘과 같이 맡김
- 12-04 낮: M-3b(집 서버 묶음) `build/home-update/261204-desk/` — desk를 `supervisor.exe` 이름으로 · 새 단계 precheck·move·envdesk·verify + rollback guard·envback · `autoRollback` 켬 · Windows 빌드 `build/261204-desk_win` · Linux 리허설 칸 `cutover`(w7:p5) 띄움 → `REF-react-rework-m-home.md`
- 12-04 낮: 사용자 test3 확인 "로그인과 노드는 그대로야" · 고침 칸 끝(로고·찾음-테마-1, 찾음-테마-2는 이미 돼 있었음) -> 새 화면 `index-cI2d1HVk.js`를 test3·집 서버 묶음에 · 사용자가 집 서버 `deskmove -check`를 돌려 보기로 함
- 12-04 낮: 집 서버 미리 보기 `deskmove.exe -check` = DB 만들 권한 없음 -> 사용자가 `ALTER ROLE irony CREATEDB` -> `CHECK OK` · M-Q10(PowerShell 스크립트 Windows 확인) 물음 · /vault(리허설 칸 진행 중, 커밋 전)
- 12-04 12:07: 리허설 칸 끝 — PASS 93 · FAIL 10 · SKIP 6, 찾음-A(보관소 표시 파일)~찾음-E(로그 4KB 자르기) → `REF-react-rework-m-home.md` "리허설 결과". test3도 찾음-A 상태 확인 · 사용자 신고 "구역에 올린 내 루트 카드가 손님에게 안 보임" = S3-Q2(루트 목록을 보는 폴더 카드) 규칙대로, 안 1(규칙 그대로 + 주인에게 표시) 고름 · 사용자 답: M-Q10 = 바로 집 서버 적용(VM 확인 안 함) · Q-커밋 = 커밋 · Q-눈확인 = "맘에들어"
- 12-04 12:20~12:45: 커밋 `8c92139` · 찾음-A 고침(묶음 `Clear-StoreMarks` + `cutover.py`) · test3 표시 파일 지우고 `nexus-desk` 재시작(12:31) · 리허설 다시 92/6/0 새 실패 없음 · 안 1(구역 위 루트 카드 알림 띠) 구현·시험 → `REF-react-rework-s3.md` "구역 위 안 주는 카드 알림 띠" · 새 화면 `index-DSkuiTCg.js`를 test3·묶음에 넣음 · M-Q11(집 서버 지금 적용) 물음
- 12-04 15:17: 사용자가 이 PC worker(`nexus-worker` 서비스, 옛 `261124-pin/worker`)를 주소 옮기기로 집 서버 -> test3(`ws://localhost:8013`)에 옮기고 15:18 미등록 터미널 3개를 받아들임(worker 로그 `[move] 주소 저장`, desk 로그 `adopt` 3번으로 확인). 집 서버 갈아타기 때 이 PC 터미널이 안 끊기게 됨
- 12-04 21:11~21:40: 집 서버 배포 14 = `precheck`가 PowerShell 문법 오류(`"$NEW_DB: ..."`)로 실패, `r0-guard`가 멈춰 서버 안 바뀜 -> 3곳 고침 + `Invoke-Tool`(deskmove 표준 오류) + `precheck`에 모든 스크립트 문법 검사 → `REF-react-rework-m-apply.md` "배포 14 실패와 고침"
- 12-04 21:23: **집 서버 배포 15 성공**(`precheck` ~ `prune`, `prune`은 `worker.exe.old-*` 1개를 사용 중이라 건너뜀 = 보관 터미널이 옛 실행 파일을 쓰는 정상 상황). 밖에서 확인: 화면 200 · `index-DSkuiTCg.js` · 로고 image/png · desk API 401. 사용자 확인(M-Q16) 대기
- 12-04 21:37: 사용자가 이 PC worker를 test3 -> 집 서버(`wss://nexus.irony1090.app`, desk)로 다시 옮김(worker 로그 `[move]`·등록 완료 확인). 실행 파일은 옛 `261124-pin/worker` 그대로
- 12-04 21:45: 사용자 확인 "터미널 잘보이고 3개도 살아있어. 파트 마감 커밋해도될것같아" -> 파트 마감 커밋(안 1 알림 띠 프론트 5파일 · `cutover.py` · vault). M-Q17(master 머지) 물음 · 낮의 답: M-Q10(Windows 확인) = 바로 적용 · M-Q12(고칠 모델·범위) = 추천대로 · M-Q13(다시 로그인) = 받아들임 · M-Q14(test3 보관소 켜기) = 함(12:31)
- 12-04 21:50~22:40: master 머지 `509891e` · M-5(옛 것 지우기) — 옛 서버·Vue·옛 시험 지움, API 시험 4개 desk로 옮김(전부 PASS), 빌드·단위 시험 통과 → `REF-react-rework-m.md` "M-5(옛 것 지우기) 결과". M5-Q4(커밋·머지) 물음
- 12-04 밤: M-5 커밋 `ebcd150`(사용자 "커밋해줘") · master `--no-ff` 머지 `3e7df26`(사용자 "머지해줘"), push 안 함
- 12-04 밤: 파트 마감 정리(INDEX 접기, vault 머지 `fcfed38`) · 이 PC worker 새 실행 파일(22:09, 보관 터미널 4개 다시 붙음) · "갈아탄 뒤 손질"(`fix/after-cutover`): 찾음-E `dbTail`(글자 경계 + 잘못된 UTF-8·NUL) · 시작 로그 비밀값 가림 · 시험 전부 PASS(옛 방식이면 3 FAIL) · test1 8011이 꺼져 있어 다시 띄움

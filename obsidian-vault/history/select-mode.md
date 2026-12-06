# history — 선택 모드 + 길게 눌러 모드 토글 (작업E)

> → `REF-select-mode.md` · → `CURRENT.md`

## 2026-12-06 저녁 — 받음·조율
- 사용자 "가능하다면": 기본 모드 두 번 탭 뒤 옆으로 끌기 = 여러 장 고르기 -> 헤더 잡고 같이 옮기기 -> Claude 가능 판단(보드 GP9 선택 모드 재사용 + 여러 장 옮기기 서버 API), S1~S4 제안
- 사용자: 카메라 모드와 별도인 `선택 모드`, 알약 모양 바뀜 + 색 구분 -> Claude M1~M4 제안(초록) -> 사용자 "모두 추천대로"
- 사용자: Alt·Shift를 토글로 -> Claude K1(짧게 한 번)~K4 제안 -> 사용자 "조금 길게 누르고 그동안 물방울에 게이지" -> Claude G1~G4 -> 사용자 "이대로"(작업 순서 확정 때)
- 작업 순서 = F -> G -> D -> E(시안은 D 때 같이 하려 했으나 D 조율이 길어져 D 마감 뒤로). 다음 = 시안

## 2026-12-06 밤 — 시안
- 사용자 "다음 진행해도 될까?"(compact 뒤) -> Claude가 Design 캔버스 시안 https://claude.ai/artifact/CZBD1RqNPighzEsmqefpKH 작성(PC 탁자 눌러 보기 · 게이지 단계 · 폰 4장면). 렌더는 Chrome으로 확인, 폰 ④ 메뉴 빠짐·손가락 표시 안 보임을 고침. 길게 누르기·두 번 누르기는 도구로 못 눌러 봄
- 사용자에게 물음: Q2(고르지 않은 카드 헤더 = 그 카드만 옮김) · Q3(초록 `#2E7D32`)

## 2026-12-06 밤 — 구현 시작(빠른 진행안)
- 사용자 "그대로 해도 돼"(시안·Q2·Q3 추천) -> Claude 구현 계획 표 + Q4(고를 수 있는 카드)·Q5(같이 옮기기 실패) -> 사용자 "둘다 추천대로 빠른안으로"
- 브랜치 `feat/select-mode`. 서버 1번 = herdr 칸 w7:p6 Opus(지시문 scratchpad `selmode-server.md`) -> 끝(새 시험 58개 + 회귀 통과). 메인 = 2(`keyHold.ts`)·3(`deskMode.ts`·`SelPill`·`GaugePill`·테마 `select`) 끝, typecheck·vitest 298 통과
- 처음 `CameraTools.tsx` 고칠 때 `FS_OK` 상수를 같이 지워 타입 오류 -> 되살림
- 4번(보드 몸짓) 앞에서 Fable 전환 요청 -> 사용자가 옆 칸이 뭐 하는지 물음(서버 칸 결과 보고) -> `/vault`. 전환 답은 아직

## 2026-12-06 밤 — 구현 4·5번(Fable) + 6번 시험 시작
- 사용자가 `/model`로 Fable 전환(Q6(Fable 전환) 답). 4번 보드 몸짓(`gesture.ts` `takeDown`·`select()`·`dblRect()`, `Board.tsx` `selectGrab`·`dblSelect`·`onSelectRect`·`onSelectNone`·`look.select`) + 5번 탁자 연결(`Table.tsx`, `desk.store` `moveCards`, `desk.api` `moveCards`)
- 서버 diff 읽음(문제 없음), 개발 desk 8022를 새 서버 코드로 재시작
- 확인: typecheck 깨끗 · vitest 311/311(선택 모드 몸짓 시험 13개 추가)
- 6번 시험을 herdr 칸 w7:p6 Sonnet xhigh에 맡김(지시문 scratchpad `selmode-test.md`) — 결과는 다음 기록에
- 정한 것 상세 = `REF-select-mode.md` "4·5번에서 정한 것"

## 2026-12-06 밤 — 6번 시험·마감
- 6번 시험(Sonnet xhigh 칸): `f10-selmode.mjs` 142/142, `f6-gesture.mjs` Alt 항목 14개는 "0.2초 파란 알약 -> 게이지" 차이라 기대값을 맞춤(G 116/116)
- 사용자 결정: 카드 몸통 끌기 = 고르기 사각형 "그대로" · Esc = 한 번에 풀고 모드 끔 "지금 유지" · Q1(두 번 탭 방향) "판정 좋아"
- 찾음-E1(입력칸 Shift)·찾음-E2(작은 사각형 미리 고리) 고침, 찾음-E3(끄는 표시 색)은 둠. `ONLY=K,S` 70/70
- 사용자 "좋아 맘에든다 … 마감 dev 머지까지만" -> 작업H(맞춤 여백)와 같이 커밋·master `--no-ff` 머지, 푸시 안 함


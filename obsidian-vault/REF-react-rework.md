# REF — React 탁자 프론트 (타일 칼럼 배치 -> 자유 배치 카드, 새 프론트)

> 12-07 작업P: `cmd/desk` -> `cmd/supervisor` 이름 바꿈. 지금 문서(REF·INDEX)의 코드 경로는 새 이름으로 고쳤고 history는 그때 이름 그대로 → `REF-build-scripts.md` "작업P"
> → `history/react-rework.md` / → `CURRENT.md` / 원본 = community(앗차) `~/irony/community/apps/frontend/app/board/` + 그쪽 vault `INDEX-board.md`

## 결정 (2026-11-30 사용자)
| 번호(이름) | 결정 |
|---|---|
| RR1(카드 방식 뜻) | community 탁자처럼 **자유 배치 + 카메라**(이동·확대·축소, 카드마다 위치·크기). 겉모양만 가져오는 것 아님. 칼럼 자동 배치·페이지 점은 새 프론트에 없음 |
| RR2(React로 새로) | 새 프론트 = **React**. 모든 페이지를 고칠 생각이라 React로 짬 |
| RR3(옛 것 그대로·새 것 따로) | **11-30 고침**(처음 = "Vue 남김": Vue 프론트를 남기고 옆에 새 프론트): **지금 supervisor + Vue 프론트는 그대로 두고, 별도의 supervisor + 카드 방식 프론트(React)를 새로 만든다.** 두 쌍이 같은 보드·공유 데이터를 같이 쓰지 않음(DB 따로). worker는 그대로(→ 아래 "RR3 재검토") |
| RR4(보드 유틸 공유) | community `app/board/`를 **복사**해 와서 씀 -> 나중에 두 벌을 토대로 **별도 패키지**로 빼는 것을 생각(지금 아님) |
| RR5(UI 라이브러리) | community처럼 **MUI + `tokens.ts`**. Vuetify·찰떡 입력칸 `Ct*`는 새로 만듦 |
| RR7(새 supervisor = 복사) | **12-01 결정-F(새 supervisor 코드 위치) 확정**: 같은 저장소·같은 Go 모듈에 `cmd/supervisor`(이름 = Claude 제안 `desk`, 사용자 "추천 방식") + 자기 router·DB(`nexus_desk`, 마이그레이션·sqlc 생성 따로). 옛 router를 복사해 보드·공유·인가를 새로 씀. `internal/` 공용 패키지는 더하기만 + 옛 `run.sh` 통과. **다 되면 옛 supervisor를 지움**(사용자 질문 "없애버릴 수 있을까" -> 가능, 아래 "옛 것 지우기") |
| RR6(배율 = 자유 확대·축소) | 결정-B(터미널과 배율) 확정(11-30): community 탁자처럼 어느 배율에서든 조작. 터미널 마우스 좌표만 보정(시험 통과 → `REF-react-rework-board.md` "배율 시험"). 사용자 지적 = 배율은 판 전체를 키우는 것이지 카드 안 배율이 따로 바뀌는 게 아님 |

## RR3 재검토 경위 — 2026-11-30 사용자 제기 -> 같은 날 확정(RR3(옛 것 그대로·새 것 따로))
- 사용자: "백엔드를 크게 손봐야 할 것 같고 지금 grid UI와 차이가 너무 큼. **같이 사용하는 건 포기해야 할 것 같다**"
- Claude 의견 = 동의. 두 프론트가 **같은 보드·공유 데이터를 같이 쓰는 것**은 접는 게 맞음(아래 표). 서버는 worker 통신·터미널·전송·updater·계정은 그대로, **보드·공유·인가 쪽을 새로 씀**(어림 전체의 5분의 1 안팎 + 손님 접근이면 인증이 전 경로에 걸침)

| 주제 | Vue(grid) 방식 | 새 탁자 방식 | 같이 쓰면 |
|---|---|---|---|
| 공유를 거는 곳 | 폴더마다 공유 창 | 공유 구역으로만(구역-4) | Vue가 구역 없는 공유를 만듦 |
| 받는 사람이 보는 곳 | 자기 보드에서 따로 엶 | 주인의 탁자로 옴(구역-2) | 한 공유가 두 방식으로 보임 |
| 카드 상태(경로·자리·닫기) | 사람마다 따로 | 모두에게 같게(구역-12·19) | Vue에서 닫아도 공유가 안 끝남 |
| 배치 | 칼럼 순서 `order` | 자리 `place` + 구역 | 문서 모양 둘을 다 지켜야 함 |
| 카드 종류 | 보기 하나 | 이미지·영상 따로(종류-1) | 서로 모르는 종류 |

- 확정(사용자 "현재 supervisor와 frontend는 그대로 두고 별도의 supervisor와 frontend(카드 방식)를 만드는 거지?") = **Vue 프론트 + 지금 서버는 한 쌍으로 얼려 둠**(지금 test3·집 서버는 그대로 씀) / 새 서버(보드·공유 새로) + React 프론트를 따로 키움(다른 DB) / 다 되면 데이터를 옮기고(지금 공유 -> 공유 구역 = 구역-20, 지금 보드 -> 탁자) 갈아탐. 이러면 결정-A(배치 저장 위치)의 "Vue와 같은 문서" 전제·`viewer` 종류 호환 걱정이 없어짐
- **worker는 그대로 쓸 수 있나**(11-30 사용자 질문, Claude가 코드 확인): 거의 그대로. worker 코드(약 2,400줄)에 보드·공유·권한·계정 낱말이 없음 = worker는 "실행·목록·파일 읽고 쓰기" 명령만 받고 누가 시켰는지는 supervisor가 판정. **한 군데 손볼 수 있음** = 구역-15(방문자는 뿌리 아래에서만): 경로가 뿌리 아래인지는 링크(symlink)를 푼 실제 경로로 봐야 새지 않는데 그 값은 worker만 앎(`dir.go`가 이미 `EvalSymlinks`로 링크 대상을 알려 줌) -> 목록·읽기·실행 요청에 "이 뿌리 밖이면 거절" 인자를 더하는 정도. 통신 규약·보관 프로세스·전송은 안 바뀜
- 아직 안 정한 것 = 결정-F(새 supervisor 코드 위치): Claude 생각 = 같은 저장소·같은 Go 모듈에 `cmd/` 하나 더(이름 미정), `internal/`의 통신·터미널·전송 패키지는 두 supervisor가 같이 씀(같이 쓰는 패키지는 더하기만 하고 옛 시험 `scripts/check/run.sh`가 계속 통과해야 함), DB·마이그레이션은 따로. 옛 router의 process·worker·전송·계정·이메일·updater 처리(약 1만 줄)를 복사할지 공용으로 뺄지는 계획 때
- 같이 고칠 것: `REF-react-rework-plan.md`(결정-A·단계 표 전부 다시 — 서버 설계가 앞 단계로 옴). 한 컴퓨터의 worker는 한 번에 supervisor 하나에만 붙으므로 개발 중엔 새 supervisor용 worker를 따로 띄움

## 옛 것 지우기 (12-01, RR7(새 supervisor = 복사))
| 지울 것 | 남는 것 |
|---|---|
| `cmd/supervisor` · `internal/supervisor/*`(bind·db·mail·store·updstore) · `apps/frontend`(Vue) · sqlc의 옛 PostgreSQL 대상 · 옛 시험 `scripts/check` 중 옛 화면용 | `internal/` 공용(transport·protocol·execute·transfer·subscribe·web·util 등) · `cmd/worker` · `cmd/supervisor` · `apps/frontend-react` |
- **경계 규칙(개발 중 계속 지킴)**: `cmd/supervisor`·`internal/supervisor`는 `cmd/supervisor`·`internal/supervisor/*`를 import하지 않음(필요하면 복사) -> 지울 때 폴더 삭제만으로 끝남. 시험으로 검사(`go list -deps`). 12-01 확인 = 지금 공용 `internal/`은 `internal/supervisor`를 import하지 않음
- 지우기 전 조건: 데이터 옮김(옛 `tile_trees`·공유 -> `boards`·`cards`·`zones`, 구역-20) · 관리·업데이트·계정·이메일·updater 화면과 API까지 옮김 · test3·집 서버가 desk로 갈아탐(worker는 desk에 붙임)
- 지운 뒤 `cmd/supervisor`를 `cmd/supervisor`로 이름 바꿀지는 그때 정함

## 전제 (Claude 제안, 사용자 반대 없음)
- Nexus는 **정적 파일 방식 유지**: supervisor가 `web/`을 내보냄·집 서버 업데이트도 `web`만 교체 -> community의 Node SSR은 안 가져옴, React + Vite 정적 빌드
- 옮길 때 vault 버그 기록(`REF-term-ime`·`REF-term-touch`·`REF-mobile-viewport` 등 재발 방지 항목)을 타일마다 확인 목록으로 씀

## 조사값 (2026-11-30)
| 대상 | 값 |
|---|---|
| community `app/board/core/` | 9개 파일 약 1,000줄, React 안 씀(카메라·제스처·배치·격자·움직임) |
| community `app/board/view/` | 약 2,600줄 React + MUI(`Board.tsx` 1,218 · `Press.tsx` 551 · `BoardWindow.tsx` 320 · `Edges.tsx` 209) |
| Nexus 프론트 | `.vue` 114개 13,131줄 + `.ts` 133개 11,401줄. Vue를 안 쓰는 `.ts` = 56개 3,215줄. `feature/node` 10,058줄이 가장 큼 |
| Nexus 서버 | 타일 배치 = 순서(칼럼 흐름) 저장 -> 카드마다 x·y·폭·높이 저장으로 바꿔야 함 |

## 어려운 곳 (미결)
- ~~터미널 확대·축소~~ -> RR6(배율 = 자유 확대·축소)로 풀림(흐림 없음, 마우스 좌표 보정)
- 모바일 키보드: "열린 동안 배치 영역 높이 고정" 규칙을 카메라 방식에 맞게 다시 정함
- 페이지 전제 기능: 페이지 점·미니맵·Ctrl+Alt+숫자·`?focus` 주소를 카메라 위치 기준으로 다시 정의

## 문서 지도 (12-03 MEMORY에서 옮김 — MEMORY 10k 넘어서)
- 지금 supervisor + Vue 프론트는 그대로 두고 **별도 supervisor + 카드 방식 React 프론트**를 새로 만듦(데이터 따로, worker는 그대로), community 보드 유틸 복사, 요구 = `-wants`, 시안 = `-mock` → `REF-react-rework.md`(결정) · `-plan`(계획) · `-board`(community 보드 제약) · `-inventory`(옮길 것) · `-server`·`-server-rules`(서버 로직, 12-01~) · `-front`(React 프론트 구현 지도·함정, 12-01) · `-desk`(desk 서버 구현 지도·꺼 둔 것·개발 실행, 12-01) · `-s1`(S1(탁자 저장) 약속 = 표·카드 JSON·API 경로·잠금 순서, 12-01 확정·구현) · `-s2`(S2(프로세스 카드) 약속 = 실행·닫기·종료·정리, 12-01 확정·구현) · `-s3`(S3(카드로 판정) 약속 = 구역·사람·판정·방문자, 12-01 확정, 링크 거절은 아직) · `-s3-build`(S3 구현 표·시험 결과·구현 순서, 12-02 `-s3`에서 뗌) · `-f3`(F3(터미널 카드) 약속 = 스토어·화면·머리 띠·복사-1·휠-1·단축키-1, 12-02 확정) · `-f3-build`(F3 구현 표·정한 것·고친 것·시험, 12-02) · `-f4`(F4(폴더·장비·이미지·영상 카드) 약속·물음 F4-Q1~Q6) · `-f4-build`(F4-1(공용 바탕) 구현·칸 셋 결과·공용 고침·vite 빈 파일 함정, 12-02) · `-f4-test`(F4-6(시험) `f4-cards.mjs` 격리 환경·결과·찾은 것 시험-F4-1~4, 12-02) · `-s4`(S4(구역·방문자) 약속 = 초대-1(손님 = users 행)~초대-7(누가 와 있나)·API·물음 S4-Q1~Q4, 12-02) · `-s4-build`(S4-1(링크 거절) 구현·시험·남은 것, 12-02) · `-f5`(F5(구역·방문자 화면) 요청·시안·결정·구현 계획·S5(서버 보강) 약속, 12-03) · `-f5-build`(F5 구현 지도·동작 메모·확인·찾은 것, 12-03) · `-f6`(F6(모바일 키보드) 코드 상태·계획 F6-1~7·물음과 답·구현, 12-03) · `-f6-test`(F6 시험 파일·결과·찾은 것 시험-F6-1~6·고침, 12-03) · `-f7`(F7(관리·업데이트·계정 화면) 물음과 답·옛 구조·계획, 12-03) · `-f7-7`(F7-7(설정·계정 창 보강) 조율·구현·시험, 12-04) · `-m`(M(옮기고 갈아타기·옛 것 지우기) 단계 M-0~M-5·M-1(옮김 규칙)·M-2(옮김 도구 `cmd/deskmove`)·빌드 스크립트·test3 절차, 12-04) · `-m-home`(M-3b(집 서버 묶음) `build/home-update/261204-desk` 단계 표·순서 근거·리허설, 12-04) · `-m-survey`(M-0(조사) 결과 = test3·집 서버 DB에 든 것·기능 차이, 12-04) · `-theme`(테마 밝게·어둡게 = 약속·색 값·구현·조정, 12-04)

## 관련 문서
- `REF-react-rework-board.md` — community 보드 유틸 조사(복사 범위·배율·입력 규칙·위험 R1~R7)
- `REF-react-rework-inventory.md` — Nexus 프론트·서버 조사(타일 종류·배치 층·저장·조심해서 옮길 것)
- `REF-react-rework-wants.md` — 사용자가 구현하고 싶은 것(원함-1(공유 구역)~, 듣는 중)
- `REF-react-rework-mock.md` — 시안(1차 = 가·나·다 링크, 시안에 넣은 동작, Claude가 더 넣은 것)
- `REF-react-rework-server.md` — 서버 로직 정할 것 표 서버-1(저장 단위)~서버-6(실시간 알림 범위) + 저장(카드마다 행·섞음), 12-01~
- `REF-react-rework-server-rules.md` — 서버 동작 규칙(카드 넣기·프로세스 카드 각자 닫음·카드로 공유 판정·알림)
- `REF-react-rework-plan.md` — 계획 초안(먼저 정할 것 결정-A·B·C, 단계-0~9, 빠른 진행안)

## 다음
- 순서(사용자) = 정할 것 -> 시안 몇 개 -> 진행. 지금 = 시안 단계(1차 채택 = 시안 가 + 짧은 꺾쇠). 다음 할 것·답 대기 목록 = `CURRENT.md`
- 파트 이름 = "React 탁자 프론트"(가칭, 사용자 확인 전)

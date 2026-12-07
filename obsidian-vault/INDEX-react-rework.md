# INDEX — React 탁자 프론트 (마감)

> 2026-12-04 밤 파트 마감(M-5까지, master `3e7df26`, 태그 `desk-261204`) 뒤 MEMORY가 9.7k자에 닿아 접음. **세션 시작 시 읽지 않는다.** REF/history 파일은 옮기지 않았다(링크 보존). → `MEMORY.md` · `HISTORY.md` · `BACKLOG.md`
> **이 파트의 REF가 지금 코드(`cmd/supervisor` + `apps/frontend-react`)의 설계 문서다.** 서버·화면을 고칠 때는 여기서 고른다. 문서마다 무엇이 있는지 = `REF-react-rework.md` "문서 지도"

## 파트 요약
11-30 방향(RR1(카드 방식 뜻) ~ RR7(새 supervisor = 복사)) -> 요구(원함-1~4)·시안 가 -> 12-01 서버 로직(서버-1~6)·계획 -> S0~S5(desk 서버) + F0~F7(React 화면) -> 12-04 M(옮기고 갈아타기): 옮김 도구 `cmd/deskmove`, test3 갈아탐(11:33), 집 서버 갈아탐(배포 15, 21:23), M-5(옛 supervisor·Vue·옛 시험 지움). 커밋 `7beb64c`(F5) · `a4c0eef`(F6) · `1a39c1e`(F7) · `8c92139`·`a393224`(M) · 머지 `509891e` · M-5 `ebcd150` · 머지 `3e7df26`
- 다른 파트에서도 지킬 것은 MEMORY에 남김: 8013·systemd 서비스·기존 worker를 끄지 않음 · 개발 실행 = `go run ./cmd/supervisor -env dev.env` · 집 서버도 desk(같은 묶음 `261204-desk` 다시 배포 금지)
- 남은 것 = `BACKLOG.md` "파트(React 탁자 프론트)에서 미룬 것"(갈아탄 뒤 정리 · 새 worker 배포 · 찾음-E · 로그 평문 비밀값 · 탁자 알림 등)

## REF / history 목록
| 묶음 | REF | history |
|---|---|---|
| 방향·요구·시안·계획 | `REF-react-rework.md`(결정·문서 지도·옛 것 지우기) · `-wants` · `-mock` · `-plan` · `-board`(community 보드 유틸) · `-inventory` | `history/react-rework.md` |
| 서버 로직·desk 서버 | `-server` · `-server-rules` · `-desk` · `-s1` · `-s2` · `-s3` · `-s3-build` · `-s4` · `-s4-build` | `history/react-rework-build.md` |
| 화면 뼈대·카드 | `-front` · `-f3` · `-f3-build` · `-f4` · `-f4-build` · `-f4-test` · `-f5` · `-f5-build` · `-f6` · `-f6-test` | `history/react-rework-build.md`(F0~F2) · `history/react-rework-cards.md` |
| 관리 탁자 | `-f7` · `-f7-7` | `history/react-rework-admin.md` |
| 옮기고 갈아타기 | `-m` · `-m-survey` · `-m-home` · `-m-apply` · `-theme` | `history/react-rework-m.md` |

## MEMORY 인덱스 줄 · HISTORY 색인 행 (원문)
- MEMORY: - **React 탁자 프론트(진행 중, 11-30~)**: 지금 supervisor + Vue 프론트는 그대로 두고 **별도 supervisor(`cmd/supervisor`) + 카드 방식 React 프론트**(데이터 따로, worker는 그대로) → `REF-react-rework.md`(결정 RR1~RR7) · **문서 지도(REF 파일마다 무엇이 있나) = `REF-react-rework.md` "문서 지도"** · F7까지 끝·커밋(12-04 `1a39c1e`), 지금 = M(옮기고 갈아타기) `-m`(12-04 test3 갈아탐, 옮김 = 복사만 `cmd/deskmove`) · `-m-home`(집 서버 묶음·적용 남음) · `-m-survey` · `-theme`(테마·로고), 남은 것 = M · 앞 단계 `-f5`·`-f5-build` · 타입 검사는 `-p tsconfig.app.json` · 계획 = `-plan`
- MEMORY: - **진행 중 파트**: React 탁자 프론트(11-30~, 위 줄) / 마감 파트 목록·최근 순서 = `HISTORY.md` "마감 파트"(11월 마감 7개 = 보드 닫기·소켓 재연결·설정 두 겹·칼럼 흐름·계정·이메일·메일 인증번호, 12-01 INDEX로 접음)
- HISTORY: | `history/react-rework.md` | React 탁자 프론트(11-30 신설, 진행 중) ↔ `REF-react-rework.md` | 11-30 방향 확정(RR1(카드 방식 뜻) ~ RR6(배율 = 자유 확대·축소)) · RR3 고침(별도 supervisor + React) · 요구 원함-1(공유 구역) ~ 원함-4(카드 약속) · 1차 시안 3벌 -> 시안 가 + 짧은 꺾쇠 채택 · 12-01 서버 로직 확정(`-server`·`-server-rules`) · RR7(새 supervisor = 복사) · 계획(`-plan`) |
- HISTORY: | `history/react-rework-build.md` | React 탁자 프론트 구현 이력(12-01 신설) ↔ `REF-react-rework-desk.md`·`-front`·`-s1`·`-s2`·`-s3`·`-s3-build` | 12-01 S0(desk 뼈대)·F0(프론트 뼈대)·F1(공통 기반)·S1(탁자 저장)·S2(프로세스 카드) 끝·S3(카드로 판정) 구현·시험(시험-1 ~ 시험-4 고침)·잠금 순서 고침 · 12-02 F2 시험 157/157 · 재부팅 · F3(터미널 카드) 조사(복사-1 원인)·구현·사용자 손 확인·시험-F3-1(쉬었다가 끌면 드래그가 안 됨) |
- HISTORY: | `history/react-rework-cards.md` | React 탁자 프론트 카드 구현 이력(12-02 `-build`에서 나눔) ↔ `REF-react-rework-f3`·`-f3-build`·`-f4`·`-f4-build`·`-f4-test`·`-f5`·`-f5-build`·`-f6`·`-f6-test` | 12-02 F2 끝·F3(터미널 카드)·F4(폴더·장비·이미지·영상 카드) · 12-03 S5(서버 보강)·F5(구역·방문자 화면) 조율·구현·시험·구역 카메라·마감 커밋 · 밤 주소창 막대 실험 -> 전체 화면 버튼(↔ `REF-mobile-viewport` 8절) · 12-03 밤 F6(모바일 키보드) 끝 |
- HISTORY: | `history/react-rework-admin.md` | React 탁자 프론트 관리 탁자 이력(12-03 밤 `-cards`에서 나눔) ↔ `REF-react-rework-f7`·`-f7-7` | 12-04 F7-7(설정·계정 창 보강) 구현·시험·고침 · 12-03 밤 F7(관리·업데이트·계정 화면) 조율·틀·카드 셋·시험 448/448 |
- HISTORY: | `history/react-rework-m.md` | React 탁자 프론트 M(옮기고 갈아타기·옛 것 지우기) 이력(12-04 신설) ↔ `REF-react-rework-m.md`·`-m-survey`·`-m-home`·`-m-apply`(집 서버 적용 기록)·`-theme` | 12-04 F7 마감 커밋 `1a39c1e` · M-0(조사) · 테마·로고 · M-1 규칙 · M-2(옮김 도구) · **test3 갈아탐(11:33)** · 집 서버 묶음·미리 보기 `CHECK OK` · 리허설 중 |

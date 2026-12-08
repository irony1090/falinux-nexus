# CURRENT

## 세션 시작 시 먼저 할 것 (12-07 밤 — 다음 = 웹 푸시 알림 조율)
1. **(12-08 보류 중 — 사용자가 끼어든 급한 작업이 끝나고 다시 꺼내면)** **웹 푸시 알림 조율을 이어서 한다**(사용자 12-07 밤 "정리가 다 된 듯하니 원래 진행하기로 했던 웹 푸시 쪽을 다시 해 볼 생각"). 사용자가 진행 전 질문을 하는 중이었음 — 첫 질문 "무조건 크롬에서만 알림이 오나?"는 답함(아래 "하던 일"). **추가 질문이 있는지 먼저 묻고**, 없으면 12-06 정리(`REF-user-env.md` "배경"·"웹 푸시 메모")를 되짚는 표 + 열린 질문 N1(명령 끝 판정)·N2(받는 사람 범위)·N4(눌렀을 때)를 다시 묻는다. 코드는 조율이 끝나고 "진행" 뒤에
2. 웹 푸시는 새 설계(서비스 워커·VAPID·구독 테이블 마이그레이션·토큰 = 되돌리기 어려운 데이터 모양) = **최상 → 계획 표를 보이기 전에 Fable 전환 요청**(전역 CLAUDE.md "Fable이 필요한 상황이면 내가 먼저 요청")
3. 12-07 저녁까지 끝낸 것(마감·배포·작업P·push `60022b0`) 원문 → `history/current-archive-13.md` "12-07 밤 내려보냄"

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| N1(명령 끝 판정) | "명령이 끝난 것을 무엇으로 알까요? ① AI(Claude Code Stop 훅 등)가 API를 불러 알림 ② shell 프로세스 종료를 worker가 감지" | 12-06 웹 푸시 조사 때 물음. ①이면 API + 토큰 + 훅 예시만, ②면 worker·프로토콜까지 손댐 | ① 추천(AI가 언제 끝났는지 제일 잘 앎), ②는 나중 | `BACKLOG.md`에서 옮긴 줄(아래 "하던 일") · `REF-user-env.md` "배경" |
| N2(받는 사람 범위) | "알림을 누구에게 보낼 수 있게 할까요? 기본 = 토큰 주인 본인 / 다른 회원에게도" | 다른 회원이면 권한 판정(공유 관계)·스팸 막기가 필요해 범위가 커짐 | 기본 토큰 주인 본인, 다른 회원은 나중 추천 | 같은 곳 |
| N4(눌렀을 때) | "알림을 누르면 어디로 갈까요?" | 서비스 워커 notificationclick 동작·API 본문에 링크 칸이 필요한지가 정해짐 | 보낼 때 링크를 같이 받음, shell에서 보낸 것은 그 터미널 카드로 추천 | 같은 곳 |
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 12-07 사용자 "추천대로"(측정 뒤 정함). 측정 결과 이름표 래스터는 작아 깜빡임과 무관 = 취향 문제. 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

## 하던 일 / 다음 한 걸음 (12-07 밤)
- **웹 푸시 알림(BACKLOG에서 올림, 12-07 밤 조율 시작 전)**: 원래 줄 = "받을 사람·내용 자유 API + 사용자 토큰 관리(GitHub 개인 토큰 방식, 값은 만들 때 한 번만, 해시 저장) + `NEXUS_NOTIFY_URL` 자동 주입(작업C 프리셋과 같은 shell 환경 주입 자리) + 서비스 워커·VAPID(env 추가)·구독 테이블(마이그레이션) + Claude Code Stop 훅 예시. 알림함(목록 저장)은 나중 추천. 아이폰 = 홈 화면 설치 필요(manifest)" → `REF-user-env.md` "배경"·"웹 푸시 메모"
  - 사용자 질문 "무조건 크롬에서만 알림이 오나?" -> 답함: 아니오, 표준(Push API + VAPID). PC Chrome·Edge·Firefox·Opera(브라우저가 백그라운드로라도 켜져 있어야), Mac Safari(macOS 13+), 안드로이드(닫아도 받음), 아이폰·아이패드 = iOS 16.4+ **홈 화면 앱으로 추가해야**, Brave = 설정 켜야. 구독은 브라우저·기기마다 따로 -> **구독 테이블 = 사용자 1 : 구독 N**
  - 12-07 밤 이어서 물음: 네이티브처럼 기기 키 방식인가(예, endpoint+키 2개) · 같은 Edge 프로필이면 기기가 달라도 하나인가(아니오) · 같은 기기에서 A·B 번갈아 로그인 -> **N5(구독 주인) = ③ 로그인 세션에 묶음으로 정함** → `REF-user-env.md` "웹 푸시 메모"
  - **12-08 보류**: 사용자 "지금 필요한 작업이 생겨서 그거부터 해결하고 뒤에 이어 가자". 보류 직전 = 토큰(Nexus API 열쇠)·VAPID(서버가 푸시 서버에 신원 증명, RFC 8292) 설명 끝, **N2(받는 사람 범위)를 R1(본인만)·R2(본인 + 기기 고르기)·R3(공유 관계)·R4(아무 회원) 단계로 다시 물은 상태**(추천 R1 + API 본문에 받는 사람 칸은 미리), N1(명령 끝 판정)·N4(눌렀을 때)도 답 대기 → 다시 꺼내면 이 셋부터

## 운영 상태 (12-07 밤 확인)
- 지금 코드 = `apps/core`(`cmd/supervisor` · `cmd/worker` · `cmd/updater` · `cmd/deskmove`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [supervisor worker frontend-react updater deskmove] [--os windows]`(대상 생략 = supervisor worker frontend-react) → `REF-build-scripts.md` · 다음 빌드 때 태그 바꿀 것 = `cmd/supervisor/env` `SUPERVISOR-SPOTS-261207` · `cmd/worker/env` `WORKER-SPOTS-261207`
- **지금 떠 있는 것**: test3 8013 = `nexus-desk` 서비스(DB `nexus_build_desk`, 빌드 **`build/261207-spots` = master `161141a`, 12-07 17:04 교체**, goose v8) · 옛 `nexus-supervisor` = disabled·꺼짐(DB `nexus_build`·`CURR/supervisor` -> `261124-pin` 되돌리기용 보관, 이름 바꾸기 파트 SQ1(옛 supervisor) 때 정함) · `nexus-worker`(이 PC) = `261207-spots/worker`(12-07 17:04 재시작), 집 서버 `wss://nexus.irony1090.app`에 붙음 · **보관 터미널 3개가 `261207-pinchrel/worker`로 돎(지우지 말 것)** · 집 서버 = desk **`261207-spots` 묶음(12-07 저녁 배포 끝)** · 개발 desk 8022 · test1 vite 8011(로그 scratchpad `dev/vite-8011.log`). **`build/` = 12-07 17:0x 정리**: 남김 `261207-spots`·`261207-pinchrel`·`261206-pinch`(각 -win·home-update 묶음) + `261124-pin`(_win, 옛 supervisor 되돌리기), 지움 = userenv·rootdev·camfont·gesture·261204-desk(+_win·-b·-c), 지우기 전 `/proc/*/exe` 확인(쓰는 것 없음). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- 개발 supervisor 8022 = **12-07 17:19 `cmd/supervisor`에서 다시 띄움**(작업P 폴더 이동, 로그 `cmd/supervisor/log/desk.log`), 개발 worker는 안 붙어 있음(터미널 확인 때 `cmd/worker`에서 `go run . -env desk.env`, 시험 칸이 쓸 땐 직접 띄우고 끔). 8022 재시작 = PID로 `supervisor`와 부모 `go` 끄고 `cmd/supervisor`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/desk.log`
- **git**: **평소 = 파트 브랜치 -> dev(`--no-ff`), push = dev만. master = 배포할 최종 빌드가 완성됐을 때만 dev 머지 + 태그**(12-07 밤 사용자, MEMORY "git 브랜치"). 로컬 `dev` = 12-07 밤 만듦(origin/dev 추적), 로컬 master = origin/master `60022b0`로 되돌림. GitHub master = `60022b0`(그 전 규칙대로 섞여 있음·그대로 둠) · GitHub dev = `abf5f62`(12-07 밤 push). 태그 `desk-261204`(= `3e7df26`) · **`desk-261207-spots`(= `161141a`, 지금 test3·집 서버 빌드, 12-07 밤 붙여 push)**. 다음 태그부터 이름 = `supervisor-…`(작업P 뒤 빌드). 원격 = ssh + `id_irony1090`(저장소 `core.sshCommand`, 메모리 `git_remote_push`). 푸시는 요청 때만 · 커밋 제외 = `apps/core/cmd/irony/`(사용자 스크래치)·`cmd/worker/test.env`·user vault
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/desk/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음 · 마이그레이션 번호는 착수 때 실제 다음 번호로
- **herdr 칸**: w7:p9 = 시험 칸(12-07 오후 작업O 시험, Sonnet xhigh, 쉬는 중) · w7:p7·p8은 닫힘. 옛 w7:p6 없음. 다시 쓰기 전 free space 확인 또는 `/exit` 뒤 새로 켬(지시문 파일 경로를 프롬프트로)
- 고치지 않고 모아 둔 것: vite 화면 JS 1.5MB 경고 · `dbTail`은 잘못된 바이트가 많으면 4096바이트를 조금 넘을 수 있음(`text` 칸이라 무해)
- **외부 접속**: test1 = https://test1.falinux.com(8011 vite) · test3 = 8013 · 8012 = 12-07 밤 비어 있음(옛 test2 개발 supervisor 자리, 지금 개발 supervisor = 127.0.0.1:8022) → `REF-external-access.md`
- **API 키가 든 파일(남에게 넘기지 말 것)**: `build/supervisor.env.bak-261123`(chmod 600) · `build/worker-261123.log`(평문 줄)
- 남은 흔적(정리 여부 사용자 미정): DB `nexus_keep`·`nexus_fv_tmp`·`nexus_member_tmp`·`nexus_api_tmp`·`nexus_td_tmp`·`nexus_vv_tmp` · `nexus_build`의 `smoke…` 계정 2개 · 확인용 노드 irony `test` 등 · VM `nexus-win`(시험할 때만 켬, → `REF-windows-vm.md`)
- 열린 것(사용자가 꺼낼 때만): test3 `swap.sh` 고칠지 → `REF-test3-service.md` · 집 서버 Caddy `atcha.irony1090.app` -> `localhost:8012`(Nexus 아님, 뒤 서버 없음) → `REF-home-direct.md` "도메인 추가 절차"
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만)
- 옛 줄 원문: 12-07 밤 내린 11-02 운영 상태·옛 포인터·Vue 시절 유지 사항 → `history/current-archive-14.md` / 그 전 → `INDEX-current-archive.md`

## 현재 날짜
2026-12-07

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

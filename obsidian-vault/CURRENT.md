# CURRENT

## 세션 시작 시 먼저 할 것 (12-14 밤 — NJ·SG 마감, **`261214-guide` 빌드 끝 · master 태그 `supervisor-261214-guide` · dev·master·태그 push**. 지금 브랜치 = dev. 배포 상태: test3·집 서버 = `261214-pushkey`. 모델 = Opus)
1. **배포 끝(12-14 밤)**: 집 서버 `261214-guide` 사용자 배포 끝 · Claude curl 확인(`index-Cd142dGI.js`, API 401) · **test3 교체 끝(22:28, `261214-guide`, DB v13)** — 보관 터미널 6개는 `261212-stretch/worker`로 돎(그 폴더 지우지 말 것) → `REF-home-deploy-updater.md` "12-14 밤". 마이그레이션 있음(v11 -> v13)
2. **PK(송신 키 이름 `NEXUS_PUSH_KEY`·PK-B1 키 상자 Esc) 마감(12-14 23시)** — `ee4ba16` → dev `1d30d8e` → master `b7dbe4c` 태그 `supervisor-261214-pushkey`, 빌드 `261214-pushkey`(linux·-win) · **집 서버 배포 끝(사용자, Claude curl 확인) · dev·master·태그 push 끝** · test3 교체 끝(23시대) · 사용자 집 서버 프리셋 `PUSH_KEY` -> `NEXUS_PUSH_KEY`로 바꿈(이 세션은 옛 터미널이라 아직 `PUSH_KEY`, 규칙 대체 방법이 둘 다 받음) · `user/site-pages/push.md` 원고에 AI 절(키 `curl -K -`·본문 파일) + "안 될 때" 옛 `PUSH_KEY` 줄 추가함 → 사용자가 집 서버에 올림, Claude 확인 = `/page/guide`·`/page/push` 둘 다 원고와 같음(23시대) → `REF-home-deploy-updater.md` "12-14 밤(23시)". 전역 푸시 규칙 = `NEXUS_SERVICE_GUIDE` 안내 읽기로 바꿈(CLAUDE.md·두 프로젝트 메모리)
3. 12-14 밤 마감: NJ(알림 눌러 카드로, `9f61051`) → `REF-push-jump.md` · SG(서비스 안내, `0318c39`: `NEXUS_SERVICE_GUIDE` = 공개 `/page/guide`, 기능별 안내는 그 md에 링크) → `REF-public-page.md` "SG" · 8022 개발 서버 22:13 NJ·SG 코드로 다시 켬
- 12-14 한 것: 파트 1(PP·AL·AU·NX·AR, `ef79c84`) · GE(전역 환경 변수)·AF(접으면 따라옴)·AM(관리 탁자 모드)·MB1(메뉴 클릭 샘) → `REF-global-env.md` · H2(터미널 WebGL) 마감 → `INDEX-term-webgl.md`
- **개발 서버 켜 둠(12-14 17:20, 오늘 09:52 재부팅 뒤)**: 8022 개발 supervisor(이 브랜치 코드, 개발 DB goose **v13**)·개발 worker·8011 test1 vite. 사용자가 https://test1.falinux.com/admin 으로 직접 봄. 다시 켤 땐 `CLAUDE*`·`HERDR_*`·`NEXUS_PUSH_URL`·`PUSH_KEY`를 빼고(아래 "운영 상태" 방법). 코드를 고치면 vite는 바로, supervisor(Go)는 다시 켜야 반영
- 확인 스크립트(돌릴 때 **`env -u NEXUS_PUSH_URL -u PUSH_KEY -u CLAUDECODE`**, 시험 포트 5051·5062): `~/.cache/nexus-claude/ct/smoke/` `ge-smoke.mjs`(GE 서버·셸 순서) · `ge-shot.mjs`(GE 화면 흐름) · `ge-zoom.mjs`(100% 모습) · `ar-shot.mjs`(AR) · `pp-smoke.mjs` · `al-shot.mjs`
- **하지 말 것**: 시험 칸이 headless 도는 동안 `src`·시험 스크립트 고치기 · `npx prettier --write` · goldmark `WithUnsafe` · 사용자 성능 기록 `obsidian-vault/성능/*`·`apps/core/cmd/worker/log/` 커밋(`git add obsidian-vault -- ':!obsidian-vault/성능'`)
- 시안: GE https://claude.ai/artifact/JLKeUYLPifV58im1yA3Xft(로컬 `~/.cache/nexus-claude/ct/ge-mockup/`) · PP https://claude.ai/artifact/BUcw5ptQtYtougkuwQj3z1
- 웹 푸시 보내기(전역 CLAUDE.md 규칙, **12-14 밤 바뀜**): env `NEXUS_SERVICE_GUIDE`가 있으면 그 안내(`.md`)를 읽고 따름, 없으면 `NEXUS_PUSH_URL` + `NEXUS_PUSH_KEY`(없으면 `PUSH_KEY`). 키는 늘 `printf 'header = ...' | curl -K -`(인자에 안 냄). 지금 이 세션 = 옛 터미널이라 대체 방법(`PUSH_KEY`)
- 교훈(12-12, 메모리 `feedback_check_current_ui`): **지금 화면 동작은 `REF-react-rework-*`와 코드로 확인**
- herdr 칸: 내 세션 `w7:pE` · 옛 시험 칸 `w7:pH`(`pp2`, 입력줄에 사용자가 쓴 안 보낸 초안 "…고쳐줘"가 남아 있음 — 이미 고친 일, 건드리지 않음) · 칸 `w7:pJ`(`am2` AM 시험 끝, 다시 쓰기 전 `/context` 70% 확인 또는 `/exit` 뒤 새로). AM 확인 스크립트 = `~/.cache/nexus-claude/ct/smoke/am-shot.mjs`

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 취향 문제, 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

## 고치지 않고 모아 둔 문제
| 번호(이름) | 내용 | 고칠 곳 |
|---|---|---|
| GB3(폭 360 이동 모드 알약) | `f6-gesture` GB3: 오른쪽 틈 -6px(알약이 6px 넘침). FL이 바꾼 코드가 아님, 원인·언제부터인지 미확인 | `CameraTools.tsx` `CamPill` — 먼저 dev에서도 실패하는지 볼 것 |
- 시험에서 나와 고친 것(12-10, FL-B1~B3·FL-C1~C4) = 모두 커밋·배포 끝 → `REF-fling.md`·`REF-fling-area.md` "시험에서 나온 것"
- `f5-overlap` 두 손가락 이동 1건 = BACKLOG의 낡은 시험(그대로) · `f6-gesture` I 묶음(가장자리 카메라 밀기)은 흔들림(12-10 부하 7~13일 때 실패 항목이 매번 바뀜 · **12-11 부하 1~2에서도 I1 한 번 실패, 다시 돌리면 37/37** — 부하만의 문제가 아닐 수 있음, 원인 미확인)

## 하던 일 / 다음 한 걸음 (12-12 밤 — 12-12에 끝난 KC·V1 줄은 `history/current-archive-15.md` 끝으로 내림)
| 번호(이름) | 내용 | 상태 | 문서 |
|---|---|---|---|
| GE(전역 환경 변수) + AF·AM → NJ(알림 눌러 카드로) | 파트 1(PP·AL·AU·NX·AR)은 12-14 마감(`ef79c84`). 지금 GE 파트 + 관리 탁자 손질 AF·AM, 그 뒤 NJ | **GE·AF·AM 구현 끝(커밋 전), f7 칸 시험 중** → 위 "먼저 할 것" | `REF-global-env.md` ↔ `history/global-env.md` · `REF-push-jump.md` |
| 발열 | 계속 고치는 터미널을 다시 그리는 비용 | 조사만, 사용자가 꺼낼 때 | `REF-rest-flicker.md` "발열 조사" |
- **어기면 안 되는 것**:
  - 웹 푸시: 구독 endpoint 호스트 목록(SSRF 막기) 유지 · 구독 행 `session_id` CASCADE · 송신 키는 해시만 · 푸시 로그엔 호스트만 · 서비스 워커에 fetch 핸들러 넣지 않음 · VAPID 키는 git에 안 넣음(`dev.env`는 git에 있음), 한 번 만들면 안 바꿈
  - 간이 이동: `setDeskMode`의 포커스 해제는 (기본·간이) -> (이동·선택)일 때만(QM-A) · `stepDir`는 `watchModeKeys` effect 의존 — 바뀌지 않게(순서 의존)
  - FL(던져 맞추기)·CT(카드 터치)·ZM1·GT1(마감 12-12): 코드를 다시 건드리면 → `INDEX-desk-1211.md` "어기면 안 되는 것" 원문 · 각 REF "지킬 것"
  - H2(터미널 WebGL 그리기, 마감): 터미널 그리기 코드를 다시 건드리면 → `INDEX-term-webgl.md` 원문 · `REF-term-webgl.md`
  - 측정 때: e2e 묶음은 같은 포트(5051·5062)라 동시에 둘 못 돌림 · 사용자 PC에 부하를 거는 일(e2e·headless)은 알리고, 끄라면 바로 끔(12-11 "지금 느려")
  - 용어: "이동 모드" = 카메라 모드 + 위치 판(Alt 길게·두 번) · "간이 이동 모드" = Alt 누른 채 또는 [이동] 길게 누름(판 없음) · "포커스" = 고른 카드 푸른 테두리. 해석 확인 질문에 답이 없으면 다시 묻는다
  - 코드 수정은 명시 승인 뒤에만 · 시험 문제는 모아 보고 + 고칠 모델 물음 · 시험 칸이 headless를 돌리는 동안 `src`·시험 스크립트를 고치지 않음
  - `keyHold.ts` 순서 의존 → `REF-move-mode.md` "순서 의존" · 보드 세 층 will-change = 기기로만 → `REF-rest-flicker.md`
  - 폰 확인 부탁 전 test1(8011)이 새 코드를 내주는지 curl 확인 · 타입 검사는 `npm run typecheck`(`tsc -b`)
- 감각 숫자(사용자가 바꾸자고 하면): 두 손가락 크기 조절 가속 `gesture.ts` `SIZE_V_SLOW` 0.3·`SIZE_V_FAST` 1.2·`SIZE_GAIN_MAX` 2 · 휠 `gesture.ts` `SLOW_LOG`·`FAST_LOG`·`V_SLOW`·`V_FAST` · `DECIDE_PX`(16) · `AREA_AXIS` 35° · 두 번 누름 `keyHold.ts` `TAP_GAP_MS` 350 · 길게 0.8초 · 간이 이동 `quickPad.ts` `QUICK_HOLD_MS` 400·`QUICK_DRAG_PX` 16
- **12-14 17:20 다시 켬(오늘 09:52 재부팅으로 꺼져 있었음)**: 8022 개발 supervisor(`feat/global-env` 코드, **개발 DB goose v13**)·개발 worker·8011 test1 vite — 셋 다 `CLAUDE*`·`HERDR_*`·`NEXUS_PUSH_URL`·`PUSH_KEY` 빼고 켬. 사용자가 https://test1.falinux.com 으로 GE 직접 확인 중
- 개발 환경(12-11 10:1x 재부팅 뒤 다시 켬): 8022 개발 supervisor(`dev.env`, **VAPID 개발 키 없이** = 개발 푸시 꺼짐, 푸시 확인할 땐 `( . ~/.config/nexus/vapid-dev.env; ... go run . -env dev.env )`로 다시, 개발 DB goose v11) · 개발 worker(`-env local.env`, 로그 `cmd/worker/log/worker-dev.log`) · 8011 test1 vite(NL3·TR2·NL4·T-NL3a·T-TR2a 코드가 나감, 사용자 폰 확인 "동작 맘에든다") · 8021 vite는 안 켬 · 12:53 GT1-b 코드로 8022 다시 켬
- 공유 구역 크기 조절 뒤 칸 수 안 바뀜(12-08 신고) = 덮어둠 → `BACKLOG.md` ZQ1

## 운영 상태 (12-09 확인)
- 지금 코드 = `apps/core`(`cmd/supervisor` · `cmd/worker` · `cmd/updater`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [supervisor worker frontend-react updater] [--os windows]`(대상 생략 = supervisor worker frontend-react) → `REF-build-scripts.md` · 지금 태그 줄 = `SUPERVISOR-PUSHKEY-261214` · `WORKER-PUSHKEY-261214`(12-14 23시 `261214-pushkey` 빌드, 다음 빌드 때 바꿀 것)
- **지금 떠 있는 것**: test3 8013 = **`nexus-supervisor` 서비스**(`build/supervisor.env`, DB `nexus_build_supervisor`, 빌드 **`build/261212-stretch` = master 태그 `supervisor-261212-stretch`(push 전), 12-12 23:23 교체**, goose v11) · `nexus-worker`(이 PC) = `261212-stretch/worker`, 집 서버 `wss://nexus.irony1090.app`에 붙음 · 보관 터미널 = 12-14 밤 확인 때 `261210-fling`을 쓰는 프로세스 0(재부팅으로 끝남) → 그 폴더 지움 · 집 서버 = **`261212-stretch` 묶음(12-12 밤 사용자 배포, 공개 해시 확인)** · 개발 supervisor 8022(12-11 12:53 GT1 코드로 다시 켬) · 개발 worker(`-env local.env`) · test1 vite 8011. **`build/`** = `261214-pushkey`·`261214-guide`·`261212-stretch`(각 linux·-win·home-update, `261212-stretch`는 보관 터미널이 씀 = 지우지 말 것). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- 8022 다시 켜는 법 = PID로 `supervisor`와 부모 `go` 끄고(`/proc/<pid>/cwd`가 `cmd/supervisor`인지 확인) `cmd/supervisor`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/supervisor.log` · 개발 worker = `cmd/worker`에서 `go run . -env local.env`(8022가 다시 켜지면 스스로 다시 붙음) · 그 전 기록 = `history/current-archive-15.md`
- **git**: **평소 = 파트 브랜치 -> dev(`--no-ff`), push = dev만. master = 배포할 최종 빌드가 완성됐을 때만 dev 머지 + 태그**(MEMORY "git 브랜치"). **12-11 14:3x push 끝: dev·master + 태그 `supervisor-261211-nametag`**(해시는 `git log`로). 작업 폴더 = dev(코드는 깨끗함, vault는 15:1x 정리분 커밋 전), `feat/name-tag` 브랜치는 남아 있음. 원격 = ssh + `id_irony1090`(메모리 `git_remote_push`). 푸시는 요청 때만 · 커밋 제외 = `apps/core/cmd/irony/`·`cmd/worker/test.env`·`cmd/worker/log/`·user vault · **커밋 메시지는 제목 다음 줄을 비울 것** · `git merge`는 `-F -`가 안 됨(`-m` 두 번)
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/supervisor/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-supervisor`·옛 `-u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음 · 마이그레이션 번호는 착수 때 실제 다음 번호로
- **herdr 칸**: 12-11 재부팅 뒤 내 세션 = `w7:pE`, 시험 칸 = `w7:pF`(오른쪽, 12:52부터 `zm1` — `tr2`는 컨텍스트 62% 남아 `/exit` 뒤 새로 켬). 칸 지시문·임시 확인 스크립트는 **`~/.cache/nexus-claude/ct/`에 옮겨 둠**(scratchpad는 재부팅 때 사라짐: `td1-probe.mjs`·`smoke/nl1·tr1·nl3.mjs`·지시문 4개). 새로 켜는 법·대기 함정 = 메모리 `herdr_agent_usage.md`(칸 지시문은 scratchpad라 재부팅 때 사라짐, 다시 쓰기 전 `/exit` 뒤 새로 켬)
- 고치지 않고 모아 둔 것: vite 화면 JS 1.5MB 경고 · `dbTail`은 잘못된 바이트가 많으면 4096바이트를 조금 넘을 수 있음(`text` 칸이라 무해)
- **외부 접속**: test1 = https://test1.falinux.com(8011 vite) · test3 = 8013 · 8012 = 12-07 밤 비어 있음(옛 test2 개발 supervisor 자리, 지금 개발 supervisor = 127.0.0.1:8022) → `REF-external-access.md`
- **API 키가 든 파일(남에게 넘기지 말 것)**: `build/supervisor.env.bak-261123`(chmod 600) · `build/worker-261123.log`(평문 줄)
- 남은 흔적(임시 DB·확인용 노드·VM `nexus-win`, 정리 여부 사용자 미정) → `history/current-archive-15.md` 끝
- 열린 것(꺼낼 때만): 집 서버 Caddy `atcha` 도메인 → `REF-home-direct.md` "도메인 추가 절차"
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만)
- 옛 줄 원문: 12-07 밤 내린 11-02 운영 상태·옛 포인터·Vue 시절 유지 사항 → `history/current-archive-14.md` / 그 전 → `INDEX-current-archive.md`

## 현재 날짜
2026-12-14

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

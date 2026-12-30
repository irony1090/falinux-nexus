# CURRENT

## 세션 시작 시 먼저 할 것 (12-30 저녁 — 에이전트 자리 도구 진행 중)
1. **집 서버 배포를 기다린다**: 사용자가 `build/home-update/261230-agentplace/`를 updater로 올림. 올렸다고 하면 `REF-home-deploy-updater.md` "12-30 자리 도구·연결선"대로 curl 확인
2. 배포 뒤: 새로 켠 Claude에서 `view_desk`·`place_terminal`·연결선을 실제로 써 봄 + 사용자 폰 확인 · 사용자가 안내 원고 둘(`user/site-pages/agent.md`·`guide.md`)을 다시 붙여넣음 · `~/.claude/tools/nexus-terminal.md` "카드 위치는 못 정함" 줄을 고침
3. 사용자가 마감을 확인하면 파트를 INDEX로 접음. push는 요청 때만

## 하던 일 / 다음 한 걸음
- **파트 = 에이전트 자리 도구**(브랜치 `feat/agent-place`, 12-30 dev·master 머지, 태그 `supervisor-261230-agentplace`, push 안 함) → **`REF-agent-place.md`(결정·도구·어기면 안 되는 것·PL6 하는 법)** · 이력 `history/agent-place.md`

| 작업 | 상태 |
|---|---|
| PL1(자리 보기)·PL2(옮기기·크기)·PL5(화면 보기)·PL3(화면 글) | 구현 끝(Opus 직접). typecheck · vitest 643 · Go 단위 시험 통과 |
| PL4(시험) | 끝(12-30 16:35, Sonnet). 서버 158/158·5xx 0, 화면 123/125 -> 실패 2건은 시험 쪽을 고쳐 `place` 41/41. 구현 문제 PF1~PF4 = `REF-agent-place.md` "시험에서 나온 것" |
| PL6(연결선)·PF1~PF5(시험에서 나온 다섯 건) | 구현·재시험 끝(12-30). 화면 155/155 · 서버 자리 117/117 · 연결선 56/56(5xx 0) · 기존 procs 자동 삭제 17/17 |

- 열린 터미널: 나(`move-nexus`)만. 시험 터미널은 닫음
- 그 전 파트: 에이전트 간 통신·환경 변수 한 표 = 12-30 마감 → `INDEX-agent-1230.md`

## 계속 쓰는 메모
- **test3(8013) supervisor = 12-29 사용자 요청으로 꺼 둠**(며칠 동안 다른 프로젝트와 번갈아 씀, 아래 "떠 있는 것"보다 이 줄이 최신). `nexus-worker`·보관 터미널은 그대로. 서비스는 `enabled` 그대로라 재부팅하면 다시 켜짐. **링크는 12-30에 `261230-agentplace`로 바꿔 둠(켜지 않음)**. 켜기 = `systemctl --user start nexus-supervisor`(사용자 요청 때만) · 보관 터미널 3개는 12-29 재부팅 뒤 `261227-tapfocus/worker`로 돎
- 배포 상태(12-30): 집 서버 = `261230-envlist`(태그 `supervisor-261230-envlist`, master `97a840a`). test3 = 링크만 `261230-agentplace`, 꺼짐. **이 PC worker와 보관 터미널이 `261227-tapfocus/worker`로 돎 = 그 폴더 지우지 말 것** · 개발 쪽(8022·개발 worker)·test1·test2 = 꺼짐, 8011 = 다른 프로젝트가 씀
- **일 맡기기 = nexus 터미널 먼저, herdr은 남겨 둠**(12-30) → `~/.claude/tools/nexus-terminal.md`. 계획 표의 추천 모델 칸에 `(nexus 터미널)`로 적음. 사용자가 연 터미널은 무엇을 시킬지 먼저 묻고 허락받은 일에만
- **atcha(`/home/jh-bae/irony/community`)는 건드리지 않는다**(12-18 사용자)
- 몸짓을 바꾸면 `REF-gesture-rules.md`(원본, atcha도 참고)부터
- 웹 푸시 보내기: 전역 CLAUDE.md 규칙 = `NEXUS_SERVICE_GUIDE` 안내(`.md`)를 읽고 따름(키 `NEXUS_PUSH_KEY`, 늘 `printf 'header = ...' | curl -K -`). **herdr 칸 안이면 `NEXUS_PUSH_LINK="$(python3 ~/.claude/tools/nexus-push-link.py)"`로 덮어씀**(12-15). 폰에서 "열기"가 안 옮기면 먼저 새로고침(옛 번들) → `REF-push-jump.md`
- 확인 스크립트(돌릴 때 **`env -u NEXUS_PUSH_URL -u PUSH_KEY -u NEXUS_PUSH_KEY -u CLAUDECODE`**, 시험 포트 5051·5062): 저장소 `apps/frontend-react/scripts/check/*`(예: `ONLY=rowdir node scripts/check/f8-rootdev.mjs`) · 임시 = `~/.cache/nexus-claude/ct/smoke/`
- **하지 말 것**: 시험 칸이 headless 도는 동안 `src`·시험 스크립트 고치기 · `npx prettier --write` · goldmark `WithUnsafe` · 사용자 성능 기록 `obsidian-vault/성능/`·`apps/core/cmd/worker/log/`·`node_modules/` 커밋(12-24부터 루트 `.gitignore`가 제외)
- 교훈(12-12, 메모리 `feedback_check_current_ui`): **지금 화면 동작은 `REF-react-rework-*`와 코드로 확인**
- 12-14 밤까지의 맨 위 블록 원문·12-15에 내린 줄 → `history/current-archive-16.md`
- 12-15 `/vault` ~ 12-18 오전의 맨 위 블록 원문(12-15·12-16에 한 것, 다음 일 후보) → `history/current-archive-17.md`

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 취향 문제, 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

## 고치지 않고 모아 둔 문제
| 번호(이름) | 내용 | 고칠 곳 |
|---|---|---|
| ZM15(구역 시험 낡음) | `zones.py` `area_migration`이 마지막 마이그레이션을 00011로 가정(지금 00015) -> 실패 1, 이번 변경과 무관 | `scripts/check/supervisor/zones.py:5438` |
| F8R1(f8 관리자 목록 대기 초과) | 12-15 `f8-rootdev` `ONLY=rowdir` "내 장비 페이지·관리자 목록에는 디렉토리 버튼 없음" 실패: `[data-board-item="list"] [data-act="move"]` 15초 안에 안 보임. MD1 전 코드로도 같음. 원인 미확인(12-14 AM 관리 탁자 모드 뒤 화면이 바뀐 낡은 시험일 가능성). 12-15 저녁 전체 실행에서 `[group]` /admin도 같은 줄에서 멈춤 · 같은 때 `f7-admin` mine·admin 122/122 = 관리자 목록 화면은 정상 → f8 시험 쪽 | `scripts/check/f8-rootdev.mjs` 또는 관리 목록 카드 — 먼저 원인 볼 것 |
| GB3(폭 360 이동 모드 알약) | `f6-gesture` GB3: 오른쪽 틈 -6px(알약이 6px 넘침). FL이 바꾼 코드가 아님, 원인·언제부터인지 미확인 | `CameraTools.tsx` `CamPill` — 먼저 dev에서도 실패하는지 볼 것 |
- 시험에서 나와 고친 것(12-10, FL-B1~B3·FL-C1~C4) = 모두 커밋·배포 끝 → `REF-fling.md`·`REF-fling-area.md` "시험에서 나온 것"
- `f5-overlap` 두 손가락 이동 1건 = BACKLOG의 낡은 시험(그대로) · `f6-gesture` I 묶음(가장자리 카메라 밀기)은 흔들림(12-10 부하 7~13일 때 실패 항목이 매번 바뀜 · **12-11 부하 1~2에서도 I1 한 번 실패, 다시 돌리면 37/37** — 부하만의 문제가 아닐 수 있음, 원인 미확인)

## 그 밖에 이어지는 일
| 번호(이름) | 내용 | 상태 | 문서 |
|---|---|---|---|
| 발열 | 계속 고치는 터미널을 다시 그리는 비용 | 조사만, 사용자가 꺼낼 때 | `REF-rest-flicker.md` "발열 조사" |
- **어기면 안 되는 것**:
  - HP·WP·DZ(마감 12-18): 몸짓 코드를 다시 건드리면 → `REF-gesture-rules.md`(규칙) · `INDEX-desk-1218.md` "어기면 안 되는 것" 원문
  - 웹 푸시: 구독 endpoint 호스트 목록(SSRF 막기) 유지 · 구독 행 `session_id` CASCADE · 송신 키는 해시만 · 푸시 로그엔 호스트만 · 서비스 워커에 fetch 핸들러 넣지 않음 · VAPID 키는 git에 안 넣음(`dev.env`는 git에 있음), 한 번 만들면 안 바꿈
  - 모드 키·알약 포커스(마감 12-25): 코드를 다시 건드리면 → `INDEX-desk-1225.md` "어기면 안 되는 것"
  - 간이 이동: `setDeskMode`의 포커스 해제는 (기본·간이) -> (이동·선택)일 때만(QM-A) · `stepDir`는 `watchModeKeys` effect 의존 — 바뀌지 않게(순서 의존)
  - FL(던져 맞추기)·CT(카드 터치)·ZM1·GT1(마감 12-12): 코드를 다시 건드리면 → `INDEX-desk-1211.md` "어기면 안 되는 것" 원문 · 각 REF "지킬 것"
  - H2(터미널 WebGL 그리기, 마감): 터미널 그리기 코드를 다시 건드리면 → `INDEX-term-webgl.md` 원문 · `REF-term-webgl.md`
  - 측정 때: e2e를 동시에 돌리려면 포트·DB를 줄마다 다르게(`REF-test-isolation.md` "화면 시험 동시에") · 사용자 PC에 부하를 거는 일(e2e·headless)은 알리고, 끄라면 바로 끔(12-11 "지금 느려")
  - 용어: "이동 모드" = 카메라 모드 + 위치 판(이동 모드 키 길게·두 번, 기본 = 왼쪽 Shift) · "간이 이동 모드" = 그 키를 누른 채 또는 [이동] 길게 누름(판 없음) · "포커스" = 고른 카드 푸른 테두리. 해석 확인 질문에 답이 없으면 다시 묻는다
  - 코드 수정은 명시 승인 뒤에만 · 시험 문제는 모아 보고 + 고칠 모델 물음 · 시험 칸이 headless를 돌리는 동안 `src`·시험 스크립트를 고치지 않음
  - `keyHold.ts` 순서 의존 → `REF-move-mode.md` "순서 의존" · 보드 세 층 will-change = 기기로만 → `REF-rest-flicker.md`
  - 폰 확인 부탁 전 test1(8011)이 새 코드를 내주는지 curl 확인 · 타입 검사는 `npm run typecheck`(`tsc -b`)
- 감각 숫자(사용자가 바꾸자고 하면): 두 손가락 크기 조절 가속 `gesture.ts` `SIZE_V_SLOW` 0.3·`SIZE_V_FAST` 1.2·`SIZE_GAIN_MAX` 2 · 휠 `gesture.ts` `SLOW_LOG`·`FAST_LOG`·`V_SLOW`·`V_FAST` · `DECIDE_PX`(16) · 휠 이동 `PAN_BASE` 0.32·`PAN_GAIN_MAX` 3 · PC 확대 `PC_ZOOM_SENS` 0.25 · 100% 걸림 `Board.tsx` `DZ_LOG` ln 1.2 · 두 번 누름 `keyHold.ts` `TAP_GAP_MS` 350 · 길게 0.8초 · 간이 이동 `quickPad.ts` `QUICK_HOLD_MS` 400·`QUICK_DRAG_PX` 16
- 공유 구역 크기 조절 뒤 칸 수 안 바뀜(12-08 신고) = 덮어둠 → `BACKLOG.md` ZQ1

## 운영 상태 (12-15 확인)
- 지금 코드 = `apps/core`(`cmd/supervisor` · `cmd/worker` · `cmd/updater`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [supervisor worker frontend-react updater] [--os windows]`(대상 생략 = supervisor worker frontend-react) → `REF-build-scripts.md` · 지금 태그 줄 = `SUPERVISOR-AGENTPLACE-261230` · `WORKER-AGENTPLACE-261230`(12-30 빌드, 다음 빌드 때 바꿀 것)
- **지금 떠 있는 것(12-27 확인)**: test3 8013 = **`nexus-supervisor` 서비스**(`build/supervisor.env`, 빌드 `261227-tapfocus`, 12-27 21:48) · `nexus-worker`(이 PC, 집 서버 `wss://nexus.irony1090.app`에 붙음) · 보관 터미널 = 위 "배포 상태" 줄 · 개발 쪽(8011·8022·개발 worker) = 꺼짐(12-18 저녁). **`build/`** = `261230-agentplace`·`261230-envlist`·`261227-tapfocus`(각 linux + home-update). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- 8022 다시 켜는 법 = PID로 `supervisor`와 부모 `go` 끄고(`/proc/<pid>/cwd`가 `cmd/supervisor`인지 확인) `cmd/supervisor`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/supervisor.log` · 개발 worker = `cmd/worker`에서 `go run . -env local.env`(8022가 다시 켜지면 스스로 다시 붙음) · 그 전 기록 = `history/current-archive-15.md`
- **git**: **평소 = 파트 브랜치 -> dev(`--no-ff`), push = dev만. master = 배포할 최종 빌드가 완성됐을 때만 dev 머지 + 태그**(MEMORY "git 브랜치"). **12-27: `feat/tap-focus` -> dev(`06abf7b`) -> master(`bb4007f`), 태그 `supervisor-261227-tapfocus`, push 끝. 12-30: `feat/dir-bookmark` -> dev 머지, push 안 함, `feat/agent-mcp` -> dev -> master + 태그 `supervisor-261230-agent`, `feat/env-registry` -> dev -> master + 태그 `supervisor-261230-envlist`, push 끝**(배포 기록까지 master에 올린 전례 = 태그 `supervisor-261224-shortcuts-deployed`). 원격 = ssh + `id_irony1090`(메모리 `git_remote_push`). 푸시는 요청 때만 · 커밋 제외 = `apps/core/cmd/irony/`·`cmd/worker/test.env`·`cmd/worker/log/`·user vault · **커밋 메시지는 제목 다음 줄을 비울 것** · `git merge`는 `-F -`가 안 됨(`-m` 두 번)
- **계속 지킬 것**: **12-26 현재도 8011은 다른 프로젝트(`falinux_mes` apps/web)의 개발 서버 = 끄지 말 것**, 그동안 확인은 test2(8012) + 백엔드 8013 → `REF-external-access.md` "test2에 확인용 화면". test1(8011)은 폰 확인 부탁 전에 떠 있는지 봄(12-14·12-15 사용자가 끄라고 해서 지금 꺼짐, `ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 닿는 것만 한 번 + 실패 묶음만 · 프론트 시험은 기본 5051·5062(동시 실행 = `REF-test-isolation.md` "화면 시험 동시에") · desk API 시험 = `scripts/check/supervisor/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-supervisor`·옛 `-u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음 · 마이그레이션 번호는 착수 때 실제 다음 번호로
- **herdr 칸(12-27)**: 내 세션 = `w7:pE`, 시험 칸은 12-27 닫음(없음). 5051은 12-27 community의 test2 서버가 씀 = 끄지 말 것(시험은 5053~). herdr 서버는 pts/5 카드(`proc=M03FF…`)에서 띄움, 클라이언트 pts/2 = `kscyz…`(내 칸을 봄)·pts/1 = `GBgWc…`. 칸 지시문·임시 스크립트 = `~/.cache/nexus-claude/ct/`. 새로 켜는 법·대기 함정 = 메모리 `herdr_agent_usage.md`. 다시 쓰기 전 `/context` 70% 확인 또는 `/exit` 뒤 새로
- 고치지 않고 모아 둔 것: vite 화면 JS 1.5MB 경고 · `dbTail`은 잘못된 바이트가 많으면 4096바이트를 조금 넘을 수 있음(`text` 칸이라 무해)
- **외부 접속**: test1 = https://test1.falinux.com(8011 vite) · test3 = 8013 · 8012 = 12-07 밤 비어 있음(옛 test2 개발 supervisor 자리, 지금 개발 supervisor = 127.0.0.1:8022) → `REF-external-access.md`
- **API 키가 든 파일(남에게 넘기지 말 것)**: `build/supervisor.env.bak-261123`(chmod 600) · `build/worker-261123.log`(평문 줄)
- 남은 흔적(임시 DB·확인용 노드·VM `nexus-win`, 정리 여부 사용자 미정) → `history/current-archive-15.md` 끝
- 열린 것(꺼낼 때만): 집 서버 Caddy `atcha` 도메인 → `REF-home-direct.md` "도메인 추가 절차"
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만)
- 옛 줄 원문: 12-07 밤 내린 11-02 운영 상태·옛 포인터·Vue 시절 유지 사항 → `history/current-archive-14.md` / 그 전 → `INDEX-current-archive.md`

## 현재 날짜
2026-12-30

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

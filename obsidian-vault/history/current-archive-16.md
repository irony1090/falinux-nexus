# CURRENT 보관 16 (12-15 `/vault` 때 내림)

> → `INDEX-current-archive.md` · 12-14 파트 = `INDEX-desk-1214.md` · 12-15 일 = `REF-push-jump.md` "herdr 칸" · `history/root-devices.md` "12-15"

## 12-14 밤 "세션 시작 시 먼저 할 것" 블록 원문

## 세션 시작 시 먼저 할 것 (12-14 23시대 — 하던 파트 모두 마감·배포·push 끝. 지금 브랜치 = dev(origin/dev와 같음). 배포 상태: test3·집 서버 = `261214-pushkey`(master 태그 `supervisor-261214-pushkey`). 모델 = Opus)
- **없음 — 사용자 지시를 기다린다.** 다음 파트는 `BACKLOG.md`에서 고름(후보: H1·폰 WebGL 기본값·한글 조합 위치·탁자 알림)
- 12-14 밤 마감·배포: NJ(알림 눌러 카드로) → `REF-push-jump.md` · SG(서비스 안내 `NEXUS_SERVICE_GUIDE` = `/page/guide`) → `REF-public-page.md` "SG" · PK(송신 키 이름 `NEXUS_PUSH_KEY`·PK-B1 키 상자 Esc) → `history/web-push.md` "12-14 밤" · 빌드 `261214-guide`(마이그레이션 v11 -> v13) -> `261214-pushkey` → `REF-home-deploy-updater-1214.md` "12-14"
- 안내 페이지: 집 서버 `/page/guide`·`/page/push` 공개, 원고 = user vault `user/site-pages/guide.md`·`push.md`(집 서버와 같음, 12-14 23시대 확인). 사용자 프리셋 키 이름 = `NEXUS_PUSH_KEY`. 전역 푸시 규칙 = `NEXUS_SERVICE_GUIDE` 안내 읽기(옛 터미널은 `NEXUS_PUSH_URL` + 키 대체). 보관 터미널 5개가 `build/261212-stretch/worker`로 돎 = 그 폴더 지우지 말 것 · **test1 개발 서버 끔(12-14 23시대, 사용자 "test1쪽 종료해줘")**: 8011 vite·8022 개발 supervisor·개발 worker 모두 끔(test1 = 502), 개발 보관 터미널 1개(`-hold`, desk-dev)는 남김. 다시 켤 땐 아래 "운영 상태" 방법
- 12-14 한 것: 파트 1(PP·AL·AU·NX·AR, `ef79c84`) · GE(전역 환경 변수)·AF(접으면 따라옴)·AM(관리 탁자 모드)·MB1(메뉴 클릭 샘) → `REF-global-env.md` · H2(터미널 WebGL) 마감 → `INDEX-term-webgl.md`
- 개발 서버 다시 켜는 법: `CLAUDE*`·`HERDR_*`·`NEXUS_PUSH_URL`·`PUSH_KEY`·`NEXUS_PUSH_KEY`를 빼고 아래 "운영 상태" 방법(개발 DB goose **v13**). 코드를 고치면 vite는 바로, supervisor(Go)는 다시 켜야 반영
- 확인 스크립트(돌릴 때 **`env -u NEXUS_PUSH_URL -u PUSH_KEY -u CLAUDECODE`**, 시험 포트 5051·5062): `~/.cache/nexus-claude/ct/smoke/` `ge-smoke.mjs`(GE 서버·셸 순서) · `ge-shot.mjs`(GE 화면 흐름) · `ge-zoom.mjs`(100% 모습) · `ar-shot.mjs`(AR) · `pp-smoke.mjs` · `al-shot.mjs`
- **하지 말 것**: 시험 칸이 headless 도는 동안 `src`·시험 스크립트 고치기 · `npx prettier --write` · goldmark `WithUnsafe` · 사용자 성능 기록 `obsidian-vault/성능/*`·`apps/core/cmd/worker/log/` 커밋(`git add obsidian-vault -- ':!obsidian-vault/성능'`)
- 시안: GE https://claude.ai/artifact/JLKeUYLPifV58im1yA3Xft(로컬 `~/.cache/nexus-claude/ct/ge-mockup/`) · PP https://claude.ai/artifact/BUcw5ptQtYtougkuwQj3z1
- 웹 푸시 보내기(전역 CLAUDE.md 규칙, **12-14 밤 바뀜**): env `NEXUS_SERVICE_GUIDE`가 있으면 그 안내(`.md`)를 읽고 따름, 없으면 `NEXUS_PUSH_URL` + `NEXUS_PUSH_KEY`(없으면 `PUSH_KEY`). 키는 늘 `printf 'header = ...' | curl -K -`(인자에 안 냄). 지금 이 세션 = 옛 터미널이라 대체 방법(`PUSH_KEY`)
- 교훈(12-12, 메모리 `feedback_check_current_ui`): **지금 화면 동작은 `REF-react-rework-*`와 코드로 확인**
- herdr 칸: 내 세션 `w7:pE` · 옛 시험 칸 `w7:pH`(`pp2`, 입력줄에 사용자가 쓴 안 보낸 초안 "…고쳐줘"가 남아 있음 — 이미 고친 일, 건드리지 않음) · 칸 `w7:pJ`(`am2` AM 시험 끝, 다시 쓰기 전 `/context` 70% 확인 또는 `/exit` 뒤 새로). AM 확인 스크립트 = `~/.cache/nexus-claude/ct/smoke/am-shot.mjs`

## 열린 질문에서 내린 줄(12-15 해결)

| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q10(herdr 칸 푸시 링크) — **12-15 해결: 안 A로 도우미 `~/.claude/tools/nexus-push-link.py` + 전역 규칙 한 줄, 상세 = `REF-push-jump.md` "herdr 칸". 남은 것 = 공개 안내 페이지에 한계 한 줄 적을지(사용자가 꺼낼 때)** | "herdr 칸에서 보낸 푸시 링크를 어떻게 할까요? 안 A(보낼 때 클라이언트 찾기)·안 B(터미널마다 herdr 따로)·안 C(그대로 두고 안내에 한 줄)" | 12-15 시험 푸시 "열기"가 제일 먼저 켠 터미널 카드로 감. 원인 확인 끝 = herdr 서버가 처음 띄운 터미널(`proc=M03FF…`)의 env를 모든 칸이 물려받음(조상 프로세스 `/proc/*/environ`으로 확인), Nexus가 넣은 값 자체는 터미널마다 다름 | 미정. **안 A 조사 끝(12-15)**: herdr 0.9.5 API·문서에 "이 칸을 보는 클라이언트" 정보 없음(`pane.focused` 문서 "payload does not identify the client", snapshot의 focused·layouts area는 한 클라이언트 것만). 돌아가는 길 = 칸 pty 크기(`stty -F /dev/pts/N size`)와 클라이언트 tty 크기 맞추기(이 PC 실측: 칸 = 클라이언트 행 -1·열 -4, `w7:pE` 53x134 = pts/2 54x138 = `proc=kscyz…`) -> 그 클라이언트 `/proc/<pid>/environ`의 링크. 한계 = 카드 크기가 같으면 못 가림·나뉜 칸은 합산 필요·아무도 안 보는 탭은 옛 크기. 시험 푸시 2를 그 링크로 보냄 -> **사용자 확인: 정확히 그 터미널 카드로 감(12-15)**. 다음 = 이 방법을 도우미 스크립트로 만들지·전역 푸시 규칙에 넣을지 사용자 결정 대기 | `REF-push-jump.md` |

## 하던 일에서 내린 줄(12-15 끝)

| 번호(이름) | 내용 | 상태 | 문서 |
|---|---|---|---|
| MD1(내 장비 탭 늘 새로) | 12-15 내 장비 탭 디렉토리 버튼 = 누를 때마다 새 카드(안 1) | **구현·시험 끝 · 12-15 사용자 test1 확인 "잘된다" · dev 커밋 `5a73540`(push 전)**(`cardActs.ts`·`f8-rootdev.mjs`). 사용자 확인 대기 · test1은 12-15 15:01에 켜서 사용자가 확인한 뒤 **다시 끔**(사용자 "test1 꺼주고 dev까지만 커밋해줘") — 8011·8022·개발 worker 모두 꺼짐, 개발 보관 터미널은 그대로 | `REF-root-devices.md` ↔ `history/root-devices.md` "12-15" |
| GE(전역 환경 변수) + AF·AM → NJ(알림 눌러 카드로) | 파트 1(PP·AL·AU·NX·AR)은 12-14 마감(`ef79c84`). 지금 GE 파트 + 관리 탁자 손질 AF·AM, 그 뒤 NJ | **GE·AF·AM 구현 끝(커밋 전), f7 칸 시험 중** → 위 "먼저 할 것" | `REF-global-env.md` ↔ `history/global-env.md` · `REF-push-jump.md` |

## 운영 상태에서 내린 옛 줄(12-11~12-14 서버 켬 기록 · 12-09 "지금 떠 있는 것" · 12-11 herdr 칸)

- **12-14 17:20 다시 켬(오늘 09:52 재부팅으로 꺼져 있었음)**: 8022 개발 supervisor(`feat/global-env` 코드, **개발 DB goose v13**)·개발 worker·8011 test1 vite — 셋 다 `CLAUDE*`·`HERDR_*`·`NEXUS_PUSH_URL`·`PUSH_KEY` 빼고 켬. 사용자가 https://test1.falinux.com 으로 GE 직접 확인 중
- 개발 환경(12-11 10:1x 재부팅 뒤 다시 켬): 8022 개발 supervisor(`dev.env`, **VAPID 개발 키 없이** = 개발 푸시 꺼짐, 푸시 확인할 땐 `( . ~/.config/nexus/vapid-dev.env; ... go run . -env dev.env )`로 다시, 개발 DB goose v11) · 개발 worker(`-env local.env`, 로그 `cmd/worker/log/worker-dev.log`) · 8011 test1 vite(NL3·TR2·NL4·T-NL3a·T-TR2a 코드가 나감, 사용자 폰 확인 "동작 맘에든다") · 8021 vite는 안 켬 · 12:53 GT1-b 코드로 8022 다시 켬
- **지금 떠 있는 것**: test3 8013 = **`nexus-supervisor` 서비스**(`build/supervisor.env`, DB `nexus_build_supervisor`, 빌드 **`build/261212-stretch` = master 태그 `supervisor-261212-stretch`(push 전), 12-12 23:23 교체**, goose v11) · `nexus-worker`(이 PC) = `261212-stretch/worker`, 집 서버 `wss://nexus.irony1090.app`에 붙음 · 보관 터미널 = 12-14 밤 확인 때 `261210-fling`을 쓰는 프로세스 0(재부팅으로 끝남) → 그 폴더 지움 · 집 서버 = **`261212-stretch` 묶음(12-12 밤 사용자 배포, 공개 해시 확인)** · 개발 supervisor 8022(12-11 12:53 GT1 코드로 다시 켬) · 개발 worker(`-env local.env`) · test1 vite 8011. **`build/`** = `261214-pushkey`·`261214-guide`·`261212-stretch`(각 linux·-win·home-update, `261212-stretch`는 보관 터미널이 씀 = 지우지 말 것). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- **herdr 칸**: 12-11 재부팅 뒤 내 세션 = `w7:pE`, 시험 칸 = `w7:pF`(오른쪽, 12:52부터 `zm1` — `tr2`는 컨텍스트 62% 남아 `/exit` 뒤 새로 켬). 칸 지시문·임시 확인 스크립트는 **`~/.cache/nexus-claude/ct/`에 옮겨 둠**(scratchpad는 재부팅 때 사라짐: `td1-probe.mjs`·`smoke/nl1·tr1·nl3.mjs`·지시문 4개). 새로 켜는 법·대기 함정 = 메모리 `herdr_agent_usage.md`(칸 지시문은 scratchpad라 재부팅 때 사라짐, 다시 쓰기 전 `/exit` 뒤 새로 켬)

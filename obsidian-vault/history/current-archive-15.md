# CURRENT 보관 15 (12-10 RN 마감 때 내림)

> → `INDEX-current-archive.md` · 이 파트 = `INDEX-desk-1209.md`

## 세션 시작 시 먼저 할 것 (12-10 오전 — test3 푸시 빌드 교체·이름 supervisor로 되돌림 끝)
1. 없음 — 사용자 지시를 기다린다. 남은 일 = ①(test3 푸시 수신 확인 끝, 12-10 사용자) ② 집 서버 배포 끝(12-10 사용자 배포, curl 확인 · 새 터미널에서 예시 코드로 푸시 송신·수신 사용자 확인 = VAPID·`PUSH_KEY` 프리셋·`NEXUS_PUSH_URL` 동작) ③ GitHub push 끝(12-10) ④ **RN(desk 이름 -> supervisor) 코드 파트** C1~T1(사용자 승인 끝, 착수는 지시 때). ②③은 사용자 요청 때만.
2. 세션 모델 = Opus로 돌아옴(12-10 사용자 `/model`, 새 세션 기본값도 Opus). WP8 키 보고는 끝남(키 원본을 따로 한 부 보관하라고 권함 — 답 없음, 다시 물을 필요 없음).
| 웹 푸시 WP1~WP7 | 서버·프론트·시험·실기기 확인·W1(차단 안내) | 끝, dev 머지 `413c971` | `REF-web-push.md` · `REF-web-push-api.md` · `history/web-push.md` |
| 간이 이동 단추 QM | [이동] 길게 누름 + 십자키, QF1·QF2 고침, f14 P 121·T 35, 사용자 test1 "맘에 든다" | 끝, dev 머지 `108c842` | `REF-quick-move.md` · `history/quick-move.md` |
| 마감·빌드 | dev `108c842` · master `505dd2f` + 태그 `supervisor-261209-push`(**push 안 함**) · env 태그 `SUPERVISOR-PUSH-261209`·`WORKER-PUSH-261209` · `build/261209-push`(+`-win`, 웹 `index-Dubd1gA7.js`) · 묶음 `home-update/261209-push`(176개) · 3벌 정리(`261208-focus` linux는 보관 터미널 `worker -hold` 4개가 써서 남김) | 끝(12-09 밤) | `INDEX-deploy.md` → `REF-build-scripts.md` · `REF-home-deploy-updater.md` |
| WP8(배포) | 키 끝(12-10 0시): 원본 `~/.config/nexus/vapid-prod.env` · test3 `build/supervisor.env` 3줄(백업 `.bak-261210`) · 묶음에 `vapidenv` 단계(PowerShell 없어 실행 못 해봄, 오류면 WARN 찍고 계속). **① test3 교체 끝(12-10 10:17, 아래 RN 줄 O2와 같이)** — 8013 `index-Dubd1gA7.js`·goose v9·VAPID 읽힘 확인, **폰 푸시 수신 사용자 확인 끝**. **남은 것**: ② 집 서버 배포(사용자) -> 확인(공개 해시 · 직전 `index-v3H109O-.js` = text/html · `/sw.js`·`/manifest.webmanifest` 200 · [받기]가 "쓸 수 없음"이면 `vapidenv` WARN 줄 봄) ③ push(dev·master·태그) · **다음 묶음은 `vapidenv` 단계·`02-vapid-env.ps1`·`vapid.env` 빼고 만듦** | 배포 대기 | `REF-web-push.md` "VAPID 키" · `REF-home-deploy-updater.md` · `REF-test3-service.md` |
| RN(desk 이름 -> supervisor) — **T1·T2 끝, 커밋·dev 머지 물음(답 대기)** | 사용자 12-10 "desk로 나눌 필요 없음". **운영 끝(10:17)**: O1(옛 supervisor 치우기 — 옛 서비스·`supervisor.env`·`.bak-261123`·끊긴 링크·DB `nexus_build` 삭제) · O2(서비스 `nexus-supervisor`·`build/supervisor.env`·`CURR/supervisor`·DB `nexus_build_supervisor` + `261209-push` 교체) · O3(확인). **코드 파트 남음(브랜치 `feat/rename-supervisor`, 다음 빌드에 넣음)**: C1(서버 뜻 desk만 바꿈 — `internal/supervisor`->`internal/supervisor`·`supervisordb`->`supervisordb`+sqlc·`scripts/check/supervisor/`·시험 `SUPERVISOR_URL`/`SUPERVISOR_BIN`/`SUPERVISOR_PORT`·`SUPERVISOR_PURGE_*`/`SUPERVISOR_ORPHAN_GRACE`·쿠키 `supervisor_sid`->바꿈(사용자 승인, 전 기기 한 번 로그아웃)·개발 DB `nexus_desk`·`cmd/worker/local.env`·`log/supervisor.log`·`build.sh`) · C2(`cmd/deskmove`·`cutover.py`·`scripts/build/deskmove.sh` 지움) · C3(vault 18개, 직접) · T1(시험 Sonnet high). **탁자 화면 뜻 desk(`feature/desk`·`deskMode`·`setDeskMode`·`AdminDesk`)는 그대로**(사용자 확인). 모델 = C1 Sonnet xhigh(herdr 칸) · C3 직접 · T1 Sonnet high(herdr 칸). 주의: 집 서버 DB 이름 `nexus_desk`는 env로 정해짐 — 코드 기본값만 바꾸고 집 env는 안 건드림(바꾸려면 묶음 단계 따로) | 운영 끝, 코드 대기 | `REF-test3-service.md` · `history/test3-service.md` "12-10" |

## 12-10 14:5x CURRENT에서 내림 (운영 상태의 지난 줄)
- **12-09: 개발 supervisor 8022·test1 vite 8011 둘 다 꺼져 있어 다시 띄움**(8022 로그 `cmd/supervisor/log/supervisor.log`, 8011 로그 scratchpad `vite8011.log`) · **15:44 개발 worker도 켬**(사용자 요청, `cmd/worker`에서 `go run . -env local.env`, 로그 `cmd/worker/log/worker.log`, 8022에 접속 성공) · 그 전: 8022 = 12-08 11:34 · 8011 = 12-08 16:1x(옛 `gesture.ts`를 내주고 있었음, 로그 scratchpad `dev/vite-8011.log`). 예전: 8022 = 12-07 17:19 `cmd/supervisor`에서 다시 띄움(작업P 폴더 이동, 로그 `cmd/supervisor/log/supervisor.log`), 개발 worker는 안 붙어 있음(터미널 확인 때 `cmd/worker`에서 `go run . -env local.env`, 시험 칸이 쓸 땐 직접 띄우고 끔). 8022 재시작 = PID로 `supervisor`와 부모 `go` 끄고 `cmd/supervisor`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/supervisor.log`

## 12-10 밤 CURRENT에서 내림(줄 원문)
- 남은 흔적(정리 여부 사용자 미정): DB `nexus_keep`·`nexus_fv_tmp`·`nexus_member_tmp`·`nexus_api_tmp`·`nexus_td_tmp`·`nexus_vv_tmp` · 확인용 노드 irony `test` 등 · VM `nexus-win`(시험할 때만 켬, → `REF-windows-vm.md`)
- **지금 떠 있는 것**: test3 8013 = **`nexus-supervisor` 서비스**(`build/supervisor.env`, DB `nexus_build_supervisor`, 빌드 **`build/261210-fling` = master `a271ab6`(태그 `supervisor-261210-fling`), 12-10 22:30 교체**(그 전 `261209-push`), goose v11) · 옛 supervisor(서비스·DB `nexus_build`) = 12-10 지움(RN O1) · `nexus-worker`(이 PC) = `261210-fling/worker`(12-10 22:30 재시작), 집 서버 `wss://nexus.irony1090.app`에 붙음 · 보관 터미널 = 12-10 09:56 재부팅으로 옛 `261208-focus/worker -hold` 끝남(그 폴더는 다음 정리 때 지워도 됨, `/proc/*/exe` 확인 먼저) · 집 서버 = **`261210-fling` 묶음(12-10 19시대 배포)** · 개발 supervisor 8022(위 "개발 환경" 줄, 로그 `cmd/supervisor/log/supervisor.log`) · 개발 worker(`-env local.env`, 로그 `cmd/worker/log/worker.log`) · test1 vite 8011(12-10 다시 켬, 로그 scratchpad `dev/vite-8011.log`). **`build/`**: 12-08 오후 `261208-panel`(+`-win`·home-update) 추가 / 12-07 17:0x 정리 때 남김 `261207-spots`·`261207-pinchrel`·`261206-pinch`(각 -win·home-update 묶음) + `261124-pin`(_win, 옛 supervisor 되돌리기), 지움 = userenv·rootdev·camfont·gesture·261204-desk(+_win·-b·-c), 지우기 전 `/proc/*/exe` 확인(쓰는 것 없음). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- **git**: **평소 = 파트 브랜치 -> dev(`--no-ff`), push = dev만. master = 배포할 최종 빌드가 완성됐을 때만 dev 머지 + 태그**(12-07 밤 사용자, MEMORY "git 브랜치"). **로컬 dev = `fb3c7be`(RN·FL 머지 + vault) · master = `a271ab6`(태그 `supervisor-261210-fling`, 12-10 19시) — 모두 push 끝(dev는 그 뒤 vault 커밋 `c71a215`까지)** · **12-10 push: GitHub dev = `4d1f73c` · master = `505dd2f` · 태그 `supervisor-261209-push` (모두 push 끝)** · 태그(그 전 것은 push됨) `desk-261204`·`desk-261207-spots`·`supervisor-261208-panel`·`-layer`·`-focus`·**`supervisor-261209-move`(= `882dfb0`, 지금 집 서버 빌드)**. 원격 = ssh + `id_irony1090`(저장소 `core.sshCommand`, 메모리 `git_remote_push`). 푸시는 요청 때만 · 커밋 제외 = `apps/core/cmd/irony/`(사용자 스크래치)·`cmd/worker/test.env`·user vault

## 12-12 밤 `/vault`·push 전 정리 때 내린 줄 (KC·V1 끝)
> 상세 → KC = `history/process-kill.md` "12-12" · `REF-react-rework-s2.md` "닫기" / V1 = `REF-term-webgl-build.md` "V1" / 배포 = `REF-home-deploy-updater-1214.md` "12-12 밤"
- 결정(12-12, KC): 탁자 첫 종료 창 = 취소·종료하고 닫기·종료(강제 종료하고 닫기는 안 넣음, 사용자 "종료하고 닫기만") · 치운 종료 중 카드는 끝날 때까지 모아 보기 목록에 흐린 줄 + 상태 칩(서버 규칙 바꿈 → `REF-react-rework-s2.md` "닫기") · 종료 신호로 끝나도(143) 칩은 FAIL(그대로 둠)

| 번호(이름) | 내용 | 상태 | 문서 |
|---|---|---|---|
| KC(종료하고 닫기·목록 칩, 12-12) | 탁자 첫 종료 창에 "종료하고 닫기" + 모아 보기 목록 터미널 줄 끝 상태 칩 + 서버 "끝날 때까지 남김"(치운 종료 중 카드를 끝날 때까지 흐린 줄로) | **끝: dev `f19055a` -> master `4e5fac9`(태그 `supervisor-261212-killclose`, 12-12 push), test3 교체(12-12 13:11), 집 서버 배포 끝(12-12 13시대, 공개 해시 확인), 사용자 확인 "잘돼", dev·master·태그 push 끝(12-12)** |  `REF-react-rework-f3.md` "머리 띠·닫기" · `history/process-kill.md` "12-12" |
| V1(터미널 WebGL 가로 늘림, 12-12 밤) | 서피스 175% 오른쪽 빈 띠 신고 -> WebGL 화면을 DOM 폭만큼 scaleX | **끝: dev `98e1229` -> master `3ad0346`(태그 `supervisor-261212-stretch`), test3 교체(23:23), 집 서버 배포 끝(공개 해시 확인). 사용자 test1 확인 "서피스·폰 괜찮"**. 남은 것 = push(요청 때) | `REF-term-webgl-build.md` "V1" · `REF-home-deploy-updater-1214.md` "12-12 밤" |


## 12-14 `/vault` 때 CURRENT에서 내린 줄
| LT(터미널 지연 원인 파악) | 원인 확정(12-11 16:3x): **xterm DOM 그리기가 탭 메인 스레드를 채움**(사용자 성능 기록 2개: 안 움직여도 76~110%, keydown 처리 기다림 최대 264ms) + 끌기 땐 축소 지도가 프레임마다 카드 표시 전부를 다시 씀. 전송·서버·herdr·Claude·GPU 아님. 브라우저 PC = herdr·e2e PC = 이 PC | **끝(원인 파악)** → 고치기 = H2 줄 | `REF-term-latency.md` ↔ `history/term-latency.md` · `REF-term-latency-trace.md` ↔ `history/term-latency-trace.md` |
- (12-14 저녁 CURRENT에서 내림) 옛 하던 일 줄: | PP(공개 페이지)·AL·AU·NX → AR → GE(전역 환경 변수) → NJ(알림 눌러 카드로) | 파트 1 = PP·AL·AU·NX(+AR), 그 뒤 GE, 그 뒤 파트 2 NJ | **12-14 구현 끝(커밋 전), 시험 칸 `pp2` 결과 대기** → 위 "먼저 할 것" | `REF-public-page.md` ↔ `history/public-page.md` · `REF-push-jump.md` ↔ `history/push-jump.md` |


## 12-14 밤 H2 마감 때 CURRENT에서 내린 줄
| H2(터미널 WebGL 그리기) | 터미널을 WebGL로 + 칸 수는 DOM 칸 폭 + 설정 "터미널 그리기"(측정: 바쁠 때 탭 CPU 61~63% -> 24%) | **끝: test3·집 서버 배포(12-11 밤)**. 사용자가 며칠 써 봄(Q11) · H1은 그 뒤 | `REF-term-webgl.md` ↔ `history/term-webgl.md` · `REF-term-webgl-build.md` |
| Q11(H2 마감) | (12-14 답: "조금만 더, 체감은 정말 좋아짐" — 열어 둠, 며칠 뒤 다시) "회사에서 스크롤·에코 시험은 어땠나요? H2를 마감할까요?" | 느리면 H1 계획, 괜찮으면 H2 마감·INDEX 접기(MEMORY 10k 넘음 해소) | 결과 듣고 정함 | `REF-term-webgl.md` · `BACKLOG.md` H1 |


## 12-14 밤 GE 마감 때 CURRENT에서 내린 줄
## 세션 시작 시 먼저 할 것 (12-14 저녁 `/vault` — 브랜치 **`feat/global-env`**(dev에서 나옴), **코드 커밋 전**. 파트 1은 `ef79c84`로 dev 머지 끝, push 안 함. 배포 상태는 12-12와 같음: test3·집 서버 = `261212-stretch`. 모델 = Opus)
1. (12-14 19:00) f7 2차(칸 `am2`) **모두 통과** — mode 164·frame 128·pages 165·phone 38·f14-quick 166·f11-spots 254+171. AM-B1·AM-B2·MB1·작은 것 고침 → `REF-global-env.md`. **GE 파트 마감 커밋을 묻는 중**
2. 그 뒤: GE 파트 마감(커밋 묻기, `feat/global-env` -> dev `--no-ff`) → NJ(알림 눌러 카드로) → `REF-push-jump.md`
- 12-14 밤: Q14 = **빠른안**. AF(접으면 따라옴)·AM(관리 탁자 모드) 구현 끝(커밋 전) → `REF-global-env.md` "AF·AM" 구현 줄. 확인 = typecheck·vitest(admin)·`am-shot.mjs` 1280·390 통과
- 12-14 저녁까지 한 것(커밋 전): GE 서버(`00013_global_env`·`globalEnv.go`·`shellEnv`)·화면(칸 `ge1`: `src/feature/globalEnv/*`)·[변수](GE-d)·새 카드 자리(`placeFree`) → `REF-global-env.md` "진행". 확인 = `ge-smoke.mjs` 32·`pp-smoke.mjs` 30·`ge-shot.mjs` 13 통과, vitest 557·typecheck·go test 통과

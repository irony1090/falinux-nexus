# CURRENT

## 세션 시작 시 먼저 할 것 (12-10 19시 — 배포 빌드 `261210-fling` 만듦, test3 교체·옛 빌드 지우기 답 대기)
1. test3 = **`261210-fling`으로 교체 끝(12-10 22:30, 사용자 요청)**: 8013 `index-BAUqT7SF.js`·goose v11·worker는 집 서버에 다시 붙음(rank 0, 의도) · 보관 터미널 4개(`261209-push` 1·`261209-label` 3)는 그대로
2. 옛 빌드 정리 끝(12-10 22시대, 사용자 요청): 남은 벌 = `261210-fling`·`261209-push`·`261209-move`(각 linux·-win·home-update) + **`build/261209-label`(linux만) = 보관 터미널 `worker -hold` 3개가 써서 남김**(그 터미널이 끝나면 `/proc/*/exe` 확인 뒤 지움). build/ 497M
3. 집 서버 = **`261210-fling` 배포 끝(사용자, 12-10 19시대, 공개 해시 curl 확인)** — 사용자가 다시 로그인했는지·푸시가 되는지는 사용자 말을 기다림
4. **push 끝(12-10 22시대)**: GitHub dev = `c71a215` · master = `a271ab6` · 태그 `supervisor-261210-fling` · 열린 질문 Q-FL10·Q-FL1·Q-FL2 · FL 마감할지

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q-FL1(구현하며 정한 것) | "규칙에 없던 곳은 제가 정해서 넣었습니다. 생각과 다른 것이 있으면 알려 주세요"(FL-1~5의 FL-D1~D9, 12-10 낮) + FL-6에서 정한 FL-E1~E8(17시쯤 "영역이 좁으면 알림만 띄우고 그냥 놓임 · 영역 카드도 변을 끌어 크기를 바꿀 수 있고 그러면 영역에서 빠짐"만 말로 알림) | 사용자 규칙에 없던 곳을 내가 정함 — 다르면 서버 규칙·시험 값·프론트를 같이 고쳐야 해서 dev 머지 전에 확인 | 지금대로 두기 추천. 답이 없으면 한 번 더 묻고, 그래도 없으면 지금대로 머지 | `REF-fling.md` "구현하며 정한 것" · `REF-fling-area.md` "구현하며 정한 것" |
| Q-FL2(폰 확인) | "test1은 새 코드로 떠 있어 바로 써 보실 수 있습니다" + "위치 영역은 일부러 아주 흐리게 그렸습니다. 너무 안 보이면 진하게 하겠습니다" + (17시) "FL-B3(던지기 속도를 처리 시각으로 잼) 수정은 실제 기기에서 아직 확인 못 함" | 던지는 느낌·흐림 정도·FL-6 동작(머물러 맞추기·떼기·경계선·다시 등록)은 사용자 손으로만 확인됨. 12-10 오후 한 번 써 보고 FL-6을 요청함(그 뒤 고친 것은 아직 안 써 봄) | 지금 값으로 두고 사용자 말에 따라 `SpotAreas.tsx`·`feature/desk/fling.ts` 상수 조정 | `REF-fling-area.md` "확인" |
| Q-FL10(위치 화면에서 화면 끝 끌기) | "위치를 등록한 바로 그 화면에서는 영역 벽이 화면 끝과 같아, 카드를 화면 끝으로 끌면 카메라가 밀리지 않고 영역 맞춤이 걸립니다 … 화면 끝 동작은 지금대로 둘까요?"(12-10 18:20) | 사용자가 요청한 "엣지에서 자석 배치"의 결과지만 그 화면에서는 끌어서 카메라를 못 밈(시험 칸 실측: 1.5초 끌기, 위치 없음 tx 0 -> -539 / 있음 0 -> 0). 바꾸면 `zone.store.ts` `hoverSnap`의 영역 대상 판정과 시험이 같이 바뀜 | 지금대로(영역 맞춤 우선) 추천 / 화면 끝과 겹친 벽에서는 카메라 밀기 우선 | `REF-fling-area.md` "시험에서 나온 것" |
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 취향 문제, 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

## 고치지 않고 모아 둔 문제
| 번호(이름) | 내용 | 고칠 곳 |
|---|---|---|
| GB3(폭 360 이동 모드 알약) | `f6-gesture` GB3: 오른쪽 틈 -6px(알약이 6px 넘침). FL이 바꾼 코드가 아님, 원인·언제부터인지 미확인 | `CameraTools.tsx` `CamPill` — 먼저 dev에서도 실패하는지 볼 것 |
- 시험에서 나와 **고친 것**(12-10): FL-B1(방문자 던지기 응답에 못 보는 카드, `4d1a15e`) · FL-B2(구역에 걸친 카드를 반대쪽으로 던짐)·FL-B3(던지기 속도를 처리 시각으로 잼)·FL-C1(영역 API의 int32 넘침)·FL-C2(구역 크기를 줄일 때 영역 기억이 지워짐) = 17:10 사용자 "고쳐줘" 뒤 Fable로 · FL-C3(영역 카드의 변을 끌면 원래 크기로 돌아감)·FL-C4(다시 등록 알림 덮임) = 18:2x "직접 고쳐줘" 뒤 Fable로(영역 묶음 174/174) — 모두 커밋 `0d779fa` → `REF-fling.md`·`REF-fling-area.md` "시험에서 나온 것"
- `f5-overlap` 두 손가락 이동 1건 = BACKLOG의 낡은 시험(그대로) · `f6-gesture` I 묶음(가장자리 카메라 밀기)은 부하가 높으면 흔들림(12-10: 부하 4일 때 37/37 두 번, 7~13일 때 실패 항목이 매번 바뀜 — 같은 PC에서 다른 프로젝트 e2e가 돌던 때). 시험이 흔들리면 `uptime`부터 본다

## 하던 일 / 다음 한 걸음 (12-10 오후)
| 번호(이름) | 내용 | 상태 | 문서 |
|---|---|---|---|
| RN·웹 푸시·간이 이동·배포(12-10까지) | 끝 — 원문 `history/current-archive-15.md`, 파트 = `INDEX-desk-1209.md` | 끝(RN = dev `e31c0ca`, push 안 함) | `INDEX-desk-1209.md` |
| FL(던져 맞추기) | 카드를 던져 카메라 끝·공유 구역·위치 영역에 자석 배치 + FL-6(위치 영역을 구역처럼: 머물러 맞추기·떼면 원래 크기·경계선 끌기·자리 바꾸기·다시 등록하면 따라감) | **dev 머지 끝 `f18951a`(12-10 18:4x, `--no-ff`)** = `4d1a15e`(FL-1~5) + `0d779fa`(FL-6 + FL-B2·B3·C1~C4 수정). push 안 함 · 사용자 폰 확인·파트 마감 대기 · 다음 빌드에는 마이그레이션 00010·00011이 같이 나감 | `REF-fling.md` · `REF-fling-area.md` · `history/fling-area.md` |
| 발열 | 계속 고치는 터미널을 다시 그리는 비용 | 조사만, 사용자가 꺼낼 때 | `REF-rest-flicker.md` "발열 조사" |
- **어기면 안 되는 것**:
  - 웹 푸시: 구독 endpoint 호스트 목록(SSRF 막기) 유지 · 구독 행 `session_id` CASCADE · 송신 키는 해시만 · 푸시 로그엔 호스트만 · 서비스 워커에 fetch 핸들러 넣지 않음 · VAPID 키는 git에 안 넣음(`dev.env`는 git에 있음), 한 번 만들면 안 바꿈
  - 간이 이동: `setDeskMode`의 포커스 해제는 (기본·간이) -> (이동·선택)일 때만(QM-A) · `stepDir`는 `watchModeKeys` effect 의존 — 바뀌지 않게(순서 의존)
  - FL(던져 맞추기): 구역의 맞춘 카드는 늘 그 구역 방향의 칸(l·r = col만, t·b = row만) · 칸 식·던지기 규칙은 Go와 프론트를 같이(`testdata/fling.json`을 양쪽이 읽음) · CARDS:CHANGE는 던진 카드와 이웃을 한 신호로 → `REF-fling.md` "지킬 것"
  - FL-6(위치 영역): 영역의 비율(`setSpotSplit`)과 카드 자리(`areaCards`)는 `spotSnap.ts` `commit` 하나로 같이 바꿈 · 서버 `UpdateCardPlace`는 맞춤·영역 기억을 통째로 덮어씀(새로 부르는 곳은 남길 값을 꼭 넘김 — FL-C2가 이걸 어겨서 생김) · 던지기 속도 시각은 `gesture.ts` `evT`(이벤트 시각) 하나만 → `REF-fling-area.md` "지킬 것"
  - 용어: "이동 모드" = 카메라 모드 + 위치 판(Alt 길게·두 번) · "간이 이동 모드" = Alt 누른 채 또는 [이동] 길게 누름(판 없음) · "포커스" = 고른 카드 푸른 테두리. 해석 확인 질문에 답이 없으면 다시 묻는다
  - 코드 수정은 명시 승인 뒤에만 · 시험 문제는 모아 보고 + 고칠 모델 물음 · 시험 칸이 headless를 돌리는 동안 `src`·시험 스크립트를 고치지 않음
  - `keyHold.ts` 순서 의존 → `REF-move-mode.md` "순서 의존" · 보드 세 층 will-change = 기기로만 → `REF-rest-flicker.md`
  - 폰 확인 부탁 전 test1(8011)이 새 코드를 내주는지 curl 확인 · 타입 검사는 `npm run typecheck`(`tsc -b`)
- 감각 숫자(사용자가 바꾸자고 하면): 휠 `gesture.ts` `SLOW_LOG`·`FAST_LOG`·`V_SLOW`·`V_FAST` · `DECIDE_PX`(16) · `AREA_AXIS` 35° · 두 번 누름 `keyHold.ts` `TAP_GAP_MS` 350 · 길게 0.8초 · 간이 이동 `quickPad.ts` `QUICK_HOLD_MS` 400·`QUICK_DRAG_PX` 16
- 개발 환경(12-10 저녁): 8022 = **12-10 17:0x FL-6 코드로 다시 켬(FL-C3·C4는 프론트만 바뀌어 그대로), 개발 DB goose v11**, 그 전 10:5x 다시 켬(**VAPID 개발 키 없이** = 개발 푸시 꺼짐, 푸시 확인할 땐 `( . ~/.config/nexus/vapid-dev.env; ... go run . -env dev.env )`로 다시) · 개발 worker(`-env local.env`) · 8011 test1(12-10 `--force`로 다시 켬) · 8021 vite는 재부팅 뒤 안 켬
- 공유 구역 크기 조절 뒤 칸 수 안 바뀜(12-08 신고) = 덮어둠 → `BACKLOG.md` ZQ1

## 운영 상태 (12-09 확인)
- 지금 코드 = `apps/core`(`cmd/supervisor` · `cmd/worker` · `cmd/updater`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [supervisor worker frontend-react updater] [--os windows]`(대상 생략 = supervisor worker frontend-react) → `REF-build-scripts.md` · 지금 태그 줄 = `SUPERVISOR-FLING-261210` · `WORKER-FLING-261210`(12-10 19시 `261210-fling` 빌드, 다음 빌드 때 바꿀 것)
- **지금 떠 있는 것**: test3 8013 = **`nexus-supervisor` 서비스**(`build/supervisor.env`, DB `nexus_build_supervisor`, 빌드 **`build/261210-fling` = master `a271ab6`(태그 `supervisor-261210-fling`), 12-10 22:30 교체**(그 전 `261209-push`), goose v11) · 옛 supervisor(서비스·DB `nexus_build`) = 12-10 지움(RN O1) · `nexus-worker`(이 PC) = `261210-fling/worker`(12-10 22:30 재시작), 집 서버 `wss://nexus.irony1090.app`에 붙음 · 보관 터미널 = 12-10 09:56 재부팅으로 옛 `261208-focus/worker -hold` 끝남(그 폴더는 다음 정리 때 지워도 됨, `/proc/*/exe` 확인 먼저) · 집 서버 = **`261210-fling` 묶음(12-10 19시대 배포)** · 개발 supervisor 8022(위 "개발 환경" 줄, 로그 `cmd/supervisor/log/supervisor.log`) · 개발 worker(`-env local.env`, 로그 `cmd/worker/log/worker.log`) · test1 vite 8011(12-10 다시 켬, 로그 scratchpad `dev/vite-8011.log`). **`build/`**: 12-08 오후 `261208-panel`(+`-win`·home-update) 추가 / 12-07 17:0x 정리 때 남김 `261207-spots`·`261207-pinchrel`·`261206-pinch`(각 -win·home-update 묶음) + `261124-pin`(_win, 옛 supervisor 되돌리기), 지움 = userenv·rootdev·camfont·gesture·261204-desk(+_win·-b·-c), 지우기 전 `/proc/*/exe` 확인(쓰는 것 없음). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- 8022 다시 켜는 법 = PID로 `supervisor`와 부모 `go` 끄고(`/proc/<pid>/cwd`가 `cmd/supervisor`인지 확인) `cmd/supervisor`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/supervisor.log` · 개발 worker = `cmd/worker`에서 `go run . -env local.env`(8022가 다시 켜지면 스스로 다시 붙음) · 그 전 기록 = `history/current-archive-15.md`
- **git**: **평소 = 파트 브랜치 -> dev(`--no-ff`), push = dev만. master = 배포할 최종 빌드가 완성됐을 때만 dev 머지 + 태그**(12-07 밤 사용자, MEMORY "git 브랜치"). **로컬 dev = `fb3c7be`(RN·FL 머지 + vault) · master = `a271ab6`(태그 `supervisor-261210-fling`, 12-10 19시) — 모두 push 끝(dev는 그 뒤 vault 커밋 `c71a215`까지)** · **12-10 push: GitHub dev = `4d1f73c` · master = `505dd2f` · 태그 `supervisor-261209-push` (모두 push 끝)** · 태그(그 전 것은 push됨) `desk-261204`·`desk-261207-spots`·`supervisor-261208-panel`·`-layer`·`-focus`·**`supervisor-261209-move`(= `882dfb0`, 지금 집 서버 빌드)**. 원격 = ssh + `id_irony1090`(저장소 `core.sshCommand`, 메모리 `git_remote_push`). 푸시는 요청 때만 · 커밋 제외 = `apps/core/cmd/irony/`(사용자 스크래치)·`cmd/worker/test.env`·user vault
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/supervisor/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-supervisor`·옛 `-u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음 · 마이그레이션 번호는 착수 때 실제 다음 번호로
- **herdr 칸**: **12-10 = `w7:pE`(오른쪽, FL-6f(시험) Sonnet xhigh `fl6f`, 16:37~18:16 끝·쉬는 중 — 지시문 scratchpad `fl/fl6f-instructions.md`·`fl6f-note.md`, 재부팅 때 사라짐)** — 그 전 같은 칸 `fl4`(FL-4)·Opus `fl3`(FL-3), 끝. 내 세션 = `w7:p1`. 12-09 = `w7:pB`(오른쪽, 회귀 시험 Sonnet high). 옛 w7:pA = 시험 칸(12-08 저녁 레이어 회귀 끝, Sonnet xhigh, 컨텍스트 거의 참 = 다음엔 `/exit` 뒤 새로 켬 — `herdr agent start <소문자 이름> --kind claude --pane w7:pA -- --model sonnet --effort xhigh --permission-mode auto "<지시문> 읽고 진행"`, timed out이어도 뜸). 칸 지시문은 scratchpad(재부팅 때 사라짐). 다시 쓰기 전 free space 확인 또는 `/exit` 뒤 새로 켬(지시문 파일 경로를 프롬프트로)
- 고치지 않고 모아 둔 것: vite 화면 JS 1.5MB 경고 · `dbTail`은 잘못된 바이트가 많으면 4096바이트를 조금 넘을 수 있음(`text` 칸이라 무해)
- **외부 접속**: test1 = https://test1.falinux.com(8011 vite) · test3 = 8013 · 8012 = 12-07 밤 비어 있음(옛 test2 개발 supervisor 자리, 지금 개발 supervisor = 127.0.0.1:8022) → `REF-external-access.md`
- **API 키가 든 파일(남에게 넘기지 말 것)**: `build/supervisor.env.bak-261123`(chmod 600) · `build/worker-261123.log`(평문 줄)
- 남은 흔적(정리 여부 사용자 미정): DB `nexus_keep`·`nexus_fv_tmp`·`nexus_member_tmp`·`nexus_api_tmp`·`nexus_td_tmp`·`nexus_vv_tmp` · 확인용 노드 irony `test` 등 · VM `nexus-win`(시험할 때만 켬, → `REF-windows-vm.md`)
- 열린 것(사용자가 꺼낼 때만): 집 서버 Caddy `atcha.irony1090.app` -> `localhost:8012`(Nexus 아님, 뒤 서버 없음) → `REF-home-direct.md` "도메인 추가 절차"
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만)
- 옛 줄 원문: 12-07 밤 내린 11-02 운영 상태·옛 포인터·Vue 시절 유지 사항 → `history/current-archive-14.md` / 그 전 → `INDEX-current-archive.md`

## 현재 날짜
2026-12-10

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

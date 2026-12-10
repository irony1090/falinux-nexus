# CURRENT

## 세션 시작 시 먼저 할 것 (12-11 00:4x — CT(카드 터치 손질) NL1·TR1 커밋·dev 머지 끝, TD1(터치 헤더 바로 끌기) 원인 조사 시작)
1. **TD1(터치 헤더 바로 끌기) 원인 조사를 잇는다**(사용자 12-11 00:4x "원인 찾아보자"): 코드 읽기·임시 탁자 headless 재현까지는 허락 없이 함. 코드 수정·임시 표시는 Q-TD1(임시 표시) 답과 수정 승인 뒤에만. 조사 기록 = `REF-card-touch.md` "TD1"
2. 폰 확인 부탁(test1은 새 코드로 떠 있음): 이름표 끌기 · 머리 띠를 끄는 중 둘째 손가락으로 크기 조절 — 가속 느낌이 다르면 `gesture.ts` `SIZE_*` 숫자 조정
3. 지금 모델 = Fable. "Opus로 돌아가자"는 12-11 00:3x에 말함(사용자는 그대로 둠) — TD1을 고칠 모델은 원인을 본 뒤 정해 묻는다

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q-FL1(구현하며 정한 것) | "규칙에 없던 곳은 제가 정해서 넣었습니다. 생각과 다른 것이 있으면 알려 주세요"(FL-1~5의 FL-D1~D9, 12-10 낮) + FL-6에서 정한 FL-E1~E8(17시쯤 "영역이 좁으면 알림만 띄우고 그냥 놓임 · 영역 카드도 변을 끌어 크기를 바꿀 수 있고 그러면 영역에서 빠짐"만 말로 알림) | 사용자 규칙에 없던 곳을 내가 정함 — 다르면 서버 규칙·시험 값·프론트를 같이 고쳐야 해서 dev 머지 전에 확인 | 지금대로 두기 추천. 답이 없으면 한 번 더 묻고, 그래도 없으면 지금대로 머지 | `REF-fling.md` "구현하며 정한 것" · `REF-fling-area.md` "구현하며 정한 것" |
| Q-FL2(폰 확인) | "test1은 새 코드로 떠 있어 바로 써 보실 수 있습니다" + "위치 영역은 일부러 아주 흐리게 그렸습니다. 너무 안 보이면 진하게 하겠습니다" + (17시) "FL-B3(던지기 속도를 처리 시각으로 잼) 수정은 실제 기기에서 아직 확인 못 함" | 던지는 느낌·흐림 정도·FL-6 동작(머물러 맞추기·떼기·경계선·다시 등록)은 사용자 손으로만 확인됨. 12-10 오후 한 번 써 보고 FL-6을 요청함(그 뒤 고친 것은 아직 안 써 봄) | 지금 값으로 두고 사용자 말에 따라 `SpotAreas.tsx`·`feature/desk/fling.ts` 상수 조정 | `REF-fling-area.md` "확인" |
| Q-FL10(위치 화면에서 화면 끝 끌기) | "위치를 등록한 바로 그 화면에서는 영역 벽이 화면 끝과 같아, 카드를 화면 끝으로 끌면 카메라가 밀리지 않고 영역 맞춤이 걸립니다 … 화면 끝 동작은 지금대로 둘까요?"(12-10 18:20) | 사용자가 요청한 "엣지에서 자석 배치"의 결과지만 그 화면에서는 끌어서 카메라를 못 밈(시험 칸 실측: 1.5초 끌기, 위치 없음 tx 0 -> -539 / 있음 0 -> 0). 바꾸면 `zone.store.ts` `hoverSnap`의 영역 대상 판정과 시험이 같이 바뀜 | 지금대로(영역 맞춤 우선) 추천 / 화면 끝과 겹친 벽에서는 카메라 밀기 우선 | `REF-fling-area.md` "시험에서 나온 것" |
| Q-TD1(임시 표시) | "headless로 재현이 안 되면, test1에 끌기가 끝난 이유를 화면에 잠깐 띄우는 임시 표시를 넣어 폰에서 한 번 해 봐 주셔야 할 수 있습니다 … 임시 표시를 써도 되는지 알려 주세요"(12-10 밤, 답 = "td1은 내일하자") | TD1은 폴드8 Edge·낮은 배율에서만 나와 headless로 안 잡힐 수 있음. 허락이면 개발 코드에 임시 표시를 넣고 확인 뒤 지움, 아니면 추정만으로 고쳐 폰으로 확인 | 임시 표시 쓰기 추천(원인을 한 번에 가림) | `REF-card-touch.md` · `gesture.ts` `onCancel`·`touchTarget` |
| Q-FLc(FL 파트 마감) | "FL 파트를 마감으로 볼지 정해 주시면 vault의 FL 줄을 색인으로 접겠습니다"(12-10 18:4x, 답 없음) | 마감이면 MEMORY·HISTORY의 FL 줄을 INDEX로 접음(MEMORY 9.8k자, 한도 근처) | 사용자가 써 본 뒤 마감 추천 — CT 마감 때 같이 물어도 됨 | `REF-fling.md` · `REF-fling-area.md` |
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 취향 문제, 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

## 고치지 않고 모아 둔 문제
| 번호(이름) | 내용 | 고칠 곳 |
|---|---|---|
| GB3(폭 360 이동 모드 알약) | `f6-gesture` GB3: 오른쪽 틈 -6px(알약이 6px 넘침). FL이 바꾼 코드가 아님, 원인·언제부터인지 미확인 | `CameraTools.tsx` `CamPill` — 먼저 dev에서도 실패하는지 볼 것 |
- 시험에서 나와 고친 것(12-10, FL-B1~B3·FL-C1~C4) = 모두 커밋·배포 끝 → `REF-fling.md`·`REF-fling-area.md` "시험에서 나온 것"
- `f5-overlap` 두 손가락 이동 1건 = BACKLOG의 낡은 시험(그대로) · `f6-gesture` I 묶음(가장자리 카메라 밀기)은 흔들림(12-10 부하 7~13일 때 실패 항목이 매번 바뀜 · **12-11 부하 1~2에서도 I1 한 번 실패, 다시 돌리면 37/37** — 부하만의 문제가 아닐 수 있음, 원인 미확인)

## 하던 일 / 다음 한 걸음 (12-10 밤)
| 번호(이름) | 내용 | 상태 | 문서 |
|---|---|---|---|
| RN·웹 푸시·간이 이동·배포(12-10까지) | 끝 — 원문 `history/current-archive-15.md`, 파트 = `INDEX-desk-1209.md` | 끝(배포 `261210-fling`에 포함) | `INDEX-desk-1209.md` |
| FL(던져 맞추기) | 카드를 던져 카메라 끝·공유 구역·위치 영역에 자석 배치 + FL-6(위치 영역을 구역처럼) | **끝: dev `f18951a` -> master `a271ab6`(태그 `supervisor-261210-fling`) push, test3·집 서버 배포(12-10 밤)**. 남은 것 = 사용자 폰 확인(Q-FL1·Q-FL2·Q-FL10)·파트 마감(Q-FLc) | `REF-fling.md` · `REF-fling-area.md` · `REF-home-deploy-updater.md` "12-10 저녁" |
| CT(카드 터치 손질) | NL1(이름표로 끌기) · TR1(헤더 잡고 두 손가락 크기 조절) · TD1(터치 헤더 바로 끌기) | NL1·TR1 = **dev 머지 `7840952`(코드 `8a0fcbb`, 12-11 00:4x, push 안 함)** · TD1 원인 조사 중 | `REF-card-touch.md` · `history/card-touch.md` |
| 발열 | 계속 고치는 터미널을 다시 그리는 비용 | 조사만, 사용자가 꺼낼 때 | `REF-rest-flicker.md` "발열 조사" |
- **어기면 안 되는 것**:
  - 웹 푸시: 구독 endpoint 호스트 목록(SSRF 막기) 유지 · 구독 행 `session_id` CASCADE · 송신 키는 해시만 · 푸시 로그엔 호스트만 · 서비스 워커에 fetch 핸들러 넣지 않음 · VAPID 키는 git에 안 넣음(`dev.env`는 git에 있음), 한 번 만들면 안 바꿈
  - 간이 이동: `setDeskMode`의 포커스 해제는 (기본·간이) -> (이동·선택)일 때만(QM-A) · `stepDir`는 `watchModeKeys` effect 의존 — 바뀌지 않게(순서 의존)
  - FL(던져 맞추기): 구역의 맞춘 카드는 늘 그 구역 방향의 칸(l·r = col만, t·b = row만) · 칸 식·던지기 규칙은 Go와 프론트를 같이(`testdata/fling.json`을 양쪽이 읽음) · CARDS:CHANGE는 던진 카드와 이웃을 한 신호로 → `REF-fling.md` "지킬 것"
  - FL-6(위치 영역): 영역의 비율(`setSpotSplit`)과 카드 자리(`areaCards`)는 `spotSnap.ts` `commit` 하나로 같이 바꿈 · 서버 `UpdateCardPlace`는 맞춤·영역 기억을 통째로 덮어씀(새로 부르는 곳은 남길 값을 꼭 넘김 — FL-C2가 이걸 어겨서 생김) · 던지기 속도 시각은 `gesture.ts` `evT`(이벤트 시각) 하나만 → `REF-fling-area.md` "지킬 것"
  - CT(카드 터치): 이름표 누름은 `gripTarget`으로 머리 띠 누름으로 바꿈(이름표에 `data-board-item`을 붙이지 않음 — `Edges.tsx` 등이 그 속성으로 카드를 찾음) · TR1은 `sizeStart`가 `'size'`를 준 뒤에만 `resizeMove`·`resizeEnd` · 끄는 중엔 끄는 손가락(`dragPid`) 움직임만 카드를 옮김 · 크기 조절 중 첫 손가락 움직임을 `dragMove`로 보내지 않음(하나씩만) → `REF-card-touch.md`
  - 용어: "이동 모드" = 카메라 모드 + 위치 판(Alt 길게·두 번) · "간이 이동 모드" = Alt 누른 채 또는 [이동] 길게 누름(판 없음) · "포커스" = 고른 카드 푸른 테두리. 해석 확인 질문에 답이 없으면 다시 묻는다
  - 코드 수정은 명시 승인 뒤에만 · 시험 문제는 모아 보고 + 고칠 모델 물음 · 시험 칸이 headless를 돌리는 동안 `src`·시험 스크립트를 고치지 않음
  - `keyHold.ts` 순서 의존 → `REF-move-mode.md` "순서 의존" · 보드 세 층 will-change = 기기로만 → `REF-rest-flicker.md`
  - 폰 확인 부탁 전 test1(8011)이 새 코드를 내주는지 curl 확인 · 타입 검사는 `npm run typecheck`(`tsc -b`)
- 감각 숫자(사용자가 바꾸자고 하면): 두 손가락 크기 조절 가속 `gesture.ts` `SIZE_V_SLOW` 0.3·`SIZE_V_FAST` 1.2·`SIZE_GAIN_MAX` 2 · 휠 `gesture.ts` `SLOW_LOG`·`FAST_LOG`·`V_SLOW`·`V_FAST` · `DECIDE_PX`(16) · `AREA_AXIS` 35° · 두 번 누름 `keyHold.ts` `TAP_GAP_MS` 350 · 길게 0.8초 · 간이 이동 `quickPad.ts` `QUICK_HOLD_MS` 400·`QUICK_DRAG_PX` 16
- 개발 환경(12-10 저녁): 8022 = **12-10 17:0x FL-6 코드로 다시 켬(FL-C3·C4는 프론트만 바뀌어 그대로), 개발 DB goose v11**, 그 전 10:5x 다시 켬(**VAPID 개발 키 없이** = 개발 푸시 꺼짐, 푸시 확인할 땐 `( . ~/.config/nexus/vapid-dev.env; ... go run . -env dev.env )`로 다시) · 개발 worker(`-env local.env`) · 8011 test1(12-10 `--force`로 다시 켬) · 8021 vite는 재부팅 뒤 안 켬
- 공유 구역 크기 조절 뒤 칸 수 안 바뀜(12-08 신고) = 덮어둠 → `BACKLOG.md` ZQ1

## 운영 상태 (12-09 확인)
- 지금 코드 = `apps/core`(`cmd/supervisor` · `cmd/worker` · `cmd/updater`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도". 빌드 = `scripts/build.sh <폴더> [supervisor worker frontend-react updater] [--os windows]`(대상 생략 = supervisor worker frontend-react) → `REF-build-scripts.md` · 지금 태그 줄 = `SUPERVISOR-FLING-261210` · `WORKER-FLING-261210`(12-10 19시 `261210-fling` 빌드, 다음 빌드 때 바꿀 것)
- **지금 떠 있는 것**: test3 8013 = **`nexus-supervisor` 서비스**(`build/supervisor.env`, DB `nexus_build_supervisor`, 빌드 **`build/261210-fling` = master `a271ab6`(태그 `supervisor-261210-fling`), 12-10 22:30 교체**, goose v11) · `nexus-worker`(이 PC) = `261210-fling/worker`, 집 서버 `wss://nexus.irony1090.app`에 붙음 · **보관 터미널 `worker -hold` 4개 = `261209-push` 1·`261209-label` 3**(그 폴더는 지우지 않음) · 집 서버 = **`261210-fling` 묶음(12-10 19시대 배포)** · 개발 supervisor 8022(위 "개발 환경" 줄) · 개발 worker(`-env local.env`) · test1 vite 8011. **`build/`** = 최신 3벌(`261210-fling`·`261209-push`·`261209-move`, 각 linux·-win·home-update) + `261209-label`(linux만, 보관 터미널이 씀). **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- 8022 다시 켜는 법 = PID로 `supervisor`와 부모 `go` 끄고(`/proc/<pid>/cwd`가 `cmd/supervisor`인지 확인) `cmd/supervisor`에서 `CLAUDE*`·`HERDR_*` 빼고 `setsid nohup go run . -env dev.env > log/supervisor.log` · 개발 worker = `cmd/worker`에서 `go run . -env local.env`(8022가 다시 켜지면 스스로 다시 붙음) · 그 전 기록 = `history/current-archive-15.md`
- **git**: **평소 = 파트 브랜치 -> dev(`--no-ff`), push = dev만. master = 배포할 최종 빌드가 완성됐을 때만 dev 머지 + 태그**(MEMORY "git 브랜치"). **12-10 밤 push 끝: GitHub dev = `9c950ca` · master = `a271ab6` · 태그 `supervisor-261210-fling`**. **12-11: dev = CT 머지 `7840952` + vault 커밋(push 전, GitHub dev는 `9c950ca`)**, 지금 작업 폴더 = dev. TD1 코드를 고치게 되면 dev에서 새 브랜치(`fix/touch-drag`)를 냄. 원격 = ssh + `id_irony1090`(메모리 `git_remote_push`). 푸시는 요청 때만 · 커밋 제외 = `apps/core/cmd/irony/`·`cmd/worker/test.env`·`cmd/worker/log/`·user vault · **커밋 메시지는 제목 다음 줄을 비울 것**(12-10 본문이 제목에 붙어 다시 만듦)
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 없으면 `apps/frontend-react`에서 `CLAUDE*`·`HERDR_*` 변수 빼고 `PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8011 --bypass-lock`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/supervisor/api-run.sh`(5051, 시험 이름 인자로 하나만) · `pkill`·`killall` 금지 · `journalctl -u nexus-supervisor`·옛 `-u nexus-desk` 출력을 그대로 붙이지 않음(옛 빌드 로그에는 아직 DB 비밀번호가 남아 있음) · 에이전트는 vault·git 금지 · 커밋은 파트 단위로 물음 · 마이그레이션 번호는 착수 때 실제 다음 번호로
- **herdr 칸**: `w7:pE`(오른쪽) = CT 시험 `ct1`(Sonnet xhigh, 12-11 00:23 끝, 칸은 켜 둔 채) — 그 전 `fl6f`·`fl4`·`fl3`(FL, 끝). 내 세션 = `w7:p1`. 새로 켜는 법·대기 함정 = 메모리 `herdr_agent_usage.md`(칸 지시문은 scratchpad라 재부팅 때 사라짐, 다시 쓰기 전 `/exit` 뒤 새로 켬)
- 고치지 않고 모아 둔 것: vite 화면 JS 1.5MB 경고 · `dbTail`은 잘못된 바이트가 많으면 4096바이트를 조금 넘을 수 있음(`text` 칸이라 무해)
- **외부 접속**: test1 = https://test1.falinux.com(8011 vite) · test3 = 8013 · 8012 = 12-07 밤 비어 있음(옛 test2 개발 supervisor 자리, 지금 개발 supervisor = 127.0.0.1:8022) → `REF-external-access.md`
- **API 키가 든 파일(남에게 넘기지 말 것)**: `build/supervisor.env.bak-261123`(chmod 600) · `build/worker-261123.log`(평문 줄)
- 남은 흔적(임시 DB·확인용 노드·VM `nexus-win`, 정리 여부 사용자 미정) → `history/current-archive-15.md` 끝
- 열린 것(꺼낼 때만): 집 서버 Caddy `atcha` 도메인 → `REF-home-direct.md` "도메인 추가 절차"
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만)
- 옛 줄 원문: 12-07 밤 내린 11-02 운영 상태·옛 포인터·Vue 시절 유지 사항 → `history/current-archive-14.md` / 그 전 → `INDEX-current-archive.md`

## 현재 날짜
2026-12-11

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

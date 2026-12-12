# REF — 집 서버 배포: updater 이후 (2026-11-03 신설)

> 12-10: 아래 빌드별 "test3 교체" 줄의 `CURR/desk`·`nexus-desk`는 그 전 이름. 지금 = `CURR/supervisor`·`nexus-supervisor` → `REF-test3-service.md`

> → 이력 `history/home-deploy-updater.md` · 묶음 12-07~12-09 낮(이동 모드·이름표) `REF-home-deploy-updater-1207.md` · 묶음 12-04~12-06 `REF-home-deploy-updater-1204.md` · 묶음 11-12~11-24 `REF-home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `REF-home-deploy-updater-1105.md` · updater 도입·설치(11-03~11-04 묶음·updater 교체) `REF-home-deploy-updater-setup.md` · 그 전 수동 묶음(drag 등) `REF-home-deploy.md` · updater 구현 `REF-update-p4.md` · 진행 `CURRENT.md`
> 서버 PC 폴더 = `C:\Nexus`(supervisor `localhost:8013`, 작업 `Nexus`). 묶음 위치 = `build/home-update/`(git 제외)

## 묶음 규칙: 갈아치우기 (2026-11-08 사용자 "앞으로는 A로")
- **다음 묶음부터** `steps.json`의 `"uses"` 다음 줄에 `"replace": ["nexus-steps", "web"]`를 넣어 만든다(지난 묶음 것을 승계할 때도 이 줄이 있는지 확인)
- 근거: 집 서버 updater `UPDATER-FILES-261104`가 갈아치우기 지원 · 두 폴더 모두 updater 거절 조건에 안 걸림 · 단계 스크립트는 staging 사본으로 실행(`cmd/updater/job.go` `script`)이라 copy 중 `nexus-steps/`를 비워도 됨 · 지운 파일은 backup -> restore로 되돌아옴 · `web/`에 쌓인 옛 해시 assets 정리. 설계 → `REF-update-replace.md`
- 주의: 두 폴더에 묶음에 없는 파일을 손으로 넣었다면 지워짐(백업은 남음, `*.old-*`는 남김)
- **Claude가 Chrome으로 대신 올리기는 안 됨**(12-11 밤 확인): Claude in Chrome의 파일 올리기 도구는 한 번에 10MB까지라 `supervisor.exe`(28MB)를 못 올리고, 폴더째 올리기도 어려움 + 사용자 크롬이 꺼져 있으면 연결 없음 -> 업로드·배포는 사용자, Claude는 배포 뒤 curl 확인


## 12-12 낮 종료하고 닫기·목록 상태 칩 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261212-killclose/`(파일 175개, 50M): `build/261212-killclose-win`의 `supervisor.exe`(태그 `SUPERVISOR-KILLCLOSE-261212`) · `worker.exe`(`WORKER-KILLCLOSE-261212`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-ClxtFFq9.js` = test3용 `build/261212-killclose`과 같음) + `261211-webgl`의 `steps.json`·`nexus-steps/` 그대로. `updstore.Check` 오류 0
- 내용 = master 태그 `supervisor-261212-killclose`(`4e5fac9`, **push 안 함**): 탁자 첫 종료 창 "종료하고 닫기" · 모아 보기 목록 터미널 상태 칩 · **서버 `procCard.go`·`process.go` 변경**(치운 종료 중 카드는 끝날 때까지 남김) → `REF-react-rework-s2.md` "닫기" · `history/process-kill.md` "12-12". **마이그레이션·env 없음, 로그아웃 없음**
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-ClxtFFq9.js`(nexus·direct), 직전 `index-BlpcICXN.js` = `text/html`(갈아치우기) · 사용자: X -> "종료하고 닫기"가 보이는지, 닫은 셸이 모아 보기 목록에 흐린 `종료 중`으로 있다가 사라지는지
- **결과(12-12 13시대)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-ClxtFFq9.js`(nexus·direct) · 새 js 200 `text/javascript` · 직전 `index-BlpcICXN.js` = `text/html`(갈아치우기) · `/api/users/session` 401(서버 뜸) — Claude가 curl로 확인
- **test3 교체 = 12-12 13:11 끝**(Claude, 사용자 "test3는 새로바꿔주고"): `build/CURR/{supervisor,worker}` -> `261212-killclose`, 서비스 둘 active(실행 파일 = `261212-killclose`) · 8013 `index-ClxtFFq9.js` · API 401 · worker 로그 `등록 완료, 접속 성공 wss://nexus.irony1090.app` · 보관 터미널(`261210-fling/worker -hold`) 그대로 돎
- `build/` 정리: 가장 옛 `261210-fling`은 보관 터미널이 써서 남기고 `261211-nametag` 세 벌을 지움(쓰는 프로세스 0 확인) -> 남은 것 `261212-killclose`·`261211-webgl`·`261210-fling`

## 12-11 밤 터미널 WebGL 그리기 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261211-webgl/`(파일 175개, 50M): `build/261211-webgl-win`의 `supervisor.exe`(태그 `SUPERVISOR-WEBGL-261211`) · `worker.exe`(`WORKER-WEBGL-261211`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-BlpcICXN.js` + 새 조각 `addon-webgl-C4fcoTfH.js` = test3용 `build/261211-webgl`과 같음) + `261211-nametag`의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로(web 밖 파일 목록 같음). `updstore.Check` 오류 0
- 내용 = master 태그 `supervisor-261211-webgl`(`0a4bdb9`, 12-11 밤 dev·master·태그 push 끝): H2 터미널 WebGL 그리기 + 축소 지도 끌기 비용(G7) + 설정 "터미널 그리기" → `REF-term-webgl.md`·`REF-term-webgl-build.md`. **프론트만 바뀜(서버 Go 코드 변경 없음), 마이그레이션·env 없음, 로그아웃 없음**
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-BlpcICXN.js`(nexus·direct), `addon-webgl-C4fcoTfH.js` 200, 직전 `index-CDj93mQw.js` = `text/html`(갈아치우기) · 사용자: 터미널이 WebGL로 그려지는지(설정 "터미널 그리기"가 보임)
- test3 교체(사용자 요청 때) = `cd build/CURR && ln -sfn ../261211-webgl/supervisor supervisor && ln -sfn ../261211-webgl/worker worker` -> `systemctl --user restart nexus-supervisor nexus-worker` -> 8013 `index-BlpcICXN.js` · worker 로그 `접속 성공` · 보관 터미널(`261210-fling/worker -hold`) 다시 붙음
- **결과(12-11 밤)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-BlpcICXN.js`(nexus·direct) · 새 js·`addon-webgl-C4fcoTfH.js` 200 `text/javascript` · 직전 `index-CDj93mQw.js` = `text/html`(갈아치우기) · `/api/users/session` 401(서버 뜸) — Claude가 curl로 확인
- **test3 교체 = 12-11 21시대 끝**(Claude, 사용자 "test3바로 적용해줘"): `build/CURR/{supervisor,worker}` -> `261211-webgl`, 서비스 둘 active(실행 파일 = `261211-webgl`) · 8013 `index-BlpcICXN.js` · `addon-webgl-C4fcoTfH.js` 200 · API 401 · worker 로그 `등록 완료, 접속 성공 wss://nexus.irony1090.app`
- `build/` 정리: `261209-push` 세 벌 지움(쓰는 프로세스 0 확인) -> 남은 것 `261211-webgl`·`261211-nametag`·`261210-fling`

## 12-11 이름표·배율 125%·손님 터미널 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261211-nametag/`(파일 174개, 50M): `build/261211-nametag-win`의 `supervisor.exe`(태그 `SUPERVISOR-NAMETAG-261211`) · `worker.exe`(`WORKER-NAMETAG-261211`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-CDj93mQw.js` = test3용 `build/261211-nametag`과 같음) + `261210-fling`의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로(diff 같음)
- 내용 = master 태그 `supervisor-261211-nametag`: CT NL3(이름표 오른쪽 위)·TR2(잡은 쪽 고정)·NL4(보이는 부분 오른쪽 위)·TD1(터치 머리 띠 끌기) → `REF-card-touch.md`·`REF-card-touch-nametag.md`·`REF-card-touch-td1.md` · ZM1(최대 배율 125%)·GT1(손님에게 터미널 내용, **서버 `processApi.go` 변경**) → `REF-card-touch-nametag.md` 시험 결과 줄·`REF-react-rework-s4.md` 초대-5. **마이그레이션·env 없음, 로그아웃 없음**
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-CDj93mQw.js`(nexus·direct), 직전 `index-BAUqT7SF.js` = `text/html`(갈아치우기) · 사용자: 손님 링크로 터미널 내용이 보이는지, 배율이 125%에서 멈추는지
- **결과(12-11 14:4x)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-CDj93mQw.js`(nexus·direct) · 새 js 200 `text/javascript` · 직전 `index-BAUqT7SF.js` = `text/html`(갈아치우기) · `/api/users/session` 401(서버 뜸) — Claude가 curl로 확인
- test3 교체 = **12-11 14:25 끝**(Claude, 사용자 "좋아 진행"): `build/CURR/{supervisor,worker}` -> `261211-nametag`, 서비스 둘 active · 8013 `index-CDj93mQw.js` · API 401 · worker 로그 `등록 완료, 접속 성공 wss://nexus.irony1090.app` · 보관 터미널 3개 다시 붙음(`261210-fling/worker -hold`로 계속 돎 = **그 폴더 지우지 말 것**)
- `build/` 정리: `261209-move` 세 벌 지움(쓰는 프로세스 0 확인) -> 남은 것 `261211-nametag`·`261210-fling`·`261209-push`

## 12-10 저녁 서버 이름·던져 맞추기 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261210-fling/`(파일 174개, 50M): `build/261210-fling-win`의 `supervisor.exe`(태그 `SUPERVISOR-FLING-261210`) · `worker.exe`(`WORKER-FLING-261210`) · `web/`(`index-BAUqT7SF.js` = test3용 `build/261210-fling`과 같음) + **`261209-label`의 `steps.json`·`nexus-steps/`**(`vapidenv` 단계·`02-vapid-env.ps1`·`vapid.env` 뺌 — 지난 묶음에서 정한 대로, 갈아치우기로 서버의 `vapid.env`도 지워짐). `updstore.Check` 오류 0
- 내용 = master 태그 `supervisor-261210-fling`(`a271ab6`): RN(서버 이름 desk -> supervisor) → `history/rename-supervisor.md` · FL(던져 맞추기, FL-6 포함) → `REF-fling.md`·`REF-fling-area.md`
- **마이그레이션 2개(00010 구역 나눔 방향·t/b 칸, 00011 카드 영역 기억, goose v9 -> v11)** — supervisor가 시작할 때 적용, `01-dbdump`가 먼저 덤프. 되돌리기는 파일만(DB는 v11로 남음, 더한 칸·제약만이라 옛 바이너리도 뜰 것으로 봄 — 못 봄)
- **배포하면 모든 기기가 한 번 로그아웃됨**(RN: 쿠키 `desk_sid` -> `supervisor_sid`). env 키 이름은 그대로(`SUPERVISOR_*`는 시험용 PURGE·ORPHAN 값뿐이라 집 env에 없음)
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-BAUqT7SF.js`(nexus·direct), 직전 `index-Dubd1gA7.js` = `text/html`(갈아치우기), 서버 `C:\Nexus\nexus-steps\vapid.env` 없어짐(사용자) · 푸시는 `supervisor.env`에 이미 키가 있어 그대로
- **결과(12-10 19시대)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-BAUqT7SF.js`(nexus·direct) · 새 js 200 `text/javascript` · 직전 `index-Dubd1gA7.js` = `text/html`(갈아치우기) · `/sw.js` 200 · `/api/users/session`·`/api/boards` 401(서버 뜸, 로그인 필요) — Claude가 curl로 확인. 집 DB goose 버전·`vapid.env` 지워짐은 이 PC에서 못 봄
- test3 교체(사용자 요청 때) = `cd build/CURR && ln -sfn ../261210-fling/supervisor supervisor && ln -sfn ../261210-fling/worker worker` -> `systemctl --user restart nexus-supervisor nexus-worker` -> 8013 `index-BAUqT7SF.js` · goose v11(DB `nexus_build_supervisor`) 확인 · test3도 한 번 로그아웃됨. **12-10 22:30 교체 끝**(Claude, 사용자 요청): 서비스 둘 active · 8013 새 해시 · API 401 · goose 9 -> 11 · worker 로그 `등록 완료, 접속 성공 wss://nexus.irony1090.app`

## 12-09 밤 웹 푸시·간이 이동 단추 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261209-push/`(파일 174개 -> 12-10 `vapidenv` 단계 넣어 176개, 50M): `build/261209-push-win`의 `supervisor.exe`(태그 `SUPERVISOR-PUSH-261209`) · `worker.exe`(`WORKER-PUSH-261209`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-Dubd1gA7.js` = test3용 `build/261209-push`와 같음, `sw.js`·`manifest.webmanifest`·아이콘 새로 들어감) + `261209-label`의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로(diff 같음). updater·deskmove 제외
- 내용 = master 태그 `supervisor-261209-push`(`505dd2f`): 웹 푸시 알림(WP1~WP7) → `REF-web-push.md` · 간이 이동 단추 → `REF-quick-move.md`
- **처음으로 마이그레이션 들어감(00009 push, goose v8 -> v9)** — supervisor가 시작할 때 적용. `01-dbdump`가 먼저 덤프함. 되돌리기(restore)는 파일만 옛것으로 — DB는 v9로 남음(옛 바이너리가 v9 DB에서 뜨는지 못 봄, 문제면 덤프로 되돌림)
- **`vapidenv` 단계(12-10 0시, WP8 — K3(넣는 방법) = 묶음 단계)**: copy 뒤·start 앞 `nexus-steps/02-vapid-env.ps1`(ASCII만)이 staging의 `nexus-steps/vapid.env`(키 2줄 + `VAPID_SUBJECT=https://nexus.irony1090.app`)를 `C:\Nexus\supervisor.env`에 넣음 — 없는 줄은 덧붙이고 빈 값은 채움, **이미 다른 키 값이 있으면 안 바꾸고 그만둠**(키는 바꾸면 안 됨), 같으면 아무것도 안 함, 고치기 전 `supervisor.env.bak-<DEPLOY_ID>`, UTF-8 BOM 없이. **실패해도 WARN만 찍고 exit 0**(이 단계가 실패하면 서버가 꺼진 채 남으므로 — 그땐 웹 푸시만 "쓸 수 없음"). 이 PC에 PowerShell이 없어 실행 시험 못 함(`steps.json`은 `updstore.Check` 오류 0 · 스크립트 파일 있음 확인)
- **키가 묶음 안(`nexus-steps/vapid.env`, 600)과 배포 뒤 서버 `C:\Nexus\nexus-steps\vapid.env`에 남음** — 묶음 폴더를 남에게 넘기지 말 것. **다음 묶음은 `vapidenv` 단계·`02-vapid-env.ps1`·`vapid.env`를 빼고 만든다**(단계는 `261209-label` 것을 승계) → 갈아치우기로 서버의 `vapid.env`도 지워짐
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-Dubd1gA7.js`(nexus·direct), 직전 `index-v3H109O-.js` = `text/html`(갈아치우기), `/sw.js`·`/manifest.webmanifest` 200 · 사용자: 종 → 설정에서 [받기]가 보이는지("쓸 수 없음"이면 updater 출력의 `vapidenv` WARN 줄을 봄)
- test3 교체(사용자 요청 때) = `cd build/CURR && ln -sfn ../261209-push/supervisor desk && ln -sfn ../261209-push/worker worker` -> `systemctl --user restart nexus-desk nexus-worker` -> 8013 `index-Dubd1gA7.js` 확인 · goose v9 확인(DB `nexus_build_desk`) · test3 `build/desk.env`에 VAPID 3줄 넣음(12-10, 백업 `desk.env.bak-261210`, SUBJECT `https://test3.falinux.com`) = 교체하면 푸시 켜짐

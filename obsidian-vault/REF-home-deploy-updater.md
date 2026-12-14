# REF — 집 서버 배포: updater 이후 (2026-11-03 신설)

> 12-10: 아래 빌드별 "test3 교체" 줄의 `CURR/desk`·`nexus-desk`는 그 전 이름. 지금 = `CURR/supervisor`·`nexus-supervisor` → `REF-test3-service.md`

> → 이력 `history/home-deploy-updater.md` · 묶음 12-09 밤~12-10(웹 푸시·던져 맞추기) `REF-home-deploy-updater-1209.md` · 묶음 12-07~12-09 낮(이동 모드·이름표) `REF-home-deploy-updater-1207.md` · 묶음 12-04~12-06 `REF-home-deploy-updater-1204.md` · 묶음 11-12~11-24 `REF-home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `REF-home-deploy-updater-1105.md` · updater 도입·설치(11-03~11-04 묶음·updater 교체) `REF-home-deploy-updater-setup.md` · 그 전 수동 묶음(drag 등) `REF-home-deploy.md` · updater 구현 `REF-update-p4.md` · 진행 `CURRENT.md`
> 서버 PC 폴더 = `C:\Nexus`(supervisor `localhost:8013`, 작업 `Nexus`). 묶음 위치 = `build/home-update/`(git 제외)

## 묶음 규칙: 갈아치우기 (2026-11-08 사용자 "앞으로는 A로")
- **다음 묶음부터** `steps.json`의 `"uses"` 다음 줄에 `"replace": ["nexus-steps", "web"]`를 넣어 만든다(지난 묶음 것을 승계할 때도 이 줄이 있는지 확인)
- 근거: 집 서버 updater `UPDATER-FILES-261104`가 갈아치우기 지원 · 두 폴더 모두 updater 거절 조건에 안 걸림 · 단계 스크립트는 staging 사본으로 실행(`cmd/updater/job.go` `script`)이라 copy 중 `nexus-steps/`를 비워도 됨 · 지운 파일은 backup -> restore로 되돌아옴 · `web/`에 쌓인 옛 해시 assets 정리. 설계 → `REF-update-replace.md`
- 주의: 두 폴더에 묶음에 없는 파일을 손으로 넣었다면 지워짐(백업은 남음, `*.old-*`는 남김)
- **Claude가 Chrome으로 대신 올리기는 안 됨**(12-11 밤 확인): Claude in Chrome의 파일 올리기 도구는 한 번에 10MB까지라 `supervisor.exe`(28MB)를 못 올리고, 폴더째 올리기도 어려움 + 사용자 크롬이 꺼져 있으면 연결 없음 -> 업로드·배포는 사용자, Claude는 배포 뒤 curl 확인


## 12-14 밤(23시) 송신 키 이름·키 상자 Esc 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261214-pushkey/`(파일 175개): `build/261214-pushkey-win`의 `supervisor.exe`(`SUPERVISOR-PUSHKEY-261214`) · `worker.exe`(`WORKER-PUSHKEY-261214`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-AwSGjhFD.js` = test3용과 같음) + `261214-guide`의 `steps.json`·`nexus-steps/` 그대로. `updstore.Check` 오류 0
- 내용 = master 태그 `supervisor-261214-pushkey`(`b7dbe4c`): 송신 키 변수 이름 `NEXUS_PUSH_KEY`(화면 기본 이름·보내기 예·Stop 훅 예 + `NEXUS_PUSH_LINK`) · PK-B1(키 상자 닫으면 Esc 안 먹음) → `history/web-push.md` "12-14 밤". **프론트만 바뀜(서버 Go 변경 없음), 마이그레이션·env 없음, 로그아웃 없음**
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-AwSGjhFD.js`, 직전 `index-Cd142dGI.js` = `text/html`
- test3 교체(사용자 요청 때) = `cd build/CURR && ln -sfn ../261214-pushkey/supervisor supervisor && ln -sfn ../261214-pushkey/worker worker` -> `systemctl --user restart nexus-supervisor nexus-worker`
- `build/` 정리: `261212-killclose` 세 벌 지움(쓰는 프로세스 0) -> 남은 것 `261214-pushkey`·`261214-guide`·`261212-stretch`(보관 터미널 5개가 `261212-stretch/worker`로 돎 = 지우지 말 것)

## 12-14 밤 공개 페이지·전역 환경 변수·알림 눌러 카드로·서비스 안내 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261214-guide/`(파일 175개, 52M): `build/261214-guide-win`의 `supervisor.exe`(`SUPERVISOR-GUIDE-261214`) · `worker.exe`(`WORKER-GUIDE-261214`, worker 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-Cd142dGI.js` = test3용 `build/261214-guide`와 같음) + `261212-stretch`의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로. `updstore.Check` 오류 0
- 내용 = master 태그 `supervisor-261214-guide`(`c10de34`): PP(공개 페이지 `/page/{주소}`)·AL(관리 탁자 목록 셋)·AU(주소 기억)·NX(`NEXUS_` 허용)·AR(자리 되돌리기) → `REF-public-page.md` · GE(전역 환경 변수)·AF·AM·MB1 → `REF-global-env.md` · NJ(알림 눌러 카드로) → `REF-push-jump.md` · SG(서비스 안내 `/page/guide`) → `REF-public-page.md`. **서버 Go 변경 많음 + 마이그레이션 2개(00012 `site_pages`, 00013 `global_env`, goose v11 -> v13)** — supervisor가 시작할 때 적용, `01-dbdump`가 먼저 덤프. 되돌리기는 파일만(DB는 v13으로 남음, 새 표만 더해서 옛 바이너리도 뜰 것으로 봄 — 못 봄). env 새 줄 없음(`NEXUS_PUSH_URL` 자동은 지금 `PUBLIC_URL`). 로그아웃 없음
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-Cd142dGI.js`(nexus·direct), 직전 `index-D_txcnL-.js` = `text/html`(갈아치우기) · `/page/guide` = 404(페이지 만들기 전) · 사용자: `/admin`에 목록 셋(회원·장비·페이지)·환경 변수 카드, 알림 눌러 카드로 이동
- **결과(12-14 22:3x)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-Cd142dGI.js` · 새 js 200 `text/javascript` · 직전 `index-D_txcnL-.js` = `text/html` · API 401 · `/page/guide` 404(페이지 없음) — Claude가 curl로 확인. `worker.exe.old-20261214-222847`이 남음 = prune 단계가 "쓰는 중"이라 건너뜀(옛 worker로 도는 보관 터미널 추정) -> 지워도 됨, 쓰는 중이면 Windows가 안 지우게 막음, 다음 배포 prune이 다시 지움
- **test3 교체 = 12-14 22:28 끝**(Claude, 사용자 "test3 새빌드로 바꿔줘"): `build/CURR/{supervisor,worker}` -> `261214-guide`, 서비스 둘 active · 8013 `index-Cd142dGI.js` · API 401 · `/page/guide` 404(페이지 없음) · DB `nexus_build_supervisor` goose v13 · worker 로그 `등록 완료, 접속 성공 wss://nexus.irony1090.app` · **보관 터미널 6개가 `261212-stretch/worker -hold`로 계속 돎 = 그 폴더 지우지 말 것**
- `build/` 정리: `261210-fling` 세 벌 지움(보관 터미널이 더는 안 씀 = 쓰는 프로세스 0 확인) -> 남은 것 `261214-guide`·`261212-stretch`·`261212-killclose`

## 12-12 밤 터미널 오른쪽 빈 띠 없앰(V1) 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261212-stretch/`(파일 175개, 50M): `build/261212-stretch-win`의 `supervisor.exe`(`SUPERVISOR-STRETCH-261212`) · `worker.exe`(`WORKER-STRETCH-261212`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-D_txcnL-.js` = test3용과 같음) + `261212-killclose`의 `steps.json`·`nexus-steps/` 그대로. `updstore.Check` 오류 0
- 내용 = master 태그 `supervisor-261212-stretch`(`3ad0346`): WebGL 터미널 화면을 DOM 폭만큼 가로로 늘림(V1) → `REF-term-webgl-build.md` "V1". **프론트만 바뀜, 마이그레이션·env 없음, 로그아웃 없음**
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-D_txcnL-.js`(nexus·direct), 직전 `index-ClxtFFq9.js` = `text/html` · 사용자: 서피스에서 터미널이 꽉 차는지
- **결과(12-12 밤)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-D_txcnL-.js`(nexus·direct) · 새 js 200 `text/javascript` · 직전 `index-ClxtFFq9.js` = `text/html` · API 401 — Claude가 curl로 확인
- **test3 교체 = 12-12 23:23 끝**(Claude, 사용자 "배포도 같이"): `build/CURR/{supervisor,worker}` -> `261212-stretch`, 서비스 둘 active · 8013 `index-D_txcnL-.js` · API 401 · worker `접속 성공` · 보관 터미널(`261210-fling/worker -hold`) 그대로
- `build/` 정리: `261210-fling`은 보관 터미널이 써서 남기고 `261211-webgl` 세 벌 지움(쓰는 프로세스 0) -> 남은 것 `261212-stretch`·`261212-killclose`·`261210-fling`

## 12-12 낮 종료하고 닫기·목록 상태 칩 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261212-killclose/`(파일 175개, 50M): `build/261212-killclose-win`의 `supervisor.exe`(태그 `SUPERVISOR-KILLCLOSE-261212`) · `worker.exe`(`WORKER-KILLCLOSE-261212`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-ClxtFFq9.js` = test3용 `build/261212-killclose`과 같음) + `261211-webgl`의 `steps.json`·`nexus-steps/` 그대로. `updstore.Check` 오류 0
- 내용 = master 태그 `supervisor-261212-killclose`(`4e5fac9`, 12-12 dev·master·태그 push 끝): 탁자 첫 종료 창 "종료하고 닫기" · 모아 보기 목록 터미널 상태 칩 · **서버 `procCard.go`·`process.go` 변경**(치운 종료 중 카드는 끝날 때까지 남김) → `REF-react-rework-s2.md` "닫기" · `history/process-kill.md` "12-12". **마이그레이션·env 없음, 로그아웃 없음**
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

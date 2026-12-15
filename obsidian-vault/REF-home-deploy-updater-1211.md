# REF — 집 서버 배포: updater 묶음 12-11~12-12 낮 (12-14 `REF-home-deploy-updater.md`에서 분리)

> → 이력 `history/home-deploy-updater-1211.md` · 최근 묶음·묶음 규칙 `REF-home-deploy-updater.md` · 묶음 12-09 밤~12-10 `REF-home-deploy-updater-1209.md` · 진행 `CURRENT.md`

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

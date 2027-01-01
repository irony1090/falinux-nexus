# REF — 집 서버 배포: updater 이후 (2026-11-03 신설)

> 12-10: 아래 빌드별 "test3 교체" 줄의 `CURR/desk`·`nexus-desk`는 그 전 이름. 지금 = `CURR/supervisor`·`nexus-supervisor` → `REF-test3-service.md`

> → 이력 `history/home-deploy-updater.md` · 묶음 12-27~12-30 낮(탭 포커스·에이전트·환경 변수·글자 늘어남) `REF-home-deploy-updater-1230.md` · 묶음 12-22~12-25(영역 아래 띠·단축키·알약 포커스) `REF-home-deploy-updater-1225.md` · 묶음 12-15~12-19(내 장비 탭·몸짓·기준 배율) `REF-home-deploy-updater-1219.md` · 묶음 12-12 밤~12-14(V1 빈 띠·공개 페이지·송신 키) `REF-home-deploy-updater-1214.md` · 묶음 12-11~12-12 낮(이름표·WebGL·종료하고 닫기) `REF-home-deploy-updater-1211.md` · 묶음 12-09 밤~12-10(웹 푸시·던져 맞추기) `REF-home-deploy-updater-1209.md` · 묶음 12-07~12-09 낮(이동 모드·이름표) `REF-home-deploy-updater-1207.md` · 묶음 12-04~12-06 `REF-home-deploy-updater-1204.md` · 묶음 11-12~11-24 `REF-home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `REF-home-deploy-updater-1105.md` · updater 도입·설치(11-03~11-04 묶음·updater 교체) `REF-home-deploy-updater-setup.md` · 그 전 수동 묶음(drag 등) `REF-home-deploy.md` · updater 구현 `REF-update-p4.md` · 진행 `CURRENT.md`
> 서버 PC 폴더 = `C:\Nexus`(supervisor `localhost:8013`, 작업 `Nexus`). 묶음 위치 = `build/home-update/`(git 제외)

## 묶음 규칙: 갈아치우기 (2026-11-08 사용자 "앞으로는 A로")
- **다음 묶음부터** `steps.json`의 `"uses"` 다음 줄에 `"replace": ["nexus-steps", "web"]`를 넣어 만든다(지난 묶음 것을 승계할 때도 이 줄이 있는지 확인)
- 근거: 집 서버 updater `UPDATER-FILES-261104`가 갈아치우기 지원 · 두 폴더 모두 updater 거절 조건에 안 걸림 · 단계 스크립트는 staging 사본으로 실행(`cmd/updater/job.go` `script`)이라 copy 중 `nexus-steps/`를 비워도 됨 · 지운 파일은 backup -> restore로 되돌아옴 · `web/`에 쌓인 옛 해시 assets 정리. 설계 → `REF-update-replace.md`
- 주의: 두 폴더에 묶음에 없는 파일을 손으로 넣었다면 지워짐(백업은 남음, `*.old-*`는 남김)
- **`-win` 폴더는 남기지 않음**(12-15 사용자): `build/<이름>-win`은 묶음 재료일 뿐(묶음 = 같은 파일 + `steps.json`·`nexus-steps/`) → 묶음을 만들고 `diff -r`로 같음을 확인한 뒤 지운다. `build/`에 남는 한 벌 = `<이름>`(linux, test3용) + `home-update/<이름>`, 최신 3벌
- **Claude가 Chrome으로 대신 올리기는 안 됨**(12-11 밤 확인): Claude in Chrome의 파일 올리기 도구는 한 번에 10MB까지라 `supervisor.exe`(28MB)를 못 올리고, 폴더째 올리기도 어려움 + 사용자 크롬이 꺼져 있으면 연결 없음 -> 업로드·배포는 사용자, Claude는 배포 뒤 curl 확인


## 01-01 가장자리 맞춤 묶음 `270101-edgesnap` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/270101-edgesnap/`(파일 176개, 55M): `supervisor.exe`(`SUPERVISOR-EDGESNAP-270101`) · `worker.exe`(`WORKER-EDGESNAP-270101`) = 둘 다 기능 변경 없음 · `web/`(`index-HXhz96oJ.js`·`index-jKPZ3RQU.css`) + `261231-cardnav`의 `steps.json`·`nexus-steps/`와 같음
- 내용 = master 태그 `supervisor-270101-edgesnap`: `INDEX-edge-snap.md`. **web만 바뀜**, 마이그레이션·env·안내 페이지 변경 없음
- 빌드 확인: 빌드된 실행 파일로 `f24`(es-label·es-phone 빼고) 82 · `f23` fit·off 48 · `f22` label·keys 67 모두 통과(화면은 vite) · 빌드된 web 로그인 화면·페이지 오류 0
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-HXhz96oJ.js`(nexus·direct), 직전 `index-CvgldSmy.js` = `text/html` · `/api/mcp`·`/api/boards` 401
- **결과(01-01 16:41)**: 사용자 updater 배포 끝(d48). 공개 `index.html` = `index-HXhz96oJ.js`(nexus·direct) · js·css 빌드본과 `cmp` 같음 · 직전 js = `text/html` · API 401(nexus) · 이 PC worker 16:41:36 다시 붙음 — Claude가 curl·로그로 확인. 이 PC에서 접속이 가끔 1~15초 늦음 = github도 같음(이 PC 쪽 망으로 추정, 배포와 무관)
- test3 = **링크만**(supervisor 꺼진 채, worker 재시작 안 함) · `-win`·`261230-termstretch` 두 벌 지움(쓰는 프로세스 0)
- 함정: linux·Windows 빌드를 동시에 돌리면 vite 잠금 때문에 화면 빌드 하나가 실패함 -> 실행 파일만 동시에, `frontend-react`는 차례로

## 12-31 카드 라벨·포커스 기록 묶음 `261231-cardnav` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261231-cardnav/`(파일 176개, 55M): `supervisor.exe`(`SUPERVISOR-CARDNAV-261231`) · `worker.exe`(`WORKER-CARDNAV-261231`) = 둘 다 기능 변경 없음 · `web/`(`index-CvgldSmy.js`·`index-jKPZ3RQU.css`) + `261230-termpinch`의 `steps.json`·`nexus-steps/`와 같음
- 내용 = master 태그 `supervisor-261231-cardnav`: `INDEX-card-nav.md`. **web만 바뀜**, 마이그레이션·env·안내 페이지 변경 없음
- 빌드 확인: 빌드된 실행 파일로 `f22-cardnav` 6묶음 146/146 · `f6-keyboard` `samsung` 81/81(화면은 vite) · 빌드된 web 로그인 화면·페이지 오류 0
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-CvgldSmy.js`(nexus·direct), 직전 `index-CuL48W_E.js` = `text/html` · `/api/mcp`·`/api/boards` 401
- **결과(12-31 15:07)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-CvgldSmy.js`(nexus·direct) · html·js·css 빌드본과 `cmp` 같음 · 직전 js = `text/html` · API 401 · 이 PC worker 15:07:49 `direct`로 다시 붙음 — Claude가 curl·로그로 확인
- test3 = **링크만**(supervisor 꺼진 채, worker 재시작 안 함) · `-win`·`261227-tapfocus` 두 벌 지움(쓰는 프로세스 0, 지금 worker·보관 터미널은 모두 `261230-termpinch/worker`)

## 12-30 두 손가락 끊김 묶음 `261230-termpinch` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261230-termpinch/`(파일 176개, 55M): `supervisor.exe`(`SUPERVISOR-TERMPINCH-261230`) · `worker.exe`(`WORKER-TERMPINCH-261230`) = 둘 다 기능 변경 없음 · `web/`(`index-CuL48W_E.js`·`index-jKPZ3RQU.css`) + `261230-termstretch`의 `steps.json`·`nexus-steps/`와 같음
- 내용 = master 태그 `supervisor-261230-termpinch`: PF8 → `REF-agent-place.md` "PF6·PF7"(그 아래 PF8). **web만 바뀜**, 마이그레이션·env·안내 페이지 변경 없음
- 빌드 확인: 빌드된 실행 파일로 `agent.py` 실패 0 · `f6-keyboard` `pinch` 24/24(화면은 vite) · 빌드된 web 로그인 화면·페이지 오류 0
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-CuL48W_E.js`(nexus·direct), 직전 `index-vKo4AGf_.js` = `text/html` · `/api/mcp`·`/api/boards` 401
- **결과(12-30 22:48)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-CuL48W_E.js`(nexus·direct) · js·css 빌드본과 `cmp` 같음 · 직전 js = `text/html` · API 401 · 이 PC worker 22:48:00 `direct`로 다시 붙음 — Claude가 curl·로그로 확인
- test3 = **링크만**(supervisor 꺼진 채) · `-win`·`261230-agentplace` 두 벌 지움(쓰는 프로세스 0)

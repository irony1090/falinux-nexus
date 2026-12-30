# REF — 집 서버 배포: updater 이후 (2026-11-03 신설)

> 12-10: 아래 빌드별 "test3 교체" 줄의 `CURR/desk`·`nexus-desk`는 그 전 이름. 지금 = `CURR/supervisor`·`nexus-supervisor` → `REF-test3-service.md`

> → 이력 `history/home-deploy-updater.md` · 묶음 12-15~12-19(내 장비 탭·몸짓·기준 배율) `REF-home-deploy-updater-1219.md` · 묶음 12-12 밤~12-14(V1 빈 띠·공개 페이지·송신 키) `REF-home-deploy-updater-1214.md` · 묶음 12-11~12-12 낮(이름표·WebGL·종료하고 닫기) `REF-home-deploy-updater-1211.md` · 묶음 12-09 밤~12-10(웹 푸시·던져 맞추기) `REF-home-deploy-updater-1209.md` · 묶음 12-07~12-09 낮(이동 모드·이름표) `REF-home-deploy-updater-1207.md` · 묶음 12-04~12-06 `REF-home-deploy-updater-1204.md` · 묶음 11-12~11-24 `REF-home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `REF-home-deploy-updater-1105.md` · updater 도입·설치(11-03~11-04 묶음·updater 교체) `REF-home-deploy-updater-setup.md` · 그 전 수동 묶음(drag 등) `REF-home-deploy.md` · updater 구현 `REF-update-p4.md` · 진행 `CURRENT.md`
> 서버 PC 폴더 = `C:\Nexus`(supervisor `localhost:8013`, 작업 `Nexus`). 묶음 위치 = `build/home-update/`(git 제외)

## 묶음 규칙: 갈아치우기 (2026-11-08 사용자 "앞으로는 A로")
- **다음 묶음부터** `steps.json`의 `"uses"` 다음 줄에 `"replace": ["nexus-steps", "web"]`를 넣어 만든다(지난 묶음 것을 승계할 때도 이 줄이 있는지 확인)
- 근거: 집 서버 updater `UPDATER-FILES-261104`가 갈아치우기 지원 · 두 폴더 모두 updater 거절 조건에 안 걸림 · 단계 스크립트는 staging 사본으로 실행(`cmd/updater/job.go` `script`)이라 copy 중 `nexus-steps/`를 비워도 됨 · 지운 파일은 backup -> restore로 되돌아옴 · `web/`에 쌓인 옛 해시 assets 정리. 설계 → `REF-update-replace.md`
- 주의: 두 폴더에 묶음에 없는 파일을 손으로 넣었다면 지워짐(백업은 남음, `*.old-*`는 남김)
- **`-win` 폴더는 남기지 않음**(12-15 사용자): `build/<이름>-win`은 묶음 재료일 뿐(묶음 = 같은 파일 + `steps.json`·`nexus-steps/`) → 묶음을 만들고 `diff -r`로 같음을 확인한 뒤 지운다. `build/`에 남는 한 벌 = `<이름>`(linux, test3용) + `home-update/<이름>`, 최신 3벌
- **Claude가 Chrome으로 대신 올리기는 안 됨**(12-11 밤 확인): Claude in Chrome의 파일 올리기 도구는 한 번에 10MB까지라 `supervisor.exe`(28MB)를 못 올리고, 폴더째 올리기도 어려움 + 사용자 크롬이 꺼져 있으면 연결 없음 -> 업로드·배포는 사용자, Claude는 배포 뒤 curl 확인


## 12-30 환경 변수 한 표 묶음 `261230-envlist` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261230-envlist/`(파일 176개, 55M): `supervisor.exe`(`SUPERVISOR-ENVLIST-261230`) · `worker.exe`(`WORKER-ENVLIST-261230`, 기능 변경 없음) · `web/`(`index-BHi74njO.js`) + `261230-agent`의 `steps.json`·`nexus-steps/`와 같음(그때 `updstore` 검사 0)
- 내용 = master 태그 `supervisor-261230-envlist`: 셸 변수 표 하나 + 관리자 환경 변수 카드에 4줄 → `REF-global-env.md` "한 표". **마이그레이션·env 없음**
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-BHi74njO.js`(nexus·direct), 직전 `index-DzMhCiMT.js` = `text/html`
- **결과(12-30 15:50)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-BHi74njO.js`(nexus·direct) · js·css 빌드본과 `cmp` 같음 · 직전 js = `text/html` · API 401 · 이 PC worker 15:50:26 `direct`로 다시 붙음 — Claude가 curl·로그로 확인
- test3 링크 = `261230-envlist`(12-30, 켜지 않음) · `-win`·`261225-pillfocus` 두 벌 지움(쓰는 프로세스 0)

## 12-30 에이전트 간 통신 묶음 `261230-agent` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261230-agent/`(파일 176개, 55M): `supervisor.exe`(`SUPERVISOR-AGENT-261230`) · `worker.exe`(`WORKER-AGENT-261230`, 기능 변경 없음) · `web/`(`index-DzMhCiMT.js`) + `261227-tapfocus`의 `steps.json`·`nexus-steps/` 그대로. `updstore.Check`·`CheckRefs` 문제 0
- 내용 = master 태그 `supervisor-261230-agent`: 에이전트 간 통신 → `REF-agent-mcp.md` · 장비 디렉토리 경로 북마크 → `INDEX-desk-1230.md`. **supervisor 바뀜, 마이그레이션 00014·00015(자동, 칸·표 추가만), 새 env 없음**
- 빌드 확인: linux 실행 파일로 `f21` 87/87 · test3 DB 사본(TEMPLATE)에 띄워 마이그레이션 13 -> 15, 행 수 그대로, 로그인 화면 오류 0
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-DzMhCiMT.js`(nexus·direct), 직전 `index-HCf2ETq6.js` = `text/html` · `/api/mcp` 401(토큰 없이) · `/api/boards` 401
- 배포 뒤 사용자가 할 것 = 안내 `/page/agent` 다시 붙여넣기(원고 `user/site-pages/agent.md`) · 도구는 **배포 뒤 새로 연 터미널부터**(토큰이 셸 env)
- **결과(12-30 14:47)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-DzMhCiMT.js`(nexus·direct) · js·css 빌드본과 `cmp` 같음 · 직전 js = `text/html` · `/api/boards`·`/api/mcp` 401 · `/robots.txt` 200 · `/page/agent` = 새 원고와 같음 · 이 PC worker 14:47:34 `direct`로 다시 붙음 — Claude가 curl·로그로 확인
- `build/` 정리: `-win`·`261222-spotpad`·`261224-shortcuts` 두 벌씩 지움(쓰는 프로세스 0, 사용자 확인) -> 남은 것 `261230-agent`·`261227-tapfocus`(이 PC worker·보관 터미널이 씀 = 지우지 말 것)·`261225-pillfocus`
- **test3 = 링크만 바꿈(12-30, 사용자 "바꾸기만하고 켜지 마")**: `build/CURR/{supervisor,worker}` -> `261230-agent`. supervisor는 꺼 둔 채, worker는 재시작 안 함(`261227-tapfocus`로 계속 돎). 다음에 켜질 때 마이그레이션 13 -> 15

## 12-27 탭 포커스 묶음 `261227-tapfocus` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261227-tapfocus/`(파일 176개, 52M): `supervisor.exe`(`SUPERVISOR-TAPFOCUS-261227`) · `worker.exe`(`WORKER-TAPFOCUS-261227`), 둘 다 코드 변경 없음 · `web/`(`index-HCf2ETq6.js`, linux 빌드의 web 복사) + `261225-pillfocus`의 `steps.json`·`nexus-steps/` 그대로. `updstore.Check`·`CheckRefs` 문제 0(임시 시험)
- 내용 = master 태그 `supervisor-261227-tapfocus`(`bb4007f`, 이번엔 태그가 빌드보다 먼저): 탭 포커스 → `REF-tap-focus.md`. **프론트만 바뀜, 마이그레이션·env 없음**
- 빌드 확인: linux 실행 파일로 `f19`(drag,tap,fix) 166/166(격리 5053), 빌드된 web을 headless로 열어 로그인 화면·페이지 오류 0
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-HCf2ETq6.js`(nexus·direct), 직전 `index-aXpyXrm2.js` = `text/html`
- **결과(12-27 21:46)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-HCf2ETq6.js`(nexus·direct) · js·css 빌드본과 `cmp` 같음 · 직전 js = `text/html` · `/api/boards` 401 · `/robots.txt` 200 · 이 PC worker는 잠깐 8013에 붙었다가 21:44:56 집 서버로 돌아옴 — Claude가 curl·로그로 확인
- **test3 교체 = 12-27 21:48 끝**(사용자 "test3도 바꾸고"): `build/CURR/{supervisor,worker}` -> `261227-tapfocus`, 서비스 둘 active · 8013·test3 주소 `index-HCf2ETq6.js` · API 401 · worker 집 서버에 접속 · 보관 터미널 4개 다시 붙음(`261222-spotpad/worker -hold`로 계속 돎 = 그 폴더 지우지 말 것)
- `-win` 지움(`cmp` 같음 확인 뒤). 최신 3벌 규칙상 가장 옛 벌 = `261222-spotpad`인데 보관 터미널 4개가 linux `worker`를 씀(12-27 확인) = linux 폴더는 못 지움

## 12-25 알약 포커스 묶음 `261225-pillfocus` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261225-pillfocus/`(파일 176개, 52M): `supervisor.exe`(`SUPERVISOR-PILLFOCUS-261225`) · `worker.exe`(`WORKER-PILLFOCUS-261225`), 둘 다 코드 변경 없음 · `web/`(`index-aXpyXrm2.js`, linux 빌드의 web 복사) + `261224-shortcuts`의 `steps.json`·`nexus-steps/` 그대로. `updstore.Check`·`CheckRefs` 문제 0(임시 시험)
- 내용 = master 태그 `supervisor-261225-pillfocus`(dev `9155dd0`): 알약 포커스 · 이동 모드 기본 키 왼쪽 Shift → `REF-pill-focus.md`. **프론트만 바뀜, 마이그레이션·env 없음**
- 빌드 확인: linux 실행 파일로 `f18`(enter,roles) 69/69(격리 5051), 빌드된 web을 headless로 열어 로그인 화면·페이지 오류 0
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-aXpyXrm2.js`(nexus·direct), 직전 `index-CUwQJENm.js` = `text/html`
- **결과(12-25)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-aXpyXrm2.js`(nexus·direct) · js·css 빌드본과 `cmp` 같음 · 직전 js = `text/html` · `/api/boards` 401 · `/robots.txt` 200 · 이 PC worker는 배포로 끊긴 동안 잠깐 8013에 붙었다가 08:40:29 집 서버로 돌아옴 — Claude가 curl·로그로 확인
- **test3 교체 = 12-25 08:41 끝**(사용자 "test3도 바꾸고"): `build/CURR/{supervisor,worker}` -> `261225-pillfocus`, 서비스 둘 active · 8013·test3 주소 `index-aXpyXrm2.js` · API 401 · worker 집 서버에 접속 · 보관 터미널 4개 다시 붙음(`261222-spotpad/worker -hold`로 계속 돎 = 그 폴더 지우지 말 것)
- `-win` 지움(`cmp` 같음 확인 뒤). `261219-basezoom` 두 벌도 지움(쓰는 프로세스 0, 사용자 확인)

## 12-24 단축키·설정 창 묶음 `261224-shortcuts` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261224-shortcuts/`(파일 176개, 52M): `supervisor.exe`(`SUPERVISOR-SHORTCUTS-261224`) · `worker.exe`(`WORKER-SHORTCUTS-261224`), 둘 다 코드 변경 없음 · `web/`(`index-CUwQJENm.js`, linux 빌드의 web 복사) + `261222-spotpad`의 `steps.json`·`nexus-steps/` 그대로. `updstore.Check`·`CheckRefs` 문제 0(임시 시험)
- 내용 = master 태그 `supervisor-261224-shortcuts`(머지 `3b27131`): 디렉토리 카드 단축키 · 설정 창 배치 · 모드 키 바꾸기 → `REF-shortcuts.md`. **프론트만 바뀜, 마이그레이션·env 없음**
- 빌드 확인: linux 실행 파일로 f17 D5·D6 35/35(격리 5051), 빌드된 web을 headless로 열어 로그인 화면·페이지 오류 0
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-CUwQJENm.js`(nexus·direct), 직전 `index-4x9SSQgq.js` = `text/html`
- **결과(12-24)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-CUwQJENm.js`(nexus·direct) · js·css 빌드본과 `cmp` 같음 · 직전 js = `text/html` · `/api/boards` 401 · `/robots.txt` 200 · 이 PC worker가 집 서버에 다시 붙음 — Claude가 curl·로그로 확인
- `build/` 정리: `-win`·`261218-wheel` 두 벌 지움(쓰는 프로세스 0, 사용자 확인) -> 남은 것 `261224-shortcuts`·`261222-spotpad`(보관 터미널이 씀)·`261219-basezoom`
- **test3 교체 = 12-24 끝**(사용자 "바꿔줘"): `build/CURR/{supervisor,worker}` -> `261224-shortcuts`, 서비스 둘 active · 8013·test3 주소 `index-CUwQJENm.js` · API 401 · worker 집 서버에 접속 · 보관 터미널 4개 다시 붙음(`261222-spotpad/worker -hold`로 계속 돎 = 그 폴더 지우지 말 것)

## 12-22 영역 아래 띠 묶음 `261222-spotpad` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261222-spotpad/`(파일 176개, 52M): `supervisor.exe`(`SUPERVISOR-SPOTPAD-261222`) · `worker.exe`(`WORKER-SPOTPAD-261222`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-4x9SSQgq.js`, linux `build/261222-spotpad/web`를 복사 = web은 OS와 무관) + `261219-basezoom`의 `steps.json`·`nexus-steps/` 그대로. `updstore.Check`·`CheckRefs` 문제 0(임시 시험)
- 내용 = master 태그 `supervisor-261222-spotpad`(머지 `e48b941`): SP1(영역 아래 띠 빼기) → `REF-fling-area.md` "영역 아래 여백". **프론트만 바뀜, 마이그레이션·env 없음**
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-4x9SSQgq.js`(nexus·direct), 직전 `index-B4St7bji.js` = `text/html` · 사용자: 위치를 Shift+글자로 다시 등록 -> 1/2 카드 두 번 누르면 기준 배율 그대로
- **결과(12-22)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-4x9SSQgq.js`(nexus·direct) · 새 js 200, 빌드본과 `cmp` 같음 · 직전 `index-B4St7bji.js` = `text/html` · `/api/boards` 401 · `/robots.txt` 200 — Claude가 curl로 확인
- `build/` 정리: `-win`(`cmp` 같음 확인 뒤)·`261215-unreg` 두 벌 지움(재부팅 뒤 쓰는 프로세스 0) -> 남은 것 `261222-spotpad`·`261219-basezoom`(보관 터미널이 씀)·`261218-wheel`
- **test3 교체 = 12-22 끝**(사용자 "test3도 바꿔줘"): `build/CURR/{supervisor,worker}` -> `261222-spotpad`, 서비스 둘 active · 8013 `index-4x9SSQgq.js` · API 401 · worker `등록 완료, 접속 성공 wss://nexus.irony1090.app` · 보관 터미널 4개는 `261219-basezoom/worker -hold`로 계속 돎 = 그 폴더 지우지 말 것

# REF — 집 서버 배포 묶음 12-27~12-30 (2026-12-31 `REF-home-deploy-updater.md`에서 분할)

> → 이력 `history/home-deploy-updater-1230.md` · 지금 규칙·최근 묶음 `REF-home-deploy-updater.md` · 진행 `CURRENT.md`

## 12-30 글자 늘어남·크기 주인 묶음 `261230-termstretch` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261230-termstretch/`(파일 176개, 55M): `supervisor.exe`(`SUPERVISOR-TERMSTRETCH-261230`) · `worker.exe`(`WORKER-TERMSTRETCH-261230`, 기능 변경 없음) · `web/`(`index-vKo4AGf_.js`·`index-jKPZ3RQU.css`) + `261230-agentplace`의 `steps.json`·`nexus-steps/`와 같음
- 내용 = master 태그 `supervisor-261230-termstretch`: PF7·PF6 → `REF-agent-place.md` "PF6·PF7". **supervisor·web 바뀜, 마이그레이션·env 없음**, 안내 페이지 변경 없음
- 빌드 확인: linux 실행 파일로 `agent.py` 226/226 · `f21` 67/67 + 98/98 · 빌드된 web 로그인 화면·페이지 오류 0
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-vKo4AGf_.js`(nexus·direct), 직전 `index-CkRy1vvY.js` = `text/html` · `/api/mcp`·`/api/boards` 401
- **결과(12-30 17:31)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-vKo4AGf_.js`(nexus·direct) · js·css 빌드본과 `cmp` 같음 · 직전 js = `text/html` · API 401 · `/page/agent`·`/page/guide` = 원고와 같음(고칠 것 없음) · 이 PC worker 17:31:50 `direct`로 다시 붙음 — Claude가 curl·로그로 확인
- test3 = **링크만**(supervisor 꺼진 채·worker 재시작 안 함) · `-win`·`261230-envlist` 두 벌 지움(쓰는 프로세스 0)

## 12-30 자리 도구·연결선 묶음 `261230-agentplace` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261230-agentplace/`(파일 176개, 55M): `supervisor.exe`(`SUPERVISOR-AGENTPLACE-261230`) · `worker.exe`(`WORKER-AGENTPLACE-261230`, 기능 변경 없음) · `web/`(`index-CkRy1vvY.js`) + `261230-envlist`의 `steps.json`·`nexus-steps/`와 같음
- 내용 = master 태그 `supervisor-261230-agentplace`: 에이전트 자리 도구·연결선 → `REF-agent-place.md`. **supervisor·web 바뀜, 마이그레이션·env 없음**
- 빌드 확인: linux 실행 파일로 `agent.py` 226/226 · `f21` 67/67 + 90/91(실패 1 = 시험 구간 6초가 3초 간격과 겹침, 5초로 고쳐 `place` 50/50) · 빌드된 web 로그인 화면·페이지 오류 0
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-CkRy1vvY.js`(nexus·direct), 직전 `index-BHi74njO.js` = `text/html` · `/api/mcp`·`/api/boards` 401
- 배포 뒤 사용자가 할 것 = 안내 `/page/agent`·`/page/guide` 다시 붙여넣기(원고 `user/site-pages/agent.md`·`guide.md`) · 이미 켠 Claude는 다시 켜야 새 도구가 보임
- **결과(12-30 17:04)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-CkRy1vvY.js`(nexus·direct) · js·css 빌드본과 `cmp` 같음 · 직전 js = `text/html` · API 401 · `/page/agent`·`/page/guide` = 새 원고와 같음 · 이 PC worker 17:04:11 `direct`로 다시 붙음 · MCP 도구 9개 — Claude가 curl·로그로 확인
- test3 = **링크만** `261230-agentplace`(12-30 사용자 "실행만 하지말고 업데이트"), supervisor 꺼진 채·worker 재시작 안 함 · `-win`·`261230-agent` 두 벌 지움(쓰는 프로세스 0)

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

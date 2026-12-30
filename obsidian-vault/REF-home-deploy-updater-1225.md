# REF — 집 서버 배포 묶음 12-22~12-25 (2026-12-30 `REF-home-deploy-updater.md`에서 분할)

> → 지금 규칙·최근 묶음 `REF-home-deploy-updater.md` · 이력 `history/home-deploy-updater-1225.md` · `CURRENT.md`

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

# REF — 집 서버 배포: updater 이후 (2026-11-03 신설)

> 12-10: 아래 빌드별 "test3 교체" 줄의 `CURR/desk`·`nexus-desk`는 그 전 이름. 지금 = `CURR/supervisor`·`nexus-supervisor` → `REF-test3-service.md`

> → 이력 `history/home-deploy-updater.md` · 묶음 12-12 밤~12-14(V1 빈 띠·공개 페이지·송신 키) `REF-home-deploy-updater-1214.md` · 묶음 12-11~12-12 낮(이름표·WebGL·종료하고 닫기) `REF-home-deploy-updater-1211.md` · 묶음 12-09 밤~12-10(웹 푸시·던져 맞추기) `REF-home-deploy-updater-1209.md` · 묶음 12-07~12-09 낮(이동 모드·이름표) `REF-home-deploy-updater-1207.md` · 묶음 12-04~12-06 `REF-home-deploy-updater-1204.md` · 묶음 11-12~11-24 `REF-home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `REF-home-deploy-updater-1105.md` · updater 도입·설치(11-03~11-04 묶음·updater 교체) `REF-home-deploy-updater-setup.md` · 그 전 수동 묶음(drag 등) `REF-home-deploy.md` · updater 구현 `REF-update-p4.md` · 진행 `CURRENT.md`
> 서버 PC 폴더 = `C:\Nexus`(supervisor `localhost:8013`, 작업 `Nexus`). 묶음 위치 = `build/home-update/`(git 제외)

## 묶음 규칙: 갈아치우기 (2026-11-08 사용자 "앞으로는 A로")
- **다음 묶음부터** `steps.json`의 `"uses"` 다음 줄에 `"replace": ["nexus-steps", "web"]`를 넣어 만든다(지난 묶음 것을 승계할 때도 이 줄이 있는지 확인)
- 근거: 집 서버 updater `UPDATER-FILES-261104`가 갈아치우기 지원 · 두 폴더 모두 updater 거절 조건에 안 걸림 · 단계 스크립트는 staging 사본으로 실행(`cmd/updater/job.go` `script`)이라 copy 중 `nexus-steps/`를 비워도 됨 · 지운 파일은 backup -> restore로 되돌아옴 · `web/`에 쌓인 옛 해시 assets 정리. 설계 → `REF-update-replace.md`
- 주의: 두 폴더에 묶음에 없는 파일을 손으로 넣었다면 지워짐(백업은 남음, `*.old-*`는 남김)
- **`-win` 폴더는 남기지 않음**(12-15 사용자): `build/<이름>-win`은 묶음 재료일 뿐(묶음 = 같은 파일 + `steps.json`·`nexus-steps/`) → 묶음을 만들고 `diff -r`로 같음을 확인한 뒤 지운다. `build/`에 남는 한 벌 = `<이름>`(linux, test3용) + `home-update/<이름>`, 최신 3벌
- **Claude가 Chrome으로 대신 올리기는 안 됨**(12-11 밤 확인): Claude in Chrome의 파일 올리기 도구는 한 번에 10MB까지라 `supervisor.exe`(28MB)를 못 올리고, 폴더째 올리기도 어려움 + 사용자 크롬이 꺼져 있으면 연결 없음 -> 업로드·배포는 사용자, Claude는 배포 뒤 curl 확인


## 12-25 알약 포커스 묶음 `261225-pillfocus` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261225-pillfocus/`(파일 176개, 52M): `supervisor.exe`(`SUPERVISOR-PILLFOCUS-261225`) · `worker.exe`(`WORKER-PILLFOCUS-261225`), 둘 다 코드 변경 없음 · `web/`(`index-aXpyXrm2.js`, linux 빌드의 web 복사) + `261224-shortcuts`의 `steps.json`·`nexus-steps/` 그대로. `updstore.Check`·`CheckRefs` 문제 0(임시 시험)
- 내용 = master 태그 `supervisor-261225-pillfocus`(dev `9155dd0`): 알약 포커스 · 이동 모드 기본 키 왼쪽 Shift → `REF-pill-focus.md`. **프론트만 바뀜, 마이그레이션·env 없음**
- 빌드 확인: linux 실행 파일로 `f18`(enter,roles) 69/69(격리 5051), 빌드된 web을 headless로 열어 로그인 화면·페이지 오류 0
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-aXpyXrm2.js`(nexus·direct), 직전 `index-CUwQJENm.js` = `text/html`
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

## 12-19 밤 기준 배율 묶음 `261219-basezoom` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261219-basezoom/`(파일 176개, 52M): `build/261219-basezoom-win`의 `supervisor.exe`(`SUPERVISOR-BASEZOOM-261219`) · `worker.exe`(`WORKER-BASEZOOM-261219`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-B4St7bji.js` = linux `build/261219-basezoom`와 같음) + `261218-wheel`의 `steps.json`·`nexus-steps/` 그대로(`replace` 있음). `updstore.Check` 오류 0(임시 시험). `-win` 지움(`diff -r`·`cmp` 같음 확인 뒤)
- 내용 = master 태그 `supervisor-261219-basezoom`(머지 `f07ccf0`): BZ(기준 배율, 기기별 설정 기본 50%) · BZP1~3 → `INDEX-desk-1219.md`. **프론트만 바뀜, 마이그레이션·env 없음**. 설정 키 새로 2개(서버는 키 형식만 검사)
- 머지 전 시험: tsc · 단위 599 · headless 닿는 묶음(`REF-base-zoom.md`) · 사용자 폰 확인(test1). dev·master·태그 push 끝(12-19 밤)
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-B4St7bji.js`(nexus·direct), 직전 `index-DiBnGnWQ.js` = `text/html` · 사용자: 50% 걸림·설정 슬라이더
- **결과(12-19 밤)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-B4St7bji.js`(nexus·direct) · 새 js 200 `text/javascript` · 직전 `index-DiBnGnWQ.js` = `text/html` · `/api/boards` 401 · `/robots.txt` 200 — Claude가 curl로 확인
- `build/` 정리: `261214-pushkey` 두 벌 지움(쓰는 프로세스 0) -> 남은 것 `261219-basezoom`·`261218-wheel`·`261215-unreg`(**보관 터미널이 `261215-unreg/worker -hold`** = 지우지 말 것). test3는 아래 줄
- **test3 교체 = 12-19 22:47 끝**(사용자 "test3도 바꿔줘"): `build/CURR/{supervisor,worker}` -> `261219-basezoom`, 서비스 둘 active · 8013 `index-B4St7bji.js` · API 401 · worker `등록 완료, 접속 성공 wss://nexus.irony1090.app` · 보관 터미널은 `261215-unreg/worker -hold`로 계속 돎

## 12-18 저녁 몸짓 묶음 `261218-wheel` (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261218-wheel/`(파일 176개, 52M): `build/261218-wheel-win`의 `supervisor.exe`(`SUPERVISOR-WHEEL-261218`) · `worker.exe`(`WORKER-WHEEL-261218`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-DiBnGnWQ.js` = linux `build/261218-wheel`와 같음, `robots.txt` 들어감) + `261215-unreg`의 `steps.json`·`nexus-steps/` 그대로(`replace` 있음). `updstore.Check` 오류 0(임시 시험). `-win` 지움(`diff -r`·`cmp` 같음 확인 뒤)
- 내용 = master 태그 `supervisor-261218-wheel`(머지 `a83529e`): HP(길게 눌러 첫 방향 고르기) · WP(휠 카메라 이동) · DZ(100% 걸림) · 영역 맞춤 가운데 · robots.txt 되살림 → `INDEX-desk-1218.md`. **프론트만 바뀜, 마이그레이션·env 없음**
- 머지 전 시험: 단위 597 · 휠·걸림·HP 관련 headless 묶음(`REF-wheel-pan.md`·`REF-hold-pick.md`). dev·master·태그 push 끝(12-18 저녁)
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-DiBnGnWQ.js`(nexus·direct), 직전 `index-BlNxv1Lx.js` = `text/html` · `/robots.txt` 200 · 사용자: 휠 이동·100% 걸림·길게 누름 메뉴
- **결과(12-18 저녁)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-DiBnGnWQ.js`(nexus·direct) · 새 js 200 `text/javascript` · 직전 `index-BlNxv1Lx.js` = `text/html` · `/robots.txt` 200(`Allow: /` = 의도, noindex는 meta·`X-Robots-Tag`) · `/api/boards` 401 — Claude가 curl로 확인
- `build/` 정리(사용자 "옛빌드는 지워줘"): `261214-guide` 두 벌 지움(쓰는 프로세스 0) -> 남은 것 `261218-wheel`·`261215-unreg`·`261214-pushkey`. **보관 터미널 3개는 이제 `261215-unreg/worker -hold`**(12-18 아침 재부팅 뒤) = 그 폴더 지우지 말 것, `261214-pushkey`는 쓰는 프로세스 0
- **test3 교체 = 12-18 저녁 끝**(사용자 "test3도 바꿔줘"): `build/CURR/{supervisor,worker}` -> `261218-wheel`, 서비스 둘 active · 8013 `index-DiBnGnWQ.js` · API 401 · `/robots.txt` 200 · worker `등록 완료, 접속 성공 wss://nexus.irony1090.app` · 보관 터미널 3개 재시작 뒤에도 살아 있음(`KillMode=process`)

## 12-15 저녁 내 장비 탭 미등록 버튼 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261215-unreg/`(파일 175개, 52M): `build/261215-unreg-win`의 `supervisor.exe`(`SUPERVISOR-UNREG-261215`) · `worker.exe`(`WORKER-UNREG-261215`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-BlNxv1Lx.js` = linux `build/261215-unreg`와 같음) + `261214-pushkey`의 `steps.json`·`nexus-steps/` 그대로(`replace` 있음). `updstore.Check` 오류 0
- 내용 = master 태그 `supervisor-261215-unreg`(머지 `951585e`): MD1(내 장비 탭 늘 새로) · MD2(내 장비 탭 미등록 버튼, 좁으면 줄 끝 묶음이 이름 아래로) → `history/root-devices.md`. **프론트만 바뀜, 마이그레이션·env 없음, 로그아웃 없음**
- 머지 전 회귀: `f8-rootdev` 전체 372/375(실패 = F8R1 둘 + phone 240px 낡은 기대 -> 고친 뒤 phone 20/20) · `f7-admin ONLY=mine,admin` 122/122(관리자 목록 화면은 정상 -> F8R1은 f8 시험 쪽 문제로 봄). dev·master·태그 push 끝
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-BlNxv1Lx.js`(nexus·direct), 직전 `index-AwSGjhFD.js` = `text/html` · 사용자: 내 장비 탭 미등록 버튼
- **결과(12-15 저녁)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-BlNxv1Lx.js`(nexus·direct) · 새 js 200 `text/javascript` · 직전 `index-AwSGjhFD.js` = `text/html` · `/api/boards` 401 — Claude가 curl로 확인. test3는 이때 안 바꿈
- `build/` 정리(사용자 "261212-stretch 지워줘"): `261212-stretch` 세 벌 지움(쓰는 프로세스 0, 보관 터미널은 이제 `261214-pushkey/worker`) -> 남은 것 `261215-unreg`·`261214-pushkey`·`261214-guide` · 같은 날 `-win` 세 벌도 지움(묶음과 같은 내용, 위 묶음 규칙)
- **test3 교체 = 12-15 17:58 끝**(Claude, 사용자 "test3도 바꿔줘"): `build/CURR/{supervisor,worker}` -> `261215-unreg`, 서비스 둘 active · 8013 `index-BlNxv1Lx.js` · API 401 · worker `등록 완료, 접속 성공 wss://nexus.irony1090.app` · **보관 터미널 4개가 `261214-pushkey/worker -hold`로 계속 돎 = 그 폴더 지우지 말 것**

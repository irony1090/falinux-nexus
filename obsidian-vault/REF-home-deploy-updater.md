# REF — 집 서버 배포: updater 이후 (2026-11-03 신설)

> → 이력 `history/home-deploy-updater.md` · 묶음 11-12~11-24 `REF-home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `REF-home-deploy-updater-1105.md` · updater 도입·설치(11-03~11-04 묶음·updater 교체) `REF-home-deploy-updater-setup.md` · 그 전 수동 묶음(drag 등) `REF-home-deploy.md` · updater 구현 `REF-update-p4.md` · 진행 `CURRENT.md`
> 서버 PC 폴더 = `C:\Nexus`(supervisor `localhost:8013`, 작업 `Nexus`). 묶음 위치 = `build/home-update/`(git 제외)

## 묶음 규칙: 갈아치우기 (2026-11-08 사용자 "앞으로는 A로")
- **다음 묶음부터** `steps.json`의 `"uses"` 다음 줄에 `"replace": ["nexus-steps", "web"]`를 넣어 만든다(지난 묶음 것을 승계할 때도 이 줄이 있는지 확인)
- 근거: 집 서버 updater `UPDATER-FILES-261104`가 갈아치우기 지원 · 두 폴더 모두 updater 거절 조건에 안 걸림 · 단계 스크립트는 staging 사본으로 실행(`cmd/updater/job.go` `script`)이라 copy 중 `nexus-steps/`를 비워도 됨 · 지운 파일은 backup -> restore로 되돌아옴 · `web/`에 쌓인 옛 해시 assets 정리. 설계 → `REF-update-replace.md`
- 주의: 두 폴더에 묶음에 없는 파일을 손으로 넣었다면 지워짐(백업은 남음, `*.old-*`는 남김)

## 12-07 저녁 화면 글자 등록 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261207-spots/`(파일 169개, 50M): `build/261207-spots-win`의 `desk.exe` -> **`supervisor.exe`**(태그 `DESK-SPOTS-261207`) · `worker.exe`(`WORKER-SPOTS-261207`, worker 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-BYroRkL3.js` = test3용 `build/261207-spots`와 같음) + `261207-pinchrel`의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로(diff 같음). updater·deskmove 제외
- 내용 = master `161141a`: 집 서버 지금(`261207-pinchrel` = `e3956e5`) 이후 전부 — 작업K·L·M·N(서버 `POST /cards/:id/swap` 라우트 추가, **마이그레이션·env 추가 없음**) · 작업J 키보드 카메라 카드별 기억 · 작업O 화면 글자 등록 → `INDEX-desk-1207.md`
- test3 = 12-07 17:04 `build/CURR/{desk,worker}` -> `261207-spots`, `nexus-desk`·`nexus-worker` 재시작 -> 8013 200 `index-BYroRkL3.js` · `POST /api/cards/1/swap` 401 · worker 다시 붙음(로그 오류 0)
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-BYroRkL3.js`(nexus·direct), 직전 `index-CgY7anWq.js` = `text/html`, `/api/cards/1/swap` POST가 404 아닌 401(새 라우트)
- **결과(12-07 저녁)**: 사용자 배포 끝. 공개 `index.html` = `index-BYroRkL3.js`(nexus·direct) · 새 js = 200 `text/javascript` · 직전 `index-CgY7anWq.js` = `text/html`(갈아치우기) · `POST /api/cards/1/swap` 401(새 라우트 있음) — Claude가 curl로 확인

## 12-07 핀치 깜빡임 2차 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261207-pinchrel/`(파일 169개, 50M): `build/261207-pinchrel-win`의 `desk.exe` -> **`supervisor.exe`**(태그 `DESK-PINCHREL-261207`) · `worker.exe`(`WORKER-PINCHREL-261207`, worker 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-CgY7anWq.js` = test3용 `build/261207-pinchrel`와 같음) + `261206-pinch`의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로(diff 같음). updater·deskmove 제외
- 내용 = master `e3956e5`: 작업I 2차(카드·아래·위 층 늘 레이어 + 점 서서히, `REF-pinch-flicker.md`). 프론트만, 마이그레이션·env 추가 없음
- test3 = 12-07 10:2x `build/CURR/{desk,worker}` -> `261207-pinchrel`, `nexus-desk`·`nexus-worker` 재시작 -> 8013 200 `index-CgY7anWq.js` · worker 다시 붙음(로그 오류 0)
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-CgY7anWq.js`(nexus·direct), 직전 `index-rPW9d97r.js` = `text/html`
- **결과(12-07)**: 사용자 배포 끝. 공개 `index.html` = `index-CgY7anWq.js` · 새 js = 200 `text/javascript` · 직전 `index-rPW9d97r.js` = `text/html`(갈아치우기) — Claude가 curl로 확인

## 12-06 밤 핀치 깜빡임 1차 묶음 (Claude가 만듦, 업로드·배포 = 사용자) — `261206-userenv`를 대신함
- `build/home-update/261206-pinch/`(파일 169개, 50M): `build/261206-pinch-win`의 `desk.exe` -> **`supervisor.exe`**(태그 `DESK-PINCH-261206`) · `worker.exe`(`WORKER-PINCH-261206`) · `web/`(`index-rPW9d97r.js` = test3용 `build/261206-pinch`와 같음) + `261206-userenv`의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로(diff 같음). updater·deskmove 제외
- 내용 = master `fa94101`: 집 서버 지금(`261206-rootdev` = `78800b8`) 이후 전부 — 작업C 환경 변수 프리셋(**마이그레이션 00008**, 표 추가만, desk 시작 때 goose 자동) · 작업F·G·D · 작업E 선택 모드(서버 `POST /cards/move`) · 작업H 맞춤 여백 · 작업I 1차 핀치 깜빡임. **`261206-userenv` 묶음은 올리지 않아도 됨**(이 묶음에 다 들어 있음). env 추가 없음
- test3 = 12-06 23:21 `build/CURR/{desk,worker}` -> `261206-pinch`, `nexus-desk`·`nexus-worker` 재시작 -> 8013 200 `index-rPW9d97r.js` · worker는 `wss://nexus.irony1090.app`에 다시 붙음
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-rPW9d97r.js`(nexus·direct), 직전 `index-qChWG_Dd.js` = `text/html`
- **결과(12-06 밤)**: 사용자 배포 끝. 공개 `index.html` = `index-rPW9d97r.js`(nexus·direct) · 새 js = 200 `text/javascript` · 직전 `index-qChWG_Dd.js` = `text/html`(갈아치우기) · `/api/env-presets` 401(경로 있음 = 00008 적용된 desk) — Claude가 curl로 확인

## 12-06 저녁 환경 변수 프리셋 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261206-userenv/`(파일 169개, 50M): `build/261206-userenv-win`의 `desk.exe` -> **`supervisor.exe`** (태그 `DESK-USERENV-261206`) · `worker.exe`(`WORKER-USERENV-261206`, **worker 코드 변경 있음** = `RegisterRequest.EnvNames`·`ProcessSpec.UserEnv`) · `web/`(`index-25_waYaE.js` = test3용 `build/261206-userenv`와 같음) + `261206-rootdev`의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로(diff 같음). updater·deskmove 제외
- 내용 = master `e35d7d8`: 작업C shell 환경 변수 프리셋(`REF-user-env.md`). **마이그레이션 00008**(`env_presets`·`env_vars` 표 추가만, 기존 표 안 바꿈 — desk 시작 때 goose가 자동 적용) · env 추가 없음
- test3 = 12-06 16:25 `build/CURR/{desk,worker}` -> `261206-userenv`, `nexus-desk`·`nexus-worker` 재시작 -> goose v8 · 8013 200 `index-25_waYaE.js` · `/api/env-presets` 401(경로 있음) · worker는 집 서버 `wss://nexus.irony1090.app`에 다시 붙음(옛 desk는 `envNames`를 모르고 무시 = 안전)
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-25_waYaE.js`(nexus·direct), 직전 `index-qChWG_Dd.js` = `text/html`
- **결과**: 올리지 않음 — `261206-pinch` 묶음이 대신함(12-06 밤)

## 12-06 내 장비 탭 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261206-rootdev/`(파일 169개, 50M): `build/261206-rootdev-win`의 `desk.exe`를 **`supervisor.exe`로 이름 바꿔** 넣음(태그 `DESK-ROOTDEV-261206`) · `worker.exe`(`WORKER-ROOTDEV-261206`, worker 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-qChWG_Dd.js` = test3용 `build/261206-rootdev`와 같음) + `261205-camfont`의 `steps.json`(`replace` 있음)·`nexus-steps/` 4개 그대로(diff 같음). updater·deskmove 제외
- 내용 = master `78800b8`: 작업A 배율 조정 중 터미널 깜빡임(`REF-term-zoom-flicker.md`) + 작업B 모아 보기 카드 `내 장비` 탭·장비 상세/등록 카드·폴더 없는 주인 전용 장비 디렉토리(`REF-root-devices.md`). **`apps/core` 변경 있음**(카드 종류 devinfo·devnew, `POST /cards/:id/registered`, folderId 0 길, SQL 쿼리) — **마이그레이션·env 추가 없음**
- test3 = 12-06 00:01 `build/CURR/{desk,worker}` -> `261206-rootdev`, `nexus-desk`·`nexus-worker` 재시작(8013 200 · `index-qChWG_Dd.js`, worker는 집 서버 `wss://nexus.irony1090.app`에 다시 붙음)
- 배포 뒤 확인(Claude가 curl) = 공개 `index.html`이 `index-qChWG_Dd.js`(nexus·direct) · 직전 `index-RI6Qt9Y2.js` = `text/html`(갈아치우기)
- **결과(12-06)**: 사용자 배포 끝. 공개 `index.html` = `index-qChWG_Dd.js`(nexus·direct) · 새 js = 200 `text/javascript` · 직전 `index-RI6Qt9Y2.js` = `text/html`(갈아치우기 동작) — Claude가 curl로 확인

## 12-05 카메라·글꼴 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261205-camfont/`(파일 169개, 50M): `build/261205-camfont-win`의 `desk.exe`를 **`supervisor.exe`로 이름 바꿔** 넣음(태그 `DESK-CAMFONT-261205`) · `worker.exe`(`WORKER-CAMFONT-261205`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-RI6Qt9Y2.js` = test3용 `build/261205-camfont`와 같음, Cousine 글꼴 파일 포함) + `261204-gesture`의 `steps.json`(`replace` 있음)·`nexus-steps/` 4개 그대로(diff 같음). updater·deskmove 제외. **`apps/core` 변경 없음(c264966 이후) = 새 마이그레이션·env 추가 없음**
- 내용 = 카메라 모드(`REF-camera-mode.md`) + 터미널 글꼴 고정(`REF-term-font.md`), master 머지본
- test3용 = `build/261205-camfont/{desk,worker,web}`(linux). test3 교체·집 서버 배포는 사용자 요청 때
- 배포 뒤 확인(Claude가 curl) = 공개 `index.html`이 `index-RI6Qt9Y2.js`(nexus·direct) · 직전 `index-BgKfNQra.js` = `text/html`(갈아치우기)
- **결과(12-05 낮)**: 사용자 배포 끝. 공개 `index.html` = `index-RI6Qt9Y2.js`(nexus·direct) · 직전 `index-BgKfNQra.js` = `text/html` — Claude가 curl로 확인. test3도 같은 날 14:33 교체(아래 CURRENT)

## 12-04 제스처 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261204-gesture/`(파일 137개, 49M): `build/261204-gesture-win`의 `desk.exe`를 **`supervisor.exe`로 이름 바꿔** 넣음(집 서버는 갈아탄 뒤에도 `supervisor.exe`·`supervisor.env`·작업 `Nexus` 이름 그대로, 배포 15 묶음과 같음, 태그 `DESK-GESTURE-261204`) · `worker.exe`(`WORKER-GESTURE-261204`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-BgKfNQra.js` = test3 `build/261204-gesture`와 같음) + **`261124-pin`의 `steps.json`(`replace` 있음)·`nexus-steps/` 4개(stop·dbdump·start·prune) 그대로**(배포 15 묶음의 같은 4개와 diff 같음). updater·deskmove 제외. 새 마이그레이션 없음, env 추가 없음
- 내용 = master `c264966`: 찾음-E 고침(`dbTail`) · desk 시작 로그 비밀값 가림 · 보드 제스처 손질(`REF-board-gesture-fix.md`). **`261204-desk` 재배포 금지(찾음-C)** -> 새 이름
- 찾음-E 주의: 이 배포의 단계 로그는 아직 옛 desk(배포 15)가 받음 -> 단계 출력은 짧은 영어(ASCII)라 4KB 자르기·한글 끊김 없음. 예외 = `90-prune` "skip (in use?)" 줄의 Windows 오류 메시지(한글·CP949일 수 있음) — 나면 그 단계 기록이 `running`으로 남을 수 있음(배포 자체는 진행)
- dbdump = `supervisor.env`의 `DB_NAME`(갈아탄 뒤 = desk DB)을 덤프
- 배포 뒤 확인(Claude가 curl) = 공개 `index.html`이 `index-BgKfNQra.js`(nexus·direct) · 직전 `index-DSkuiTCg.js` = `text/html`(갈아치우기) · 집 서버 `supervisor.err.log`(표준 오류 = `log.Printf`, `supervisor.log`는 표준 출력 = echo 배너만) 마지막 `Loaded` 줄에 DB 비밀번호가 가려졌는지(사용자 확인)
- **결과(12-05 0시대)**: 사용자 배포 끝. 공개 `index.html` = `index-BgKfNQra.js`(nexus·direct 둘 다) · 직전 `index-DSkuiTCg.js` = `text/html`(갈아치우기 동작) · 새 js = 200 `text/javascript`. Claude가 curl로 확인. 로그 비밀값 가림 = 사용자가 `supervisor.err.log` 00:01:56 `Loaded` 줄로 확인(비밀값 4개 `***`)

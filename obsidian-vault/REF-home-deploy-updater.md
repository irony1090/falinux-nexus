# REF — 집 서버 배포: updater 이후 (2026-11-03 신설)

> → 이력 `history/home-deploy-updater.md` · 묶음 12-04~12-06 `REF-home-deploy-updater-1204.md` · 묶음 11-12~11-24 `REF-home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `REF-home-deploy-updater-1105.md` · updater 도입·설치(11-03~11-04 묶음·updater 교체) `REF-home-deploy-updater-setup.md` · 그 전 수동 묶음(drag 등) `REF-home-deploy.md` · updater 구현 `REF-update-p4.md` · 진행 `CURRENT.md`
> 서버 PC 폴더 = `C:\Nexus`(supervisor `localhost:8013`, 작업 `Nexus`). 묶음 위치 = `build/home-update/`(git 제외)

## 묶음 규칙: 갈아치우기 (2026-11-08 사용자 "앞으로는 A로")
- **다음 묶음부터** `steps.json`의 `"uses"` 다음 줄에 `"replace": ["nexus-steps", "web"]`를 넣어 만든다(지난 묶음 것을 승계할 때도 이 줄이 있는지 확인)
- 근거: 집 서버 updater `UPDATER-FILES-261104`가 갈아치우기 지원 · 두 폴더 모두 updater 거절 조건에 안 걸림 · 단계 스크립트는 staging 사본으로 실행(`cmd/updater/job.go` `script`)이라 copy 중 `nexus-steps/`를 비워도 됨 · 지운 파일은 backup -> restore로 되돌아옴 · `web/`에 쌓인 옛 해시 assets 정리. 설계 → `REF-update-replace.md`
- 주의: 두 폴더에 묶음에 없는 파일을 손으로 넣었다면 지워짐(백업은 남음, `*.old-*`는 남김)

## 12-08 오후 탁자 손질 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261208-panel/`(파일 169개, 50M): `build/261208-panel-win`의 `supervisor.exe`(태그 `SUPERVISOR-PANEL-261208`, 작업P 뒤라 이름 바꾸기 없음) · `worker.exe`(`WORKER-PANEL-261208`, worker 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-CDmAZ9xS.js` = test3용 `build/261208-panel`와 같음) + `261207-spots`의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로(diff 같음). updater·deskmove 제외
- 내용 = master `f4a6325`(태그 `supervisor-261208-panel`): 집 서버 지금(`261207-spots` = `161141a`) 이후 = 탁자 손질 12-08(위치 판·PC 키 흐름·키보드 기억 폭별·탁자 이름 바꾸기/지우기·휠 가속·DECIDE_PX 16) → `INDEX-desk-1208.md`. **프론트만, 서버 코드·마이그레이션·env 추가 없음**
- test3 = 12-08 오후 `build/CURR/{desk,worker}` -> `261208-panel`, `nexus-desk`·`nexus-worker` 재시작 -> 8013 200 `index-CDmAZ9xS.js` · worker 다시 붙음(집 서버로, rank 0 의도) · 로그 오류 0
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-CDmAZ9xS.js`(nexus·direct), 직전 `index-BYroRkL3.js` = `text/html`(갈아치우기). 배포 전 공개 = `index-BYroRkL3.js`(12-08 오후 확인)
- **결과(12-08 오후)**: 사용자 배포 끝. 공개 `index.html` = `index-CDmAZ9xS.js`(nexus·direct) · 새 js = 200 `text/javascript` · 직전 `index-BYroRkL3.js` = `text/html`(갈아치우기) — Claude가 curl로 확인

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

# REF — 집 서버 배포: updater 이후 (2026-11-03 신설)

> → 이력 `history/home-deploy-updater.md` · 묶음 12-04~12-06 `REF-home-deploy-updater-1204.md` · 묶음 11-12~11-24 `REF-home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `REF-home-deploy-updater-1105.md` · updater 도입·설치(11-03~11-04 묶음·updater 교체) `REF-home-deploy-updater-setup.md` · 그 전 수동 묶음(drag 등) `REF-home-deploy.md` · updater 구현 `REF-update-p4.md` · 진행 `CURRENT.md`
> 서버 PC 폴더 = `C:\Nexus`(supervisor `localhost:8013`, 작업 `Nexus`). 묶음 위치 = `build/home-update/`(git 제외)

## 묶음 규칙: 갈아치우기 (2026-11-08 사용자 "앞으로는 A로")
- **다음 묶음부터** `steps.json`의 `"uses"` 다음 줄에 `"replace": ["nexus-steps", "web"]`를 넣어 만든다(지난 묶음 것을 승계할 때도 이 줄이 있는지 확인)
- 근거: 집 서버 updater `UPDATER-FILES-261104`가 갈아치우기 지원 · 두 폴더 모두 updater 거절 조건에 안 걸림 · 단계 스크립트는 staging 사본으로 실행(`cmd/updater/job.go` `script`)이라 copy 중 `nexus-steps/`를 비워도 됨 · 지운 파일은 backup -> restore로 되돌아옴 · `web/`에 쌓인 옛 해시 assets 정리. 설계 → `REF-update-replace.md`
- 주의: 두 폴더에 묶음에 없는 파일을 손으로 넣었다면 지워짐(백업은 남음, `*.old-*`는 남김)


## 12-09 저녁 이름표·폴드 깜빡임 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261209-label/`(파일 169개, 50M): `build/261209-label-win`의 `supervisor.exe`(태그 `SUPERVISOR-LABEL-261209`) · `worker.exe`(`WORKER-LABEL-261209`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-v3H109O-.js` = test3용 `build/261209-label`과 같음) + `261209-move`의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로(diff 같음). updater·deskmove 제외
- 내용 = master 태그 `supervisor-261209-label`(`3f34666`): ZL1a·ZL1b·ZL2(이름표 자리·모양·바깥 우선) · CM4b(입력 옮김) → `REF-move-mode.md` / FD1a(터치 기기 레이어 없음) → `REF-rest-flicker.md`. **프론트만, 마이그레이션·env 없음**
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-v3H109O-.js`(nexus·direct), 직전 `index-BnOr5YEO.js` = `text/html`(갈아치우기)
- **결과(12-09 16:57)**: 사용자 updater 배포 끝. 공개 `index.html` = `index-v3H109O-.js`(nexus·direct) · 새 js 200 `text/javascript` · 직전 `index-BnOr5YEO.js` = `text/html`(갈아치우기) — Claude가 curl로 확인. `90-prune`: `skip (in use?) C:\Nexus\worker.exe.old-20261209-165720 … 액세스 거부` = **정상** — 이번 copy가 이름 바꾼 옛 worker.exe를 보관 터미널(`worker.exe -hold`, `00-stop`이 일부러 안 끔)이 아직 실행 중. 그 터미널들이 닫힌 뒤 다음 배포의 prune이 지움(쌓이는 것은 쥔 터미널이 있는 옛 exe뿐)
- test3 교체(사용자 요청 때) = `cd build/CURR && ln -sfn ../261209-label/supervisor desk && ln -sfn ../261209-label/worker worker` -> `systemctl --user restart nexus-desk nexus-worker` -> 8013 `index-v3H109O-.js` 확인
- **test3 교체(12-09 17:01, 사용자 "진행")**: `build/CURR/{desk,worker}` -> `261209-label`, `nexus-desk`·`nexus-worker` 재시작 -> 8013 `index-v3H109O-.js` · worker 집 서버에 등록 · 보관 터미널 4개 다시 붙음(`261208-focus/worker -hold`로 계속 돎 = 그 폴더 지우지 말 것) · 로그 오류 0

## 12-09 이동 모드 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261209-move/`(파일 169개, 50M): `build/261209-move-win`의 `supervisor.exe`(태그 `SUPERVISOR-MOVE-261209`) · `worker.exe`(`WORKER-MOVE-261209`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-BnOr5YEO.js` = test3용 `build/261209-move`와 같음) + `261208-focus`의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로(diff 같음). updater·deskmove 제외
- 내용 = master 태그 `supervisor-261209-move`: 이동 모드 파트(CM1~CM10·HD1·HD2·ZL1·UP1) → `REF-move-mode.md`. **프론트만, 마이그레이션·env 없음**
- 빌드 중 `tsc -b`가 `Table.tsx` 타입 오류 1건을 잡음(시험 때 `tsc --noEmit -p .`는 참조 프로젝트를 안 봐서 놓침 — **타입 검사는 `npm run typecheck`(= `tsc -b`)로**). 빈 선택 대비 한 줄 고쳐 같은 커밋에 넣음
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-BnOr5YEO.js`(nexus·direct), 직전 `index-B_YxQ6VV.js` = `text/html`(갈아치우기)
- **결과(12-09)**: 사용자 집 서버 배포 끝. 공개 `index.html` = `index-BnOr5YEO.js`(nexus·direct) · 새 js 200 `text/javascript` · 직전 `index-B_YxQ6VV.js` = `text/html`(갈아치우기) — Claude가 curl로 확인
- test3 교체(사용자 요청 때) = `cd build/CURR && ln -sfn ../261209-move/supervisor desk && ln -sfn ../261209-move/worker worker` -> `systemctl --user restart nexus-desk nexus-worker` -> 8013 `index-BnOr5YEO.js` 확인

## 12-08 밤 위치 판 포커스·각도 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261208-focus/`(파일 169개, 50M): `build/261208-focus-win`의 `supervisor.exe`(태그 `SUPERVISOR-FOCUS-261208`) · `worker.exe`(`WORKER-FOCUS-261208`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-B_YxQ6VV.js` = test3용 `build/261208-focus`와 같음) + `261208-layer`의 `steps.json`·`nexus-steps/` 그대로. updater·deskmove 제외
- 내용 = **커밋 전 작업 트리**(dev `3c0c0f8` + 미커밋, 뒤에 그대로 커밋 `fix/desk-focus` -> master 태그 `supervisor-261208-focus`): MF2(위치 판 포커스) + 포커스 리팩토링 `deskFocus.ts` · 두 번 탭 끌기 각도 35° (`REF-desk-1208.md` "MF2" "구현"). **프론트만, 마이그레이션·env 없음**. 사용자 "우선 build 파일부터" -> 커밋보다 먼저 만듦(커밋·master 머지·태그는 뒤에)
- **결과(12-08 밤)**: 사용자 집 서버 배포 끝. 공개 `index.html` = `index-B_YxQ6VV.js`(nexus·direct) · 새 js 200 `text/javascript` · 직전 `index-B85pXMbu.js` = `text/html`(갈아치우기) — Claude가 curl로 확인. test3 = 12-08 밤 사용자 "test3 교체" -> `build/CURR/{desk,worker}` -> `261208-focus`, `nexus-desk`·`nexus-worker` 재시작 -> 8013 200 `index-B_YxQ6VV.js` · worker 다시 붙음(집 서버) · 로그 오류 0
## 12-08 저녁 모드 포커스·정지 깜빡임 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261208-layer/`(파일 169개, 50M): `build/261208-layer-win`의 `supervisor.exe`(태그 `SUPERVISOR-LAYER-261208`) · `worker.exe`(`WORKER-LAYER-261208`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-B85pXMbu.js`) + `261208-panel`의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로(diff 같음). updater·deskmove 제외
- 내용 = master `4f6031a`(태그 `supervisor-261208-layer`): MF1(모드 포커스, `REF-desk-1208.md`) · 폰 정지 깜빡임 고침(터치 기기 75% 미만 레이어 없음, `REF-rest-flicker.md`). **프론트만, 마이그레이션·env 없음**
- 사용자 "지금 작업된 곳까지 집서버에 바로 배포해보고 직접 사용" -> 깜빡임 회귀 시험(칸)이 끝나기 전에 만듦
- test3 = 12-08 저녁 사용자 "test3도 업데이트해줘" -> `build/261208-layer` 빌드, `build/CURR/{desk,worker}` -> `261208-layer`, `nexus-desk`·`nexus-worker` 재시작 -> 8013 200 `index-B85pXMbu.js` · worker 다시 붙음 · 로그 오류 0
- **결과(12-08 저녁)**: 사용자 배포 끝. 공개 `index.html` = `index-B85pXMbu.js`(nexus·direct) · 새 js 200 `text/javascript` · 직전 `index-CDmAZ9xS.js` = `text/html`(갈아치우기) — Claude가 curl로 확인
- 배포 뒤 확인할 것(Claude curl) = 공개 `index.html`이 `index-B85pXMbu.js`(nexus·direct), 직전 `index-CDmAZ9xS.js` = `text/html`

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

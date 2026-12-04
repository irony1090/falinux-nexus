# history — 집 서버 배포: updater 이후

→ `REF-home-deploy-updater.md` · 옛 묶음 11-05~11-11 `history/home-deploy-updater-1105.md` · 11-03~11-04 `history/home-deploy-updater-setup.md` · 그 전 `history/home-deploy.md` · `CURRENT.md`

## 2026-11-12 계정 묶음
- 사용자 "test3용 빌드 + 집 서버 updater 빌드 파일" -> 태그 `ACCOUNT-261112` · `build/261112-account`(+ `swap.sh`, 되돌림 = `261111-column-flow`) · `build/261112-account_win` · 묶음 `build/home-update/261112-account`(65개) + 배포 전 확인 SQL `261112-account-check.sql` → `REF-home-deploy-updater.md` "11-12 계정 묶음"
- test3 교체(사용자 swap.sh) 확인: 8013 = `261112-account`, `nexus_build` 마이그레이션 `00021`, 아이디 빈 계정 0/9, `/api/users/sessions` 401, rollback.log 없음
- 집 서버 배포 전 확인(사용자가 `C:\Nexus`에서 `261112-account-check.ps1` 실행): users=1, 아이디 빌 계정 0 -> `RESULT: SAFE`. 배포 대기
- 사용자 집 서버 배포 -> Claude 확인: nexus·direct 공개 `index-Ca04n1MO.js`, `/api/users/sessions` 401, 옛 js `text/html`

## 2026-11-12 알림 찰떡 묶음 — web만
- 사용자 "web만 갈아주고, 홈서버용 역시 web만" -> `build/261112-notice/web`(`index-DjIbCsCR.js`) · test3 = `build/261112-account/web` 교체(재시작 없음, `web.bak-1714`) · 묶음 `build/home-update/261112-notice`(63개, exe 없음 — worker 포함 규칙의 예외, 메모리에 예외 추가) → `REF-home-deploy-updater.md` "11-12 알림 찰떡 묶음"
- 사용자 "web 파일만 교체되는데 supervisor를 재시작해?" -> steps를 web 전용으로(deploy = backup·copy·prune, rollback = restore). `updstore.Check` 임시 테스트로 오류 0
- 사용자 배포 -> Claude 확인: nexus·direct 공개 `index-DjIbCsCR.js`, CSS에 `toast-x`, 옛 js `text/html`, `/api/users/sessions` 401

## 2026-11-13 로그인 자동완성 web만
- 사용자 "test3 빌드, 집서버용 updater 빌드 구성" -> 물음에 test3 = 지금 web만 교체 · 집 서버 = web만 선택 -> `scripts/build.sh 261113-login-autocomplete frontend`(`index-C_I6HIQo.js`) · test3 = `build/261112-account/web` 교체(재시작 없음, `web.bak-1141`, 8013 응답 확인) · 묶음 `build/home-update/261113-login-autocomplete`(63개, 11-12 web 전용 steps 승계) → `REF-home-deploy-updater.md` "11-13 로그인 자동완성 묶음"
- 사용자 배포 -> Claude 확인: nexus·direct 공개 `index-C_I6HIQo.js`, 옛 js `text/html`, `/api/users/session` 401

## 2026-11-23 이메일 빌드(test3·집 서버 묶음)
- 사용자 "test3용 빌드파일과 집서버용 updater 빌드 파일, api 키도 넣어서" -> 태그 `EMAIL-261123`, `build/261123-email`(linux + web + `swap.sh`, 되돌림 = `261112-account`) · `261123-email_win` · 묶음 `home-update/261123-email`(새 단계 `mailenv`가 서버 env에 메일 3줄) -> `REF-home-deploy-updater.md` "11-23 이메일 묶음"
- test3 env `build/supervisor.env`에 메일 3줄(`PUBLIC_URL=https://test3.falinux.com`) 덧붙임, 옛 것 `supervisor.env.bak-261123`, 둘 다 chmod 600
- 사용자가 집 서버 배포 + 이메일 인증 성공 -> Claude curl 확인(nexus·direct `index-xkDp1nEF.js`, 옛 해시 `text/html`, reset-request 400). test3는 아직 `261112-account`
- test3: 사용자가 새로 시작(터미널, swap.sh 아님) -> Claude 확인: 8013 = `build/261123-email/supervisor`, `index-xkDp1nEF.js`, test3.falinux.com reset-request 400

## 2026-11-24 내려 둠 빌드(test3·집 서버 묶음)
- 파트 `fix/dropped-process` 머지 뒤 사용자 "제안대로": 태그 `SUPERVISOR-/WORKER-DROPPED-261124`, `scripts/build.sh 261124-dropped`(test3) · `261124-dropped_win supervisor worker frontend --os windows`(집 서버)
- test3 교체(Claude, 12:53): `build/261124-dropped/swap.sh 46691`(옛 = 사용자가 11-24 10:05 터미널에서 띄운 `261123-email/supervisor`) → 새 pid 1134256, 로그 `build/261124-dropped/supervisor.log`, 실패 시 `261123-email`로 되돌림. goose `00023` 적용, **12:54:23 시작 훑기로 node 241 `LsaxfuBTM97E7drp` = DROPPED**(남은 PENDING/PROCESS 0), 공개 `index-Dzq3rzfK.js`
- 집 서버 묶음 `build/home-update/261124-dropped` → `REF-home-deploy-updater.md` "11-24 내려 둠(DROPPED) 묶음"(업로드·배포 = 사용자)
- 집 서버 배포 끝(11-24 오후, 사용자): 공개 `index-Dzq3rzfK.js`(nexus·direct) · 직전 `index-xkDp1nEF.js` = `text/html`, Claude가 curl로 확인

## 2026-11-24 인증번호(PIN) 묶음
- 사용자 "커밋 머지 하고 build 파일들 만들어주고(회사컴/집서버)" -> 태그 `PIN-261124` · test3용 `build/261124-pin`(+ `swap.sh`, 되돌림 = `261124-dropped`) · `build/261124-pin_win` · 묶음 `build/home-update/261124-pin`(71개). 교체·업로드·배포는 안 함(사용자) → `REF-home-deploy-updater.md` "11-24 인증번호(PIN) 묶음"
- 되돌림 확인: 임시 DB에 새 빌드로 `00024` 적용 뒤 옛 빌드(`261124-dropped`)를 띄움 = 로그인 200, 가입·재설정 요청 500. 새 빌드 시동·가입·428 확인, 임시 DB 삭제
- 사용자 "둘다 교체했어" -> Claude 확인: test3 8013 = `261124-pin/supervisor`(`swap.sh` 로그 없음 = 터미널에서 직접 켠 것으로 보임)·`nexus_build` `00024` · 공개 nexus·direct `index-BlpYkplY.js`, 옛 js `text/html`, 로고 png, 새 API 401
- 사용자 "집서버에서도 메일이 오는거 확인했어" — 배포 확인 끝

## 2026-12-04 밤 제스처 묶음
- `build/home-update/261204-gesture` 만듦(desk.exe -> supervisor.exe, worker.exe, web, `261124-pin` steps 4개). 같은 때 test3도 `261204-gesture`로 교체. 업로드·배포 = 사용자 → `REF-home-deploy-updater.md` "12-04 제스처 묶음"
- 12-05 0시대 사용자 집 서버 배포 끝 -> 공개 해시 `index-BgKfNQra.js`(nexus·direct) 확인, BACKLOG "집 서버에 서버 수정 넣기" 지움
- 사용자 확인: 집 서버 `supervisor.err.log` `Loaded` 줄 비밀값 4개 가려짐(로그 비밀값 가림 집 서버 반영 끝)

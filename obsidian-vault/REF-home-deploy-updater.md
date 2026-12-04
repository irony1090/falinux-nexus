# REF — 집 서버 배포: updater 이후 (2026-11-03 신설)

> → 이력 `history/home-deploy-updater.md` · 옛 묶음 11-05~11-11 `REF-home-deploy-updater-1105.md` · updater 도입·설치(11-03~11-04 묶음·updater 교체) `REF-home-deploy-updater-setup.md` · 그 전 수동 묶음(drag 등) `REF-home-deploy.md` · updater 구현 `REF-update-p4.md` · 진행 `CURRENT.md`
> 서버 PC 폴더 = `C:\Nexus`(supervisor `localhost:8013`, 작업 `Nexus`). 묶음 위치 = `build/home-update/`(git 제외)

## 묶음 규칙: 갈아치우기 (2026-11-08 사용자 "앞으로는 A로")
- **다음 묶음부터** `steps.json`의 `"uses"` 다음 줄에 `"replace": ["nexus-steps", "web"]`를 넣어 만든다(지난 묶음 것을 승계할 때도 이 줄이 있는지 확인)
- 근거: 집 서버 updater `UPDATER-FILES-261104`가 갈아치우기 지원 · 두 폴더 모두 updater 거절 조건에 안 걸림 · 단계 스크립트는 staging 사본으로 실행(`cmd/updater/job.go` `script`)이라 copy 중 `nexus-steps/`를 비워도 됨 · 지운 파일은 backup -> restore로 되돌아옴 · `web/`에 쌓인 옛 해시 assets 정리. 설계 → `REF-update-replace.md`
- 주의: 두 폴더에 묶음에 없는 파일을 손으로 넣었다면 지워짐(백업은 남음, `*.old-*`는 남김)

## 12-04 제스처 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261204-gesture/`(파일 137개, 49M): `build/261204-gesture-win`의 `desk.exe`를 **`supervisor.exe`로 이름 바꿔** 넣음(집 서버는 갈아탄 뒤에도 `supervisor.exe`·`supervisor.env`·작업 `Nexus` 이름 그대로, 배포 15 묶음과 같음, 태그 `DESK-GESTURE-261204`) · `worker.exe`(`WORKER-GESTURE-261204`, 코드 변경 없음·묶음 규칙상 포함) · `web/`(`index-BgKfNQra.js` = test3 `build/261204-gesture`와 같음) + **`261124-pin`의 `steps.json`(`replace` 있음)·`nexus-steps/` 4개(stop·dbdump·start·prune) 그대로**(배포 15 묶음의 같은 4개와 diff 같음). updater·deskmove 제외. 새 마이그레이션 없음, env 추가 없음
- 내용 = master `c264966`: 찾음-E 고침(`dbTail`) · desk 시작 로그 비밀값 가림 · 보드 제스처 손질(`REF-board-gesture-fix.md`). **`261204-desk` 재배포 금지(찾음-C)** -> 새 이름
- 찾음-E 주의: 이 배포의 단계 로그는 아직 옛 desk(배포 15)가 받음 -> 단계 출력은 짧은 영어(ASCII)라 4KB 자르기·한글 끊김 없음. 예외 = `90-prune` "skip (in use?)" 줄의 Windows 오류 메시지(한글·CP949일 수 있음) — 나면 그 단계 기록이 `running`으로 남을 수 있음(배포 자체는 진행)
- dbdump = `supervisor.env`의 `DB_NAME`(갈아탄 뒤 = desk DB)을 덤프
- 배포 뒤 확인(Claude가 curl) = 공개 `index.html`이 `index-BgKfNQra.js`(nexus·direct) · 직전 `index-DSkuiTCg.js` = `text/html`(갈아치우기) · 집 서버 `supervisor.err.log`(표준 오류 = `log.Printf`, `supervisor.log`는 표준 출력 = echo 배너만) 마지막 `Loaded` 줄에 DB 비밀번호가 가려졌는지(사용자 확인)
- **결과(12-05 0시대)**: 사용자 배포 끝. 공개 `index.html` = `index-BgKfNQra.js`(nexus·direct 둘 다) · 직전 `index-DSkuiTCg.js` = `text/html`(갈아치우기 동작) · 새 js = 200 `text/javascript`. Claude가 curl로 확인. 로그 비밀값 가림 = 사용자가 `supervisor.err.log` 00:01:56 `Loaded` 줄로 확인(비밀값 4개 `***`)

## 11-24 인증번호(PIN) 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261124-pin/`(파일 71개, 56M): `build/261124-pin_win`의 `supervisor.exe`(`SUPERVISOR-PIN-261124`)·`worker.exe`(`WORKER-PIN-261124`, 코드 변경 없음·묶음 규칙상 포함)·`web/`(`index-BlpYkplY.js` = test3용 `build/261124-pin`과 같음, `mail-logo.png` 있음) + 내려 둠 묶음의 `steps.json`(`replace` 있음)·`nexus-steps/` 그대로(diff 같음, 키 파일 없음). updater 제외. env 추가 없음(메일 env는 11-23에 들어감, 로고 = 서버 `PUBLIC_URL`의 `/mail-logo.png`)
- 내용 = 메일 6자리 인증번호(`REF-email-pin.md`). **새 마이그레이션 `00024`**(`email_tokens` 다시 만듦 + `email_attempts`) — 배포 전에 보낸 메일 링크는 무효, 로그인 중인 사람은 그대로
- **rollback 주의(임시 DB로 확인)**: 파일만 되돌리면 옛 빌드 시작·로그인은 되지만 **새 가입·재설정 메일이 500**(`token_hash` 칸 없음). 오래 되돌려 둘 거면 `00024`의 `-- +goose Down` 절 SQL을 돌리고 `goose_db_version`의 24 행을 지우거나 dbdump를 복원
- 배포 뒤 확인 = 공개 `index.html`이 `index-BlpYkplY.js`(nexus·direct) · 직전 `index-Dzq3rzfK.js` = `text/html` · `/mail-logo.png` = `image/png` · `/api/users/email/verify` POST = 401(새 API) · 가입이나 재설정 메일 1통 — **11-24 사용자가 집 서버에서 메일 받음 확인**
- **결과(11-24)**: 사용자가 test3·집 서버 둘 다 교체. 공개 `index.html` = `index-BlpYkplY.js`(nexus·direct 둘 다) · 직전 `index-Dzq3rzfK.js` = `text/html`(갈아치우기 동작) · `/mail-logo.png` = `image/png` · `/api/users/email/verify` = 401(새 API). test3 = 8013 `261124-pin/supervisor`, `nexus_build` 마이그레이션 `00024`. Claude가 curl로 확인

## 11-24 내려 둠(DROPPED) 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261124-dropped/`(파일 72개): `build/261124-dropped_win`의 `supervisor.exe`(`SUPERVISOR-DROPPED-261124`)·`worker.exe`(`WORKER-DROPPED-261124`, worker 코드는 상태 값 추가뿐·묶음 규칙상 포함)·`web/`(`index-Dzq3rzfK.js` = test3용 `build/261124-dropped`와 같음) + 11-23 묶음의 `steps.json`·`nexus-steps/`에서 **`mailenv` 단계와 `02-mail-env.ps1`·`mail.env`(API 키)를 뺌** — 메일 env는 11-23에 서버 `supervisor.env`에 이미 들어갔고, `replace`로 서버 `nexus-steps/`의 키 파일도 지워짐. `updstore.Check` 오류 0. updater 제외
- 내용 = 미접속 장비 강제 종료 내려 둠(`REF-process-kill.md` "내려 둠"). **새 마이그레이션 `00023`**(status CHECK 교체만). 옛 빌드도 DROPPED 문자열을 그대로 읽음 → rollback = 파일 복원만으로 돎(DROPPED 행은 남음)
- 배포 뒤 확인 = 공개 `index.html`이 `index-Dzq3rzfK.js`(nexus·direct) · 직전 `index-xkDp1nEF.js` = `text/html`
- **결과(11-24)**: 사용자가 배포. 공개 `index.html` = `index-Dzq3rzfK.js`(nexus·direct 둘 다) · 직전 `index-xkDp1nEF.js` = `text/html`(갈아치우기 동작). Claude가 curl로 확인

## 11-23 이메일 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261123-email/`(파일 74개): `build/261123-email_win`의 `supervisor.exe`(`SUPERVISOR-EMAIL-261123`)·`worker.exe`(`WORKER-EMAIL-261123`, 코드 변경 없음·묶음 규칙상 포함)·`web/`(`index-xkDp1nEF.js` = test3용 `build/261123-email`과 같음) + 261112 계정 묶음의 `nexus-steps/` + **새 단계 `mailenv`**. updater 제외
- **`mailenv` 단계(사용자 "api 키도 넣어서")**: copy 뒤·start 앞에 `nexus-steps/02-mail-env.ps1`(ASCII만)이 staging의 `nexus-steps/mail.env`(`BREVO_API_KEY`·`MAIL_FROM`·`PUBLIC_URL=https://nexus.irony1090.app`)를 `C:\Nexus\supervisor.env`에 넣음 — 같은 키 줄이 있으면 바꾸고 없으면 덧붙임, 고치기 전 `supervisor.env.bak-<DEPLOY_ID>`, UTF-8 BOM 없이 씀(PS 5.1 `Set-Content`는 BOM·한글 깨짐). **API 키가 묶음 안(`mail.env`)과 서버 `C:\Nexus\nexus-steps\mail.env`에 남음** — 묶음 폴더를 남에게 넘기지 말 것. 이 PC에 PowerShell이 없어 스크립트 실행 시험 못 함, `steps.json`은 `updstore.Check`로 오류 0
- 내용 = 파트(이메일 인증·찾기)(`REF-email.md`). **새 마이그레이션 `00022`**(칸·표 추가만). 옛 빌드 쿼리는 칸 이름을 나열(sqlc)해서 **rollback = 파일 복원만으로 돎**(env에 남는 메일 줄은 옛 빌드가 무시). 기존 회원 = 이메일 없음·로그인 그대로, 찾기는 계정 탭에서 이메일 인증 뒤
- 확인할 것: ① Brevo가 처음 보는 IP의 API 호출을 막을 수 있음(Brevo 보안 "Authorised IPs") -> 집 서버 첫 발송이 실패하면 Brevo에서 그 IP 허용 ② 배포 뒤 공개 `index.html` = `index-xkDp1nEF.js`(nexus·direct) · `POST /api/users/password/reset-request` 응답 · 서버 `supervisor.err.log`에 `[mail] 발송 켜짐=true`
- **결과(11-23)**: 사용자가 배포, 집 서버에서 이메일 인증 성공(사용자 확인 — `mailenv` 단계·Brevo IP 문제 없음). 공개 `index.html` = `index-xkDp1nEF.js`(nexus·direct 둘 다) · 직전 `index-C_I6HIQo.js` = `text/html`(갈아치우기 동작) · `POST /api/users/password/reset-request` 빈 본문 = 400(새 API, 옛 빌드면 404). Claude가 curl로 확인

## 11-13 로그인 자동완성 묶음 — web만 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261113-login-autocomplete/`(파일 63개): `web/`(`index-C_I6HIQo.js`, `build/261113-login-autocomplete/web` = test3에 넣은 것과 같음) + 11-12 알림 찰떡 묶음의 `steps.json`(web 전용, `replace` 있음)·`nexus-steps/` 그대로(diff 같음). exe 없음 — 사용자 "web만"(11-13 선택)
- 내용 = 로그인·가입·비밀번호 변경 칸 `autocomplete="off"`(`REF-account.md` "로그인 자동완성 끄기"). Go 변경·새 마이그레이션 없음(`00021` 그대로) -> rollback = restore만
- 배포 뒤 확인 = 공개 `index.html`이 `index-C_I6HIQo.js`를 가리키는지(nexus·direct), 직전 `index-DjIbCsCR.js`는 `text/html`
- **결과(11-13)**: 사용자가 배포. 공개 `index.html` = `index-C_I6HIQo.js`(nexus·direct 둘 다) · 직전 `index-DjIbCsCR.js` = `text/html`(갈아치우기 동작) · `/api/users/session` = 401. Claude가 curl로 확인

## 11-12 알림 찰떡 묶음 — web만 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261112-notice/`(파일 63개): `web/`(`index-DjIbCsCR.js`, `build/261112-notice/web` = test3에 넣은 것과 같음) + 261112 계정 묶음의 `nexus-steps/` 그대로 + **web 전용 `steps.json`**(아래). **supervisor.exe·worker.exe 없음** — 사용자 "홈서버용 역시 web만"(11-12), 묶음 규칙 "worker 항상 포함"의 예외(그 규칙의 근거였던 옛 `update.ps1`과 달리 updater `copy`는 묶음에 있는 파일만 덮으므로 exe는 서버 것이 그대로 남음)
- 내용 = 알림 drawer·토스트·전송 찰떡(`history/design-chaltteok.md` "11-12", 프론트만). Go 변경·새 마이그레이션 없음(`00021` 그대로) -> rollback DB 복원 불필요
- **web 전용 단계(사용자 "web 파일만 교체되는데 supervisor를 재시작해?" → 바꿈)**: deploy = `backup` → `copy` → `prune`(stop·dbdump·start 뺌), rollback = `restore`만. 근거 = supervisor가 `web/`을 요청 때 디스크에서 읽음(`REF-build.md` "웹만 교체"), `updstore/steps.go`에 stop·start 필수 조건 없음(임시 테스트로 `Check` = 오류·경고 0). **집 서버에서 처음 쓰는 구성** — 배포 결과를 여기 적을 것. 다음에 web만 바꿀 때 이 `steps.json`을 승계
- **결과(11-12)**: 사용자가 web 전용 단계로 배포 — 처음 쓴 구성, 문제 없음. 공개 `index.html` = `index-DjIbCsCR.js`(nexus·direct 둘 다) · 새 CSS `index-CT-pJBCN.css`에 `toast-x` 있음 · 직전 `index-Ca04n1MO.js` = `text/html`(갈아치우기 동작) · `/api/users/sessions` = 401(supervisor 응답 정상). Claude가 curl로 확인
- 배포 뒤 확인 = 공개 `index.html`이 `index-DjIbCsCR.js`를 가리키는지(nexus·direct), 직전 `index-Ca04n1MO.js`는 `text/html`

## 11-12 계정 묶음 (Claude가 만듦, 업로드·배포 = 사용자)
- `build/home-update/261112-account/`(파일 65개): `build/261112-account_win`의 `supervisor.exe`(`SUPERVISOR-ACCOUNT-261112`)·`worker.exe`(`WORKER-ACCOUNT-261112`, 코드 변경 없음·묶음 규칙상 포함)·`web/`(`index-Ca04n1MO.js` = test3용 `build/261112-account`와 같음) + 261111 묶음의 `steps.json`(`replace` 이미 있음)·`nexus-steps/` 그대로(diff 같음). updater 제외
- 내용 = 파트(계정)(`REF-account.md`) + 푸터 배지 잘림. **새 마이그레이션 `00020`(아이디 평문 이전)·`00021`(`user_sessions`)** — start 때 적용, **전원 한 번 재로그인**
- **배포 전 확인**: `build/home-update/261112-account-check.ps1`(사용자 요청으로 파일화, ASCII만 — `C:\Nexus\supervisor.env`로 psql 접속, 마지막 줄 `RESULT: SAFE/OK/STOP`, 이 PC엔 PowerShell이 없어 실행 시험 못 함) 또는 같은 내용 `.sql`(묶음 밖, 읽기만) -> 0행이면 안전. 관리자가 나오면 배포하지 말 것(아이디가 비어 아무도 못 고침)
- **rollback 주의**: `00020`이 아이디를 평문으로 바꿔서 **파일 복원(rollback)만으로는 옛 빌드에서 로그인이 안 됨**(옛 코드는 입력을 해시해서 비교) -> 되돌리려면 `01-dbdump` 덤프로 DB도 복원
- 배포 뒤 확인 = 공개 `index.html`이 `index-Ca04n1MO.js`를 가리키는지(nexus·direct) + `/api/users/sessions` = 401(새 API)
- **결과(11-12)**: 사용자가 배포(배포 전 확인 SAFE, 회원 1명). 공개 `index.html` = `index-Ca04n1MO.js`(nexus·direct 둘 다) · `/api/users/sessions` = 401 · 직전 `index-DYuchPlR.js` = `text/html`(갈아치우기 동작). Claude가 curl로 확인

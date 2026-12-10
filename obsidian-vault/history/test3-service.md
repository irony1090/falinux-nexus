# history — test3 서비스 실행

> → `REF-test3-service.md` / → `history/build.md` / → `CURRENT.md`

## 2026-11-30
- 사용자 질문: 재부팅해도 build에서 지정한 빌드로 서비스 실행하는 법. 확인 = Linger=yes, PostgreSQL = docker `postgres15`(`restart=no`), test3는 사용자 터미널에서 손으로 띄운 상태(`261124-pin`)
- 사용자 선택 = 사용자 서비스 + 링크. 사용자가 `build/CURR/` 링크를 만들었으나 처음엔 `261124-pin/supervisor`(링크 폴더 기준이라 깨짐) -> `../261124-pin/...`로 고침, sha256 일치 확인
- Claude가 서비스 파일 2개 작성(`systemd-analyze verify` 오류 없음, daemon-reload). enable·옮기기는 사용자
- 사용자: `docker update --restart unless-stopped postgres15`
- 사용자: 손으로 띄운 supervisor 501408·worker 503053 kill -> `enable --now`. 11:19 확인(Claude): 둘 다 enabled·active, 8013 = 200, supervisor `nexus_build` 마이그레이션 24, worker `CLAUDE*` 0개, `[hold] 다시 붙음` 3개(20526·70765·208229), 등록 완료
- **발견**: worker가 `wss://nexus.irony1090.app`(집 서버)에 붙음 — sqlite `supervisors` rank 0 = 집 서버, 1 = `ws://localhost:8013`, 2 = direct. 의도인지 사용자에게 물음
- 사용자 답: 요즘 집 서버에 붙여 놓고 씀 = 의도. 고칠 것 없음

## 12-10 — 이름 desk -> supervisor 되돌림 + 푸시 빌드 교체
- 계기: 재부팅 뒤 사용자가 "env에 푸시 키가 없다"고 봄(`desk.env.bak-261210`를 본 것으로 추정 — 실제 `build/desk.env`엔 키 3줄 있었음, 옛 `261209-label`이라 안 씀) -> "헷갈리니 desk 네이밍을 supervisor로, desk로 나눌 필요 없음"
- O1(옛 supervisor 치우기): `nexus-supervisor.service`(옛, disabled) · `build/supervisor.env` · `supervisor.env.bak-261123`(API 키 든 것) · 끊긴 링크 `CURR/supervisor` 삭제 · `DROP DATABASE nexus_build`(접속 0) — 사용자 승인
- O2(이름 바꾸기 + 교체): `disable --now nexus-desk` -> `ALTER DATABASE nexus_build_desk RENAME TO nexus_build_supervisor` -> `desk.env`(+`.bak-261210`) -> `supervisor.env`, `DB_NAME` 고침 -> 새 `nexus-supervisor.service`(옛 nexus-desk 파일에서 이름만 바꿔 생성, nexus-desk 파일 삭제) -> `CURR/supervisor`·`CURR/worker` -> `261209-push` -> `enable --now nexus-supervisor` · `restart nexus-worker`
- O3(확인, 10:17): 둘 다 active, exe = `261209-push/*` · 8013 웹 `index-Dubd1gA7.js` · `/sw.js`·`/manifest.webmanifest` 200 · goose v9(`00009_push.sql` 적용) · `user_sessions` 9행 남음(로그인 유지) · 시작 로그에 VAPID 공개키 읽힘. 푸시 [받기] 폰 확인 = 사용자
- 사용자 폰에서 test3 푸시 수신 확인(12-10 오전)

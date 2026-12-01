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

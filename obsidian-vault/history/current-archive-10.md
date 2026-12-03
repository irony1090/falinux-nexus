# CURRENT 보관 10 (12-03~)

> → `CURRENT.md` · 앞 보관 = `history/current-archive-9.md`

## 12-03 /vault 내려보냄 — CURRENT "하던 일" 블록 원문
## 하던 일 / 다음 한 걸음
- **방금 끝낸 것 = S4(구역·방문자) 마감(12-02 밤)**: S4-1(링크 거절)~S4-5(다시 돌리기), 시험 10개 실패 0 → `REF-react-rework-s4.md`(약속: 초대-1(손님 = users 행)~초대-7(누가 와 있나)) · `REF-react-rework-s4-build.md`(구현·시험·남은 것) · `history/react-rework-cards.md` 12-02 밤~ 줄
- **12-03 Q1(다음 단계) 답 = F5(구역·방문자 화면)부터**(사용자). 다음 한 걸음 = F5 계획 표·확인할 점 조율 -> 시안(F5-0)
  - 12-03 F5 시안 v2(https://claude.ai/artifact/4sjQ1cuoKXTQeRL3cwK8Nr): F5-Q1(라벨 방식) = 바깥 탭 · Q2(라벨 자리) = 왼쪽 · Q3(구역을 옮길 때 카드) = 같이 옮김(S3 서버 약속 고침) · 초점-1(두 번 누르기 = 가로 맞춤) · 분할-4(맞춤 유지 48px) → `REF-react-rework-f5.md`. 시안 v3 게시(분할-5~7: 맞춤 유지·구역 크기 따라감·밀어 넣기·경계선 끌기·비율 유지) · 폰 화면 = F5에 넣음 -> 시안 v4(겹침-1 가·나·다 비교) · v5 겹침-1 = 가+나 옅게 · F5-Q9 = 맞춘 카드는 종류 최소까지 · F5-Q10 = 경계선으로 · 시안 확정(v5) -> 구현 계획 표 -> 구현 계획 표
- **정한 것(어기면 안 됨)**: 손님 = 보기까지·`users` 행(`is_guest`) · `requireSession` = 회원만(손님 403), 손님에게 여는 API는 `requireVisitor`로 일부러 바꿈(새 API도 기본 거절) · 손님 구역 행 = 링크에 묶임(FK CASCADE), 같은 구역 둘째 링크 = 늦게 끝나는 링크로 옮김 · 누가 와 있나 = 주인 + 그 탁자 구역 사람만 · 장비 꺼짐 = 방문자 카드 열기 409 · worker `Root` 빈 값 = 제한 없음(주인·옛 supervisor)
- **남은 것(답 대기 아님)**: 새 worker 배포 전엔 링크 거절이 안 걸림(손님을 실제로 받기 전 배포, 그때 사용자에게 물음) · 개발 desk(8022)는 14:39 뒤 다시 안 띄워 옛 코드(migration `00006` 미적용) · 안 본 것 = 손님의 장비·터미널 항목, Windows 링크 판정, 옮겨 묶기 ∥ 링크 끊기 동시 실행
- **herdr 칸(w7, 다 끝나 쉬는 중)**: `s4-links`(w7:pA) · `s4-test`(w7:pC) · `s4-rerun`(w7:pD) · 옛 `f3-term`(w7:p4). 다시 쓰려면 `/context` 70% 확인, 안 쓰면 닫아도 됨
- 지시문·로그(재부팅하면 사라짐) = scratchpad `s4/`(`brief-s4-1.md`·`-1b`·`-4`·`-4-stage2`·`-4-rerun`·`-5`, `rerun5/`)


## 12-03 /vault 내려보냄 — 줄 원문(떠 있는 것·다음 할 것)
  - **떠 있는 것(12-02 11시 다시 띄움, 09:57 재부팅 뒤)**: desk `127.0.0.1:8022`(`go run`, 로그 `apps/core/cmd/desk/log/desk.log`, 띄우기 = `cmd/desk`에서 `env $(env | grep -o '^CLAUDE[A-Z_]*' | sed 's/^/-u /') setsid go run . -env dev.env >> log/desk.log 2>&1 < /dev/null &`, 끌 땐 `ss -ltnp | grep 8022`로 pid + `go run` 부모도) · desk worker(`cmd/worker`에서 같은 식으로 `go run . -env desk.env`, 장비 `desk-dev`, 로그 `cmd/desk/log/desk-worker.log`) · vite 8021(`apps/frontend-react`에서 `npm run dev`) · test3 8013(systemd, **끄지 않음**) · herdr 탭 `w7:t1`: 이 대화 `w7:p1` + 칸 `f3-term`(`w7:p4`) · `f4-folder`(p5) · `f4-device`(p6) · `f4-viewer`(p7) — 셋 다 끝남(사용자가 정리할 때까지 둠). desk는 12-02 14:39 뒤로 다시 안 띄움(서버 코드 변경 없음). 옛 칸 `desk-s0`·`react-f0f1`은 재부팅으로 없어짐. desk는 12-02 14:39 다시 띄움(영상 위치 API 반영). 개발 탁자(기본 탁자)에 카드 28 = 셸 터미널 · 카드 29 = Claude Code 터미널(재현용, 닫아도 됨). 계정 `deskadmin`(비밀번호는 `apps/frontend-react/.env.development.local`)
  - **다음 할 것**: ① 다음 단계 고르기: F5(구역·방문자 화면, 시안 먼저 = 계획 순서 "F5 = S4 + 시안 뒤") / F6(모바일 키보드) / F7(관리·업데이트·계정 화면) ② 손님을 실제로 받기 전 새 worker 배포(링크 거절, 사용자에게 물음) ③ 파트 마감 때 커밋 한 번(미커밋 = `apps/core/cmd/desk/`·`internal/desk/`·`apps/frontend-react/`·`scripts/check/desk/`·`apps/core/sqlc.yaml`·`.gitignore`·vault 새 REF `-desk`·`-front`·`-s1`·`-s2`·`-s3`·`-s3-build`·`-f3`·`-f3-build`·`-f4`·`-f4-build`·`-f4-test`·`-s4`·`-s4-build`·`history/react-rework-build.md`·`history/react-rework-cards.md`·`history/current-archive-9.md`·CURRENT·MEMORY·HISTORY·BACKLOG·`-plan`·`-mock`·`-wants`·`REF-test3-service.md`)

## 12-03 낮 /vault 때 내려보냄 (CURRENT "⚠️ 다음 세션 시작 시" 블록에서)
  - **F3(터미널 카드)·카드 이름 = 끝(12-02)** — 상태 줄 원문 → `history/current-archive-9.md` "12-02 저녁 내려보냄", 상세 = `-f3`·`-f3-build`·`REF-react-rework-s1.md` "카드 이름"
  - 옛 진행 줄(S3-4 시험 고침·12-01 사용자 결정 목록·복사-1 조율·F2 첫 판 실패 경위) 원문 → `history/current-archive-9.md` "12-02 내려보냄"


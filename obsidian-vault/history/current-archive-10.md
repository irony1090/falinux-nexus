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

## 12-04 낮 /vault 내려보냄 (test3 갈아탄 직후 · 집 서버 리허설 중의 CURRENT 맨 위 세 블록 원문)

### 세션 시작 시 먼저 할 것 (12-04 낮, test3 갈아탐 · 리허설 칸 진행 중)
1. test3 = 사용자 확인 끝 · 집 서버 미리 보기 = `CHECK OK`(사용자가 `ALTER ROLE irony CREATEDB` 함, 12-04 낮). **집 서버 적용 전 남은 것 = 리허설 칸 결과(아래 3번) + ps1을 Windows에서 돌려 볼지 결정**
2. **테마·로고**: 고침 칸 `fix-logo` 끝(실패 0) → `REF-react-rework-theme.md`. 새 화면을 test3와 집 서버 묶음에 넣음. 사용자 눈 확인(test3 또는 test1: 로고·설정 탭 "테마") 대기 -> 좋으면 **커밋 여부 물음**(테마 + 로고 + `cmd/deskmove` + 빌드 스크립트 + 시험 스크립트 + vault). 알약의 글자 NEXUS를 로고로 대신한 것은 Claude가 정한 것 — 글자도 같이 둘지 물어 둠
3. **M-3b(집 서버 묶음)** → `REF-react-rework-m-home.md`: 묶음 `build/home-update/261204-desk/` 만듦(단계 스크립트·Windows 실행 파일, **`web/`는 아직** — 고침 칸이 끝나면 React 화면 다시 빌드해 test3 `build/261204-desk/web`과 묶음 `web/`에 넣음). **리허설 칸 결과 확인**: herdr 칸 w7:p5 `cutover`(Sonnet xhigh, 지시문 scratchpad `m3b/rehearse.md`, 새 시험 `scripts/check/desk/cutover.py`, 포트 5071~, 임시 DB `nexus_cut_*`). 남은 것 = ps1을 Windows(VM `nexus-win`)에서 돌려 볼지 · 사용자에게 `deskmove.exe -check`를 집 서버에서 먼저 돌려 달라고 할지 · 적용(오늘 되면 회사에서 집 서버 Nexus 업데이트 app, 안 되면 사용자가 집에서)
4. 대화 모델 = **Fable**(12-04 사용자가 `/model`로 바꿈, 기본값으로도 저장됨). M이 끝나면 Opus로 돌아가자고 말한다

### 열린 질문
- 확정: M-Q3 = 안 A(복사만) · M-Q4 = 안 1(주소·포트 그대로) · M-Q5 = test3 -> 곧바로 집 서버 · M-Q6·Q7 = 오늘 회사에서 되는 데까지, 안 되면 집에서 · M-Q8 = test3 끊음(11:33) · M-Q9 = 로고 고치면서 테마 찾은 것 둘도 같이(Sonnet xhigh 칸)
- 로고: 알약의 글자 NEXUS를 로고 그림으로 **대신**함(옛 Vue와 같게, Claude가 정함 — 사용자 답 없었음, 결과를 보여 줄 때 "글자도 같이 둘지" 한 번 물음)

### 하던 일 / 다음 한 걸음
- **지금 = M(옮기고 갈아타기·옛 것 지우기)**: M-0(조사)·M-1(옮김 규칙)·M-2(옮김 도구 `cmd/deskmove`)·M-3a(빌드 스크립트) 끝, 빌드본 `build/261204-desk/` 준비(12-04 낮). **M-4a(test3 갈아타기) 끝(12-04 11:33, `nexus-desk` 서비스·DB `nexus_build_desk`)**. 다음 = M-3b(집 서버 묶음). 코드 커밋 전(테마 + deskmove + 빌드 스크립트) → `REF-react-rework-m.md` · 이력 `history/react-rework-m.md`. F7은 12-04 마감 커밋 `1a39c1e`
- **앞 단계 F7(관리·업데이트·계정 화면) F7-1 ~ F7-6 끝(실기기 1~8 통과, 12-03 밤), 커밋 전. 사용자: 계정 창에 설정(옛 "메뉴 줄 위치" = 경로 줄 아래로)이 없다 -> F7-7(설정·계정 창 보강) 구현·시험·고침(시험-F7-7-1~3) 끝, 12-04 실기기 1~4 통과 = F7 끝·커밋 `1a39c1e`** → `REF-react-rework-f7-7.md` → 약속·구현·시험 = `REF-react-rework-f7.md` · 이력 = `history/react-rework-admin.md`
  - 정한 것(어기면 안 됨): F7-Q1(관리 카드 자리) = 관리 전용 탁자(일반 탁자와 안 섞음) · F7-Q2(배치 저장) = 주소 `?t=`(서버 저장 없음) · F7-Q3(카드 단위) = 옛 타일 하나 = 카드 하나, 키 그대로 · F7-Q4(목록 카드) = 닫을 수 없는 카드 `list` · F7-Q5(계정 화면) = 창(계정 알약 메뉴 "계정") · F7-Q6(새 카드 자리) = 서버 탁자 자리 규칙(`feature/desk/place.ts`) + 이음선
  - 코드 지도: 틀 `src/feature/admin/*`(약속 `spec.ts`, 동작 `AdminDesk.tsx`) · 카드 `src/feature/member/**`·`src/feature/updater/**` · 계정 창 `src/feature/user/component/AccountDialog.tsx` · 라우트 `src/app/router.tsx`·`authRoute.ts`(`memberLoader`·`adminLoader`)
  - 시험: `apps/frontend-react/scripts/check/f7-admin.mjs`(격리 5051·5062, 약 5분, 묶음 frame·mine·admin·account·updater·phone, 마지막 448/448, F7-7에서 묶음 settings(`f7-settings.mjs`) 더함) · 경로 줄 아래 = `f4-cards.mjs` 묶음 barat(`f4-barat.mjs`, 54/54) — 다시 돌릴 때 Sonnet high, 전체 한 번 + 실패 묶음만(`ONLY=묶음`)
  - 미룬 것 = `BACKLOG.md` "F7 …" 줄(목록 상태 저장 통일 · 편집기 · 공용 부품·작은 것) + "탁자 알림"(옛 위치 알림 종, F7 마감 뒤 조율, Fable)
- **F6(모바일 키보드) 끝·커밋 `a4c0eef`**(12-03 밤) → `REF-react-rework-f6.md`·`-f6-test`. F5 마감 커밋 `7beb64c`. 브랜치 `feat/react-desk`, push·master 머지 안 함(머지 = 파트 마감 때 `--no-ff`)
- **test1(8011) 개발 서버는 띄워 둔 채 둠**(사용자 "개발 서버는 그대로 두고 내가 확인해야할때마다 다시 켜줘", 12-03 밤): 폰 확인을 부탁하기 전에 떠 있는지 보고 꺼져 있으면 다시 띄운다. 명령 = `apps/frontend-react`에서 `env -u CLAUDE*·HERDR_* PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --bypass-lock`(코드·설정 파일 안 바꿈, 로그 scratchpad `f6/vite-8011.log`). 같은 소스라 고친 코드가 바로 반영됨
- **herdr 칸**: w7:p4 = `fix-logo`(Sonnet xhigh, 끝남 — 다시 쓰기 전 free space 확인) · w7:p5 = `cutover`(Sonnet xhigh, 집 서버 갈아타기 리허설, 12-04 낮). 옛 w7:p3 `f7-77`은 재부팅으로 없어짐.  `agent wait`는 끝나도 시간 초과로 나옴 -> `agent read`로 확인. 칸 보고는 `~/.claude/projects/-home-jh-bae-irony-nexus/<세션>.jsonl` 마지막 assistant 글로 읽음
- **실제 화면 모음**: https://claude.ai/artifact/RAbiJfSEiGhJKW4hYp1UFL (F1~F5 시험 스크린샷, 원본 `apps/frontend-react/scripts/check/out/`). F7 스크린샷 = `scripts/check/out/f7/` · scratchpad `f7-agents/member/shot/`·`updater/shots/`
- **저장소 시험**: 서버 `scripts/check/desk/zones.py`·`invites.py`·`cards.py`·`procs.py` / 프론트 `apps/frontend-react/scripts/check/f2-desk.mjs`·`f3-term`·`f4-cards`·`f5-zones`·`f6-keyboard`·`f7-admin` — 모두 5051을 써서 동시에 못 돌림
- **이전 단계에서 정한 것(계속 지킴)**: F5 구역·카메라 규칙 = `REF-react-rework-f5.md` · S4 손님 = 보기까지(`REF-react-rework-s4.md`) · 사용자에게 말했지만 안 고친 것 = 축소 지도가 꼭짓점 손잡이를 덮을 수 있음 · 이웃 구역 손잡이가 붙음
- **남은 것(답 대기 아님)**: 새 worker 배포 전엔 링크 거절이 안 걸림(손님을 받기 전 배포, 그때 사용자에게 물음) · 안 본 것 = 손님의 터미널 항목, Windows 링크 판정
- **개발 worker 주의**: herdr 칸 안에서 띄우면 터미널 카드 셸이 `HERDR_*` 변수를 물려받음 -> herdr 밖에서 띄우거나 `unset $(compgen -v HERDR_)` 뒤 띄움
- **서버 빌드 확인은 `go build -o /dev/null ./cmd/desk/`**
- **scratchpad = 12-04 재부팅으로 아래 옛 경로 전부 사라짐**(지금 세션 = `/tmp/claude-1000/s/478938239935/scratchpad/`, `dev/`에 desk worker·vite 8011 로그) 옛 `/tmp/claude-1000/-home-jh-bae-irony-nexus/cdce813d-4841-428a-ad22-5325348656a5/scratchpad/`: `f7-agents/`(지시문 common·f7-member·f7-updater·f7-test·f7-rerun·f7-77·f7-77-rerun, 칸들의 확인 스크립트·로그, F7-7 로그·스크린샷 `f7-agents/f77/`) · `f7/settings.mjs`(설정 직접 확인, `scripts/check/out/`에 복사해 돌림) · `f7/smoke.mjs`(관리 탁자 직접 확인) · `f6/`·`f6-agents/` · `f5-agents/`·`s5/`·`gallery/`·`f5-mock/`
- **개발 서버**: desk 8022 · desk worker(`cmd/worker` `-env desk.env`) · test1 vite 8011 = 12-04 10:00 재부팅 뒤 다시 띄움 · vite 8021 · test1 vite 8011. desk 다시 띄우는 법 = PID로 내림(`ss -ltnp | grep 8022`, 부모 `go run`도) -> `cd apps/core/cmd/desk && env -u CLAUDE… setsid go run . -env dev.env > log/desk.log 2>&1 &`

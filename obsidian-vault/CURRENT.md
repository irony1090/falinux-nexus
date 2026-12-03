# CURRENT

## 세션 시작 시 먼저 할 것 (12-03 밤, F6 끝·커밋 · F7 조율 중)
1. **F7(관리·업데이트·계정 화면) 조율 중**: 사용자 "다음 단계도 탁자 + 카드 형태면 좋겠어" -> 답 F7-Q1(관리 카드 자리) = **가) 관리 전용 탁자**(주소 `/devices`·`/admin`·`/updater` 그대로, 화면만 탁자 + 카드, 일반 탁자와 안 섞임) · F7-Q2(배치 저장) = **주소에 저장**(옛 Vue `?t=`처럼) · F7-Q3(카드 단위) = **옛 타일 하나 = 카드 하나 그대로**. 다음 = 조사(옛 Vue `feature/member`·`feature/updater` 약 3,700줄, desk 서버의 관리·updater API) 뒤 **계획 표(난이도·모델·빠른 진행안)를 보이고 진행 신호를 받음**. 계정 화면(창 그대로 / 카드)은 계획 때 같이 물음
2. F6(모바일 키보드) 끝·**브랜치에 커밋함**(12-03 밤 사용자 "커밋") → `REF-react-rework-f6.md` · `-f6-test`
3. **test1(8011) 개발 서버는 그대로 둠**(사용자 "개발 서버는 그대로 두고 내가 확인해야할때마다 다시 켜줘", 12-03 밤): 사용자가 폰 확인을 해야 할 때마다 떠 있는지 보고, 꺼져 있으면(재부팅 등) 다시 띄운다. 띄우는 명령 = `apps/frontend-react`에서 `env -u CLAUDE*·HERDR_* PORT=8011 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test1.falinux.com setsid nohup node_modules/.bin/vite --host 0.0.0.0 --bypass-lock`(지금 PID 3643402)
4. herdr 칸: `f6-keyboard`(w7:p2)는 끝냄(셸만 남음) · `f6-rerun`(w7:p3, Sonnet high)은 쉬는 중(쓴 토큰 121k). 대화 모델 = Opus(12-03 밤 사용자가 되돌림)

## 열린 질문
없음(F6-Q7(F6 커밋) = 커밋 · F6-Q8(test1 서버) = 그대로 두고 필요할 때 다시 켬 · F7-Q1 ~ Q3 = 위 1번)

## 하던 일 / 다음 한 걸음
- **지금 = F6(모바일 키보드) 끝(12-03 밤, 이력 `history/react-rework-cards.md`)**: 약속·구현 = `REF-react-rework-f6.md`. 직접 확인 폰·태블릿 21/21. 커밋 안 함. 정한 것 = F6-Q1(터미널 맞춤 방식) 카메라·띄우기 둘 다 만들고 머리 띠에서 고름 · F6-Q3(Edge 빈 띠 실험) 안 함 · F6-Q2(키 목록) PgUp·PgDn 추가 · Q8(실기기 확인 방법) F6-7에서 한꺼번에. 전체 화면 버튼은 넣었고(아래 줄) F6에서 다룰 몫 = 전체 화면 + 키보드일 때 Edge 키보드 위 빈 띠 40, 키 줄·포커스 카드를 키보드 위로(`REF-react-rework-plan.md` F6 줄)
- **(12-03 저녁) 주소창 막대 실험 끝 -> 전체 화면으로 결정**(F6(모바일 키보드) 앞 확인): 사용자 아이디어(문서를 길게 + 어두운 막 -> 내리면 잠금)를 test1 실험 페이지로 Edge 실기기에서 봄. 숨는 조건이 "사람이 올리기 -> 멈춤 -> 내리기"라 까다롭고 키보드를 닫으면 다시 나와서 **사용자 "그냥 전체화면을 하는게 좋을것같다"**. 측정·규칙 = `REF-mobile-viewport.md` 8절. 이어서 사용자 "그냥 화면에 항상 전체화면 버튼을 띄워두는걸로하자"(막 없음, 카메라에 맞춰 스크롤 움직이기는 Claude가 안 된다고 설명: 스크립트 스크롤은 안 쳐 주고, 진짜 스크롤로 돌리면 올릴 때마다 막대가 나옴). **12-03 저녁 넣음(Opus 직접, 사용자 "지금 넣고 그뒤 F6하자")**: 배율 알약 띠 맨 오른쪽 칸 `FullscreenSeg`(`CameraTools.tsx`, `data-fullscreen=on|off`, `document.fullscreenEnabled`가 없으면 칸 없음 = iPhone Safari) · 폰에선 "전체" 글자를 숨기고 아이콘만(띠가 두 줄로 꺾여서) · 띠 감싸개 `width: max-content`(`Table.tsx`) · `f2-desk.mjs` "전체" 버튼 찾기를 `exact: true`로(새 "전체 화면"과 겹침). 확인 = tsc · vitest 201 · scratchpad `fs/fs1.mjs` 14/14(PC 켜기·끄기·바깥에서 나가기, 폰 탭, 미지원이면 칸 없음). 실기기 확인은 아직. 실험 서버 = scratchpad `barlab-serve.py` 0.0.0.0:8011(PID 3044510), 올리기 = `/up.html?k=<scratchpad/barlab-key>`, 다 쓰면 PID로 내림
- **12-03 저녁 F5(구역·방문자 화면) 마감**: 커밋 `7beb64c`(브랜치 `feat/react-desk`, S1~S5·F0~F5 전부, push·master 머지 안 함 — 머지 = 파트(React 탁자 프론트) 마감 때 `--no-ff`, 사용자 "브랜치에 커밋만"). 약속·결정 = `REF-react-rework-f5.md`(맨 끝 쪽 "구역 카메라" 포함) · 구현·찾은 것·결과 = `REF-react-rework-f5-build.md`(마지막 절 = 시험 칸 결과·고침) · 이력 = `history/react-rework-cards.md` 12-03 저녁
- **실제 화면 모음**: https://claude.ai/artifact/RAbiJfSEiGhJKW4hYp1UFL (F1~F5 시험 스크린샷, 원본 `apps/frontend-react/scripts/check/out/`)
- **저장소 시험(이제 다시 돌릴 때 high로)**: 서버 `scripts/check/desk/zones.py`(1743)·`invites.py`(468)·`cards.py`·`procs.py` / 프론트 `apps/frontend-react/scripts/check/f5-zones.mjs`(묶음 layer·snap·settings·visitor·invite·overlap, 약 5분) — 모두 5051을 써서 동시에 못 돌림. 전체 한 번 + 실패 묶음만 다시
- **사용자에게 말했지만 안 고친 것(원하면 고침)**: 축소 지도가 오른쪽 아래 꼭짓점 손잡이를 덮을 수 있음 · 이웃에 닿은 두 구역은 맞닿은 변 손잡이가 바짝 붙음 · `scripts/check/desk/__pycache__`가 gitignore에 없음(다음 커밋 때 한 줄)
- **12-03 저녁 정한 것(어기면 안 됨)**: 구역 카메라 카메라-1(과녁 = 가로 맞춤)·카메라-2(변 두 번 누르기)·카메라-3(네 변 = 과녁)·카메라-4(다른 구역에서 멈춤), 여백 좌우 24·위 64·아래 72, 위 변 손잡이 = 구역 안쪽(상세 `-f5` "구역 카메라") · 서버: 구역 위 장비·이미지·영상 카드의 인스턴스는 그 구역 사람의 장비 명부·알림 범위(시험-F5-1)
- **이번에 정한 것(어기면 안 됨, 상세 `-f5`)**: 구역 라벨 = 위 변 바깥 탭·왼쪽 · 구역 옮기기 = 위 카드 같이 · 크기 조절 = 맞춘 카드는 칸 다시 계산, 맞추지 않은 카드는 크기 그대로 밀려 들어옴·안 들어가면 구역 안 줄어듦 · 맞춤 = 카드 칸 + 구역 비율, 서버 저장 · 경계선 끌기 = 이웃도 같이·비율 유지, 맞춘 카드 손잡이도 경계선 · 맞춤 유지 48px · 두 번 누르기 = 가로 맞춤(최대 200%) · 두 손가락 = 어디서든 탁자(이미지 카드 핀치 없앰) · 가려진 부분 = 옅은 점선 + 옅은 면 · 메뉴 = 누른 채 밀어서 고름(+ 우클릭) · 폰도 F5에서 · 시험-S5-5(같은 칸에 카드 둘) = 그대로 둠
- **Claude가 구현하며 정한 것(사용자에게 알림)**: 오전 = 구역 위 40px(이름표 자리)도 구역 자리 · 맞출 칸이 좁으면 경계선 자동 이동 · 맞춘 카드는 4000 넘을 수 있음 / 오후 = 구역 크기를 바꾸면 경계선 비율도 `Clamp`로 다시 저장(더 줄어드는 경우와 빈 쪽 15% 때문에 덜 줄어드는 경우 둘 다 있음) · `GET /workers/instances`를 손님에게 엶(S4 손님에게 여는 API 목록이 늘어남) · 구역 밖 끌기 판정에 같이 끌리는 카드 포함 · 주인 얼굴 = secondary 색 · 손님의 탁자 없음 버튼 = "볼 수 있는 탁자로"
- **S4 때 정한 것(계속 지킴)**: 손님 = 보기까지·`requireSession` = 회원만, 손님에게 여는 API는 `requireVisitor`로 일부러 → `REF-react-rework-s4.md`
- **남은 것(답 대기 아님)**: 새 worker 배포 전엔 링크 거절이 안 걸림(손님을 받기 전 배포, 그때 사용자에게 물음) · 안 본 것 = 손님의 터미널 항목, Windows 링크 판정(장비 항목 = 시험-F5-1)
- **개발 worker 주의(12-03)**: herdr 칸 안에서 띄우면 터미널 카드 셸이 `HERDR_*` 변수를 물려받아 그 안에서 `herdr`가 "nested herdr" 거절. herdr 밖 터미널에서 띄우거나 `unset $(compgen -v HERDR_)` 뒤 띄움. 배포(서비스) worker는 해당 없음
- **서버 빌드 확인은 `go build -o /dev/null ./cmd/desk/`**(그냥 `go build ./cmd/desk/`는 `apps/core/desk` 바이너리를 남김, gitignore됨)
- **scratchpad(재부팅 때 사라짐)** `/tmp/claude-1000/-home-jh-bae-irony-nexus/cdce813d-4841-428a-ad22-5325348656a5/scratchpad/`: `f5-agents/`(지시문 `common.md`·`s5-fix1.md`·`s5-fix2.md`·`f5-zones.md` 등, 로그) · `s5/`(Claude 확인 스크립트 `z2`~`z5`·`z7`·`z8.mjs`(구역 카메라) — `apps/frontend-react`에 복사해서 `OUT=… node`) · `gallery/`(화면 모음 원본) · `f5-mock/`(시안 원본)
- **개발 서버**: desk 8022는 12-03 14:4x에 다시 띄움(시험-F5-1·3 고침 포함, 그 뒤 서버 코드 안 바뀜). 다시 띄우는 법 = PID로 내림(`ss -ltnp | grep 8022`, 부모 `go run`도) -> `cd apps/core/cmd/desk && env -u CLAUDE… setsid go run . -env dev.env > log/desk.log 2>&1 &`. vite 8021은 그대로(프론트 고침은 바로 반영)

## 현재 날짜
2026-12-03

> 완료·커밋된 작업의 상세는 `history/*.md`, 설계·재사용 지식은 `REF-*.md`, 마감 파트는 `INDEX-*.md`. 여기는 **현재 상태 + 다음 할 것 + 미해결**만.

---

## ⚠️ 다음 세션 시작 시
- **(2026-12-03 저녁) 진행 중 파트(가칭 "React 탁자 프론트") — 서버 S0 ~ S5 끝 / 프론트 F0 ~ F5 끝(F5 마감 커밋 `7beb64c`). 남은 단계 = F6(모바일 키보드)·F7(관리·업데이트·계정 화면)·M(옮기고 갈아타기·옛 것 지우기). 코드는 Claude가 씀**
  - **방향(확정)**: RR1(카드 방식 뜻 = 자유 배치 + 카메라) · RR2(React로 새로) · RR3(옛 것 그대로·새 것 따로 = 지금 supervisor + Vue는 얼려 두고 별도 supervisor + React, DB 따로, worker 그대로) · RR4(보드 유틸 = community 복사) · RR5(MUI) · RR6(배율 = 자유 확대·축소) · **RR7(새 supervisor = 복사: `cmd/desk`·DB `nexus_desk`, 다 되면 옛 supervisor·Vue 지움, 경계 규칙 = desk는 옛 supervisor 패키지 import 금지)** → `REF-react-rework.md`("옛 것 지우기")
  - **요구** → `REF-react-rework-wants.md`(원함-1(공유 구역) 구역-1~21 · 원함-2(카드 종류) · 원함-3(새 카드 자리와 이음선) · 원함-4(카드 약속): 12-02 약속-6(카드 위 휠)·약속-7(터미널 카드 단축키 끄기) 더함)
  - **시안** → `REF-react-rework-mock.md` · 링크 user vault `user/links.md`: 채택 = 시안 가(타일 그대로) v3 + 짧은 꺾쇠
  - **서버 로직(12-01 전부 확정)** → `REF-react-rework-server.md`(서버-1(저장 단위)·서버-2(카드 종류 표)) · `REF-react-rework-server-rules.md`(서버-3(카드를 넣는 주체) ~ 서버-6(실시간 알림 범위), **프로세스 카드만 각자 닫음**)
  - **계획** → `REF-react-rework-plan.md`: S0(desk 뼈대) -> S1(탁자 저장) -> S2(프로세스 카드)·S3(카드로 판정) -> S4(구역·방문자) / F0(프론트 뼈대) -> F1(공통 기반) -> F2(탁자·카드 틀) -> F3(터미널 카드)·F4(폴더·장비·이미지·영상 카드) -> F5(구역·방문자 화면)·F6(모바일 키보드)·F7(관리·업데이트·계정 화면) / M(옮기고 갈아타기). 진행 방식 = 빠른 진행안(12-01 사용자)
  - **구현 상태(12-02 낮)** — 상세 이력 `history/react-rework-build.md`(~12-01) · `history/react-rework-cards.md`(12-02~)
    | 단계 | 상태 | 시험 | 문서 |
    |---|---|---|---|
    | S0(desk 뼈대) · F0(프론트 뼈대) · F1(공통 기반) | 끝 | 빌드·경계·headless 로그인 | `REF-react-rework-desk.md` · `-front` |
    | S1(탁자 저장) | 끝 | `scripts/check/desk/cards.py` 450 · 447 · 건너뜀 3 | `-s1` |
    | S2(프로세스 카드) | 끝 | `procs.py` 180 · 176 · 건너뜀 4 | `-s2` |
    | S3(카드로 판정) | 끝(시험-5(보기 단계의 복사) = 그대로 둠, 12-02 사용자) | `zones.py` 1,339 · 1,337 · 건너뜀 2 | `-s3`(약속) · `-s3-build` |
    | S4(구역·방문자) = 초대 링크·손님·누가 와 있나 | **끝(12-02 밤)** — S4-1(링크 거절)~S4-5(다시 돌리기), 찾은 것 시험-S4-1~3 고침. 남은 것 = 새 worker 배포 전엔 링크 거절이 안 걸림 | `links.py` 340 · `invites.py` 441 · 다시 돌리기 10개 실패 0 | `-s4`(약속) · `-s4-build` |
    | F2(탁자·카드 틀) | 끝(12-02 아침) | `f2-desk.mjs` 157/157 | `-front` "F2"·"F2 시험" |
    | **F3(터미널 카드)** | **끝(12-02 낮)**: 찾은 문제 넷 고침. 카드 이름 바꾸기도 끝 | tsc · vitest 131 · `f3-term.mjs` 185 · 184 · 건너뜀 1 · `f2-desk.mjs` 157/157 · `procs.py` 182 · 178 · 건너뜀 4 · 실제 Claude Code 확인 | `-f3`(약속) · `-f3-build`(구현·고친 것·시험) |
    | F4(폴더·장비·이미지·영상 카드) | **끝(12-02 밤)** — F4-1(공용 바탕) -> F4-2~4 herdr 칸 셋 -> 공용 고침 1~8 -> F4-5(끌기)·미룬 9 -> F4-6(시험) `f4-cards.mjs` 422 · 421 · 건너뜀 1 · 실패 0, 찾은 것 시험-F4-1(끄는 동안 느림) ~ 6 고침, 7(`f2-desk` 멈춤) = BACKLOG | `f4-cards` 421 · `f2-desk` 216 + 고친 거름 | `-f4`·`-f4-build`·`-f4-test` |
    | S5(서버 보강) · F5(구역·방문자 화면) | **끝·마감(12-03 저녁, 커밋 `7beb64c`)**: F5-1 ~ F5-7 + 시험 고침(시험-S5-2~4·시험-F5-1~6·찾음-F5-1·2·3·5) + 사용자 요청 구역 카메라(카메라-1~4). 시험 = `zones.py` 1743·`invites.py` 468·`f5-zones.mjs`(422, 고친 묶음 layer 82·overlap 41) 실패 0, vitest 201 | `REF-react-rework-f5.md` · `-f5-build` |
    | F6(모바일 키보드) | **끝·커밋(12-03 밤)**: 키 줄 · 카메라 방식·띄우기(머리 띠에서 고름) · 전체 화면 버튼 | `f6-keyboard.mjs` 420 · 419 · 건너뜀 1 · vitest 206 · 실기기 확인 | `-f6` · `-f6-test` |
    | F7(관리·업데이트·계정 화면) · M(옮기고 갈아타기) | 남음 | - | `-plan` |
  - **떠 있는 것(12-03 낮 다시 띄움, migration `00007`)**: desk 8022(`cmd/desk`에서 `go run . -env dev.env`, `CLAUDE*` 변수 지우고 setsid, 로그 `cmd/desk/log/desk.log`) · desk worker(`cmd/worker`에서 `-env desk.env`, 장비 `desk-dev`) · vite 8021(`apps/frontend-react` `npm run dev`) · test3 8013 = systemd(**끄지 않음**) · 계정 `deskadmin`(비밀번호 `apps/frontend-react/.env.development.local`). 원문(띄우는 정확한 명령) → `history/current-archive-10.md`
  - **지킬 것(이 파트 작업 중)**: `pkill`·`killall` 금지(PID로만) · 띄울 때 `CLAUDE*` 변수 지움 · API 키를 찍지 않음(`pgrep -af` 금지, `cmd/worker/desk.env`에 키) · 8013·systemd 서비스·기존 worker를 끄지 않음 · 에이전트는 vault·git 금지 · 커밋은 파트 마감 때 한 번 · herdr 칸을 기다리는 백그라운드 작업엔 최대 시간
  - **대화 모델**: 12-03 오후부터 Opus(사용자가 `/model`로 바꿈, 기본값 저장). Fable은 최상 단계 일 앞에서 먼저 요청
  - **다음 할 것**: 맨 위 "하던 일 / 다음 한 걸음"의 **다음** 줄을 따름(F5 마감 끝 -> 다음 단계 고르기)
- **(2026-11-30) test3 = systemd 사용자 서비스로 옮김**(`nexus-supervisor`·`nexus-worker`, `build/CURR/` 링크 -> `261124-pin`, postgres15 `unless-stopped`). 확인 끝. 이 PC worker는 **집 서버에 붙여 쓰는 중(의도, 11-30 사용자)**. **열린 것**: `swap.sh` 고칠지(재부팅 자동 시작은 12-02 재부팅 때 확인됨) → `REF-test3-service.md`
- **(2026-11-27) 집 서버 Caddy에 `atcha.irony1090.app` -> `localhost:8012` 추가**(Nexus 아님, 인증서 발급 끝·뒤 서버 아직 안 떠서 502). 포트 8012는 미정 값 → `REF-home-direct.md` "도메인 추가 절차"
- 옛 마감 파트 포인터 줄(11-24 인증번호 ~ 10-29 영상 Range·보드 worker 교체·옛 archive 목록) → `history/current-archive-9.md` "12-02 밤 내려보냄"
- **다음 파트** = `BACKLOG.md`에서 고름("타일 ESC로 닫기"는 사용자가 꺼낼 때만, 11-24)

## 운영 상태 (2026-11-02 확인)
- **개발 화면(11-08 확인 뒤 사용자 요청으로 끔)**: test1(8011) vite · test2(8012) dev supervisor 둘 다 꺼짐(11-08 잠깐 켰음), dev worker도 꺼져 있음. 개발 DB `nexus` 마이그레이션 `00019`까지. 다시 띄우는 법 → `REF-test-env.md` "환경"(test1 = `apps/frontend`에서 `VITE_API_URL=https://test2.falinux.com npm run dev`, test2 = `apps/core/cmd/supervisor`에서 `go run . -env dev.env`). test3(8013)는 켜져 있음
- 옛 운영 줄(11-06 "지금 떠 있는 것", `build/` 11-08·11-11·11-12 추가 줄) → `history/current-archive-8.md`(11-24 내려보냄). 주의는 남김: 보관 프로세스 59860 실행 파일 = `build/261103_updater`(그 터미널을 닫기 전엔 지우지 말 것) · test3 `build/261112-account/web.bak-*` 있음
- **`build/`(11-24 추가)**: `261124-pin/`(**지금 test3 supervisor**, 11-24 사용자 교체), 11-30부터 `CURR` 링크로 서비스 실행·`261124-pin_win/`·`home-update/261124-pin/`(집 서버 묶음, 키 파일 없음) · `261124-dropped/`(옛 test3 supervisor)·`261124-dropped_win/`·`home-update/261124-dropped/`. **test3 worker(pid 1550330)는 11-24 저녁 확인 때 `261124-dropped/worker`**(앞 기록 `261123-email`에서 바뀜), 보관 프로세스는 `261123-email`·`261124-dropped` 둘 다에서 돎 → **두 폴더 모두 지우지 말 것**(INDEX-deploy "옛 빌드 폴더 정리"). 8012는 11-24 현재 community 프로젝트 node가 씀(끄지 말 것)
- **`build/`(11-23 추가)**: `261123-email/`(옛 test3)·`261123-email_win/`·`home-update/261123-email/`(집 서버 묶음, 배포 끝, **`nexus-steps/mail.env`에 API 키** — 남에게 넘기지 말 것)·`supervisor.env.bak-261123`(메일 3줄 넣기 전, chmod 600). test3 worker를 `261123-email/worker`로 바꿈(11-23, 11-24 `261124-dropped/worker`로 또 바뀜; 11-23 18:50 Claude가 `CLAUDE*` 빼고 setsid로 재시작, 로그 `build/worker-261123.log`(API 키 평문 줄 있음) → `history/build.md` "11-23". 보관 프로세스 38265는 옛 파일로 계속 돎)
- **git**: master = (11-24) 인증번호 파트·배포 기록까지, origin과 같음(11-24 저녁 사용자 push). **파트 브랜치 `feat/react-desk`(12-01 사용자 요청으로 땀)**: 11-27~30 집 서버·test3 기록 커밋 + React 탁자 프론트 vault 커밋. **12-03 저녁 F5 마감 = 브랜치에 커밋 한 번(S1~S5·F0~F5 전부, 사용자 "브랜치에 커밋만")**. push·master 머지 안 함(머지 = 파트(React 탁자 프론트) 마감 때 `--no-ff`). 머지 = `--no-ff`. 커밋 제외 = `apps/core/cmd/irony/`(사용자 스크래치)·`cmd/worker/test.env`·user vault 전체. 커밋은 파트 단위. 옛 머지 목록·남은 로컬 브랜치 줄 → `history/current-archive-8.md`(11-24 내려보냄)
- 남은 판단: 임시 DB `nexus_fv_tmp`·`nexus_member_tmp`·`nexus_api_tmp`도 있음(11-02 목록에서 봄, 안 건드림)
- 빌드 = 태그(`apps/core/cmd/*/env` 첫 줄) 바꾸고 `scripts/build.sh <폴더명> [대상...] [--os] [--arch]`(11-04 대상별로 나눔, 태그 출력·같은 태그 경고) → `REF-build-scripts.md`
- 남은 흔적(정리 여부 사용자 미정): test1용 DB `nexus_keep` · `build/keep`의 env·sqlite · `nexus_build`의 `smoke…` 계정 2개(폴더 233·스크립트 234) · DB `nexus_td_tmp`·`nexus_vv_tmp`. 보관 프로세스 일괄 종료 `pkill -f 'worker -hold'`는 **이 Claude 세션도 죽으니 금지**
- 두 빌드를 나란히 띄우는 법(env 분리·DB 복사) → `REF-build.md` "두 빌드 나란히" / 테스트·확인 준비(헤드리스, 격리 = 임시 DB + 5051, 함정) → `REF-test-env.md`
- **최근 마감 파트**(전체 목록·순서 = `HISTORY.md` "마감 파트"): 젤리·관리 기록 `INDEX-jelly`(10-27) · 회원 관리 `INDEX-member`(10-26) · supervisor 주소 실시간 변경 `INDEX-supervisor-move`(10-26) · 빈 곳 길게 누르기 `INDEX-press-pager`(10-25) · 목록 아이콘 보기 `INDEX-dir-grid`(10-24) · 타일 머리 줄 버튼 `INDEX-tile-head`(10-24)
  - 남겨 둔 것: 확인용 노드 irony `test`/`ctrl-alt-test`(225)·`scroll-test`(215)·`scroll-test.ps1`(216) / VM `nexus-win`(`docker start/stop nexus-win`, 화면 `127.0.0.1:8006`) + VM worker `win-dev` → `REF-windows-vm.md` "VM 실행"
- **시연 데이터(2026-10-16) → `REF-demo.md`**: irony 계정 폴더 `시연-생산지그`(id 200) + test1 편집·test2 조작·test3 보기 공유. 코드 변경 없음
- **외부 접속 설정 사용 중**: 프론트 https://test1.falinux.com(8011) · supervisor https://test2.falinux.com(8012) · worker -> localhost:8012 → `REF-external-access.md`(로컬 전용으로 되돌리는 법도 거기)
- 남은 주의: 개발 DB에 테스트 계정 `active-<시각>` 3개(폴더 11개씩) / 개발용 로그인 기본값 = `apps/frontend/.env.development.local`(git 제외) / worker는 종료 정책 이후 빌드여야 force를 앎
- 역할 분담(2026-09-29 개정): node 타일 UI·process 작업은 코드 대부분을 Claude가 작성하고, 로직 구조는 사용자와 먼저 맞춘 뒤 쓴다

---

## 유지 사항 (항상)
- 색 규칙: Vuetify 테마 색 이름 의존, hex 금지 → `REF-frontend.md` "색 규칙" / `position_x/y` 사용 중단(DB 컬럼 유지) / 외부 레이아웃 라이브러리 안 씀 / 트리 드래그 device_key 재상속 이슈 → `REF-node-label.md`
- EXEC 실행 방식 = A(직접 실행, shebang 필수) 현상 유지 확정(2026-10-12) / kill 정책 → `REF-process-kill.md` "확정"
- 마이그레이션 번호는 착수 때 실제 다음 번호로(`00005`는 `process_subscribers` 제거에 씀)
- 모바일 키보드 주의: `appWindown.store.ts`의 `size.inner`(visualViewport)에 판정을 연결하면 안 됨 → `REF-node-ui-overview.md`

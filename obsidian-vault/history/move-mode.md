# history — 이동 모드(카메라 모드 + 위치 판 합치기)

> 설계·결정 → `REF-move-mode.md` / 현재 진행 → `CURRENT.md`

## 2026-12-09
- 사용자 "카메라 모드와 이동(위치) 모드를 하나로 합쳐도 되지 않을까" -> 조율 5번: 해석 ①(켜면 판도) · Alt로 통일 · 판 밖 탭 안 닫힘 · 간이 이동 모드(Alt 누른 채) = 판 없음 · 사용자가 "리눅스라 Ctrl+Alt+화살표가 데스크톱 전환"임을 알아 카드 고르기 키를 Alt로 옮김(간이 = Alt+화살표만, 이동 모드 = 화살표·숫자·글자) · [위치]·[전체 보기] 알약 단추 없앰
- 계획 표 + 빠른 진행안 보여 줌 -> 사용자 "빠른 진행안, Fable이 필요할 때 말해줘". 브랜치 `feat/move-mode`(dev `7c485c8`에서)
- ②(상태 합치기 + 알약, Opus 직접) 끝: 판이 `camModeStore`를 따라 열리고 닫힘, 알약 [위치]·[전체] 지움, 글자 "이동 모드". vitest 349
- 사용자 "선택 모드를 Ctrl로 바꾸면?" -> CM8(선택 모드 키): Shift 길게 없앰, Ctrl 길게(뗄 때)·두 번. 모델 Fable로 전환
- ③(키 처리, Fable 직접) 끝: `keyHold.ts` 다시 씀(탭·chord), Ctrl+Alt 키 전부 없앰, 관리 탁자도 Alt+화살표(CM9), `passDeskKey` 지움. vitest 358. 시험 칸 `w7:pB`에 추가 지시문 보냄
- 사용자 test1에서 확인 "괜찮은 것 같아"(12-09). test1 vite 8011·개발 supervisor 8022 꺼져 있어 다시 띄움(로그 scratchpad `vite8011.log` · `cmd/supervisor/log/desk.log`)
- ⑤ 시험 스크립트 고치기 끝(10개, 보고 = 칸 scratchpad `/tmp/claude-1000/s/103825416661/scratchpad/move-mode-tests-report.md`). 칸이 코드를 읽고 찾은 앱 의심 2개: 끄는 도중 Ctrl(복사 키)이 선택 모드를 켬 · 카드 이름 입력칸에서 Alt(0.2초)+화살표가 카드를 고름 -> ⑥ 시험 결과와 같이 보고
- ⑥ 시험 실행 = 칸 `w7:pB` Sonnet high(지시문 scratchpad `move-mode-run.md`)
- ⑥ 시험(칸 Sonnet high) 끝: tsc · vitest 358 · headless 1468/1480(실패 11·건너뜀 1). f11 402/402 · f10 162/162 · f2 108/108 · f3 19/19 · f12 113/113 · f6-keyboard cam 114/115(원래 건너뜀) · f6-gesture 304/308(G6 = 낡은 기대(35° 경계 34.99°), I-map 2·I-wall = 타이밍, 다시 통과) · f7-admin 246/253(frame 새 카드 자리 5·[축소] 단추 = BACKLOG 낡은 시험, updater 장비 카드 자리 (448,0)->(448,193) = 12-06 배치 변경 추정, BACKLOG에 없음). 스크린샷 칸 scratchpad `/tmp/claude-1000/s/867648468634/scratchpad/`
- 앱 문제 확인 2개(칸이 코드에서 찾은 의심을 시험으로 확인): K10(끄는 도중 Ctrl 1초·두 번 = 선택 모드 켜짐) · 이름 입력칸 Alt(0.25초)+→ = 고른 카드가 바뀜 -> 사용자에게 보고, 고칠 모델 물음
- 사용자 "진행"(Opus 직접 + 시험 칸 Sonnet xhigh). 앱 문제 2개 고침 · CM10·HD1·HD2·ZL1 구현(vitest 366). 시험 칸 `w7:pB` = 지시문 scratchpad `fit-tests.md`(G6·f7 updater 낡은 기대 포함)
- 시험 스크립트 11개 고침(칸 보고 `/tmp/claude-1000/s/263969248242/scratchpad/fit-tests-report.md`): 네 변 두 번으로 화면을 채운 구역의 이름표 = `in`(구역이 다 보임)으로 기대 · f5-layer 변 두 번 여백 낡은 기대 같이 고침. 시험 실행 = 칸 Sonnet high(지시문 scratchpad `fit-run.md`)
- 시험(칸 Sonnet high) 끝: tsc · vitest 366 · f2 87/87 · f5-zones(layer,overlap) 163/164(BACKLOG 두 손가락) · f6-gesture(G,J) 149/149 · f6-keyboard(J5b,J5c) 25/26(건너뜀) · f10(K) 74/74 · f7-admin 290/297(BACKLOG frame 6 + **새 실패 1**: updater 편집 칸 Alt(0.2초)+← 를 탁자가 안 받음 = `chordAt`(입력칸 안 안 받음)이 updater 카드의 `isDeskKey` 넘김 약속과 어긋남, `f7-updater.mjs:566`). 안 돌린 회귀: f5-zones 나머지·f6-keyboard 전체·f3-term 전체·f6-gesture I-wall. 로그 칸 scratchpad `/tmp/claude-1000/s/489431454918/scratchpad/logs/`

## 12-09 /vault 때 CURRENT에서 내린 옛 위 블록(12-08 밤 원문)

### 세션 시작 시 먼저 할 것 (12-08 밤 — MF2(위치 판 포커스)·각도 35° 커밋·배포 끝)
1. U1(실사용 확인) 12-08 밤 답: **정지 깜빡임은 사라짐, 배율을 조절할 때 가끔 깜빡이는 정도** · 발열은 "더 써 보며 알아봐야 함(사용량이 적었음)". 사용자가 발열·조절 중 깜빡임을 다시 꺼내면 → 발열 = H1(터미널 갱신 묶기) 조율, 조절 중 깜빡임 = 어느 배율대인지(75% 경계를 넘을 때인지) 먼저 물음 → `REF-rest-flicker.md`. 먼저 묻지는 않음
2. 그 뒤 보류 중인 **웹 푸시 알림 조율**(N2·N1·N4부터, Fable 전환 요청 먼저) 또는 `BACKLOG.md`에서 다음 파트 고르기 — 사용자에게 물음

### 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| N1(명령 끝 판정) | "명령이 끝난 것을 무엇으로 알까요? ① AI(Claude Code Stop 훅 등)가 API를 불러 알림 ② shell 프로세스 종료를 worker가 감지" | 웹 푸시(보류 중). ①이면 API + 토큰 + 훅 예시만, ②면 worker·프로토콜까지 손댐 | ① 추천(AI가 언제 끝났는지 제일 잘 앎), ②는 나중 | `REF-user-env.md` "배경"·"웹 푸시 메모" |
| N2(받는 사람 범위) | "R1(본인만)·R2(본인 + 기기 고르기)·R3(공유 관계)·R4(아무 회원) 중 어디까지?" | 넓을수록 권한 판정·스팸 막기가 필요해 범위가 커짐 | R1 + API 본문에 받는 사람 칸은 미리 추천 | 같은 곳 |
| N4(눌렀을 때) | "알림을 누르면 어디로 갈까요?" | 서비스 워커 notificationclick 동작·API 본문에 링크 칸이 필요한지가 정해짐 | 보낼 때 링크를 같이 받음, shell에서 보낸 것은 그 터미널 카드로 추천 | 같은 곳 |
| HD1(머리 띠 두 번 = 100% 가운데) + ZL1(이름표 따라오기) | 12-09 정함: 카드 = 100%로 다 들어가면 100% + 가운데(작은 카드도), 안 들어가면 줄여서 전체 · 여백 = 아래 알약 띠 32px만 · 관리 탁자 같게 · 이름 고치기·작업J 그대로 · 구역 = 🎯 단추 없애고 이름표 두 번 = 맞춤(이름표까지 화면 안) · ZL1 = 이름표가 화면 밖이면 구역의 보이는 부분 안에서 화면 가운데에 가장 가까운 모서리(가운데 쪽으로 내려오는 게 맞음), 구역이 화면을 다 덮으면 화면 왼쪽 위, 끌기 = 구역 옮기기 그대로. 맞춤 뒤 이름표 = 평소 자리(사용자 확인) · **빠른 진행안**(사용자), ⑥ 끝난 뒤 진행 | 조율 마무리 | — | `Table.tsx` `onDoubleTap` · `fitWidthOn` · `zone/zoneCam.ts` `focusCam` · `zone/ZoneLayer.tsx` 이름표 |
| UP1(updater 편집 칸 Alt+화살표) | "updater 편집 칸에 포커스가 있을 때 Alt+화살표로 카드 이동이 안 되는 것 = B(입력칸 전부 안 받음, updater 넘김 코드 지우고 시험 기대 바꿈) 맞나요?" | 12-09 사용자 답 "(a) 입력칸에 포커스가 가있을 때 이야기하는 거지? 그러면 그땐 이동이 안 돼야지" — 고른 글자는 A인데 내용은 B라 다시 확인 | B로 읽힘 | `REF-move-mode.md` CM4a · `f7-updater.mjs:566` |
| Q9(경계 넘으면 켤지) | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요?" | 취향 문제, 지금(안 켬)으로 사용자 폰 확인 끝 | 지금대로 두기 추천 — 사용자가 꺼낼 때만 다시 | `REF-pinch-flicker.md` |

### 하던 일 / 다음 한 걸음 (12-08 밤)
탁자 손질 12-08(위치 판·탁자 이름·지우기·휠 가속·DECIDE_PX 16)은 마감 → `INDEX-desk-1208.md`. 그 뒤 사용자 신고로 고침 진행:
| 번호(이름) | 내용 | 상태 | 문서 |
|---|---|---|---|
| **이동 모드(12-09 진행 중)** | 카메라 모드 + 위치 판 합치기, 결정 CM1~CM7 | 브랜치 `feat/move-mode`(커밋 전) · ②·③ 구현 끝(tsc·vitest 358) · ⑤ 시험 스크립트 = herdr 칸 `w7:pB`(Sonnet xhigh, 지시문 scratchpad `move-mode-tests.md`·`-2.md`) 진행 중 → 끝나면 ⑥ 시험 실행(Sonnet high) → 문제 모아 보고. **Fable 일 끝 = Opus로 돌아가자고 말함** | `REF-move-mode.md` |
| MF1(모드 포커스) | 카메라·선택 모드에 들어가면 고른 카드도 해제, PC는 나올 때 포커스 안 되돌림 | 커밋 `3c3116a`·시험 통과·`261208-layer`에 들어감. **사용자가 신고한 증상은 이게 아니었음**(카메라 모드로 잘못 짚음) — 같은 규칙이라 그대로 둠, MF2 리팩토링 때 `deskFocus.ts`로 합침 | `REF-desk-1208.md` "MF1" |
| MF2(위치 판 포커스) + 포커스 리팩토링 | **사용자의 진짜 신고**: Ctrl+Alt 위치 판으로 이동한 뒤 닫으면 포커스가 터미널로 돌아가 카메라가 따라감, 열 때 푸른 테두리도 남음. 사용자 "고치는데 리팩토링 — 별도 파일로 캡슐화" | **끝(12-08 밤)**: RF1 = ① 모두 없앰, `deskFocus.ts` · 시험 전부 통과 · 각도 35°도 같이 · 커밋 `fix/desk-focus` -> dev -> master + 태그 `supervisor-261208-focus` · 집 서버·test3 `261208-focus` 배포 끝 | `REF-desk-1208.md` "MF2 + 포커스 리팩토링 안" |
| 정지 깜빡임(레이어 배율 기준) | 터치 기기 75% 미만에서 보드 세 층을 레이어로 안 올림(`Board.tsx` `LAYER_MIN_S`) | 커밋 `278a36a`·회귀 전부 통과·집 서버·test3 배포 끝. 실사용 확인(U1) 대기 | `REF-rest-flicker.md` |
| 발열 | 화면을 계속 고치는 터미널을 다시 그리는 비용(headless 메인 스레드 약 0.7초/초) | 조사만. U1 답을 보고 H1 여부 결정 | `REF-rest-flicker.md` "발열 조사" |
- **어기면 안 되는 것(이번 대화에서 정함)**:
  - 사용자 용어: **"이동 모드" = Ctrl+Alt 위치 판**(카메라 모드 아님) · **"포커스" = 고른 카드의 푸른 테두리**(`Table` `sel`). 내 해석을 확인하는 질문에 답을 못 받았으면 진행하지 않고 다시 묻는다(메모리 `feedback_confirm_before_proceed`)
  - 코드 수정은 사용자의 명시 승인("고쳐줘"·"추가해보자" 등) 뒤에만 — "모델바꿨어"처럼 간접 신호로 고치려다 자동 모드 검사에 막혔음
  - 보드 세 층 will-change = 움직임이 아니라 **배율로만** 정함, 터치 기기 0.75 미만에선 안 올림(`REF-rest-flicker.md` "규칙")
  - 폰 확인을 부탁하기 전 test1(8011)이 **고친 파일을 새 코드로 내주는지** curl로 확인(메모리 `test1_dev_server`)
  - 시험 칸 대기 = 화면 글자가 아니라 `herdr agent list` 상태 값 + "shell" 없음으로 판정(칸이 백그라운드 실행을 남기거나 폭이 좁아지면 잘못 끝남)
- git: 메인 작업 트리 = `dev` · 12-08 밤 브랜치 `fix/desk-focus`(MF2·각도 35°·시험 스크립트 8개·vault) -> dev `--no-ff` -> master 머지 + 태그 `supervisor-261208-focus` · **12-08 밤 push 끝**(GitHub master `ad8f046`·dev `7c485c8`·태그 panel·layer·focus). 그 뒤 vault 한 번 고침(커밋 전). `apps/core/cmd/worker/log/`는 커밋하지 않음
- 빌드: `build/261208-focus`(test3)·`261208-focus-win`·집 서버 묶음 `home-update/261208-focus`(web `index-B_YxQ6VV.js`), 둘 다 배포 끝·확인(12-08 밤) → `REF-home-deploy-updater.md`. 직전 `261208-layer`는 되돌리기용으로 남김
- 감각 숫자(사용자가 바꾸자고 하면): 휠 `gesture.ts` `SLOW_LOG`·`FAST_LOG`·`V_SLOW`·`V_FAST`(한 칸이 deltaY 120인 기기는 한 번만 굴려도 약 11% — 거슬리면 `V_SLOW` 0.6) · 판정 `DECIDE_PX`(16) · **두 번 탭 끌기 확대/사각형 각도 `AREA_AXIS` 20° -> 35°(12-08 밤 사용자 "비스듬히 끌면 사각형으로 감", 커밋 전, 단위 시험 경계 30°/40° 추가)** · 두 번 탭 거리 `DBL_TOL` 40px·`DBL_MS` 300(화면 px, 탁자 배율 무관)
- 개발 worker = 12-08 14:33 `cmd/worker`에서 띄워 둠(`go run . -env desk.env`, 로그 `cmd/worker/log/dev-worker.log`), 8022에 붙음. 필요 없으면 PID로 끔
- **웹 푸시 알림(보류, 12-08)**: 결정·질문 = `REF-user-env.md` "배경"·"웹 푸시 메모". N5(구독 주인) = 로그인 세션에 묶음 정함. N2·N1·N4 답 대기
- 공유 구역 크기 조절 뒤 칸 수 안 바뀜(12-08 신고) = 다른 기기가 크기 주인이었던 것, 덮어둠 → `BACKLOG.md` ZQ1

### 12-09 오후
- 회귀 시험(f5-zones 나머지·f3-term·f6-keyboard·f6-gesture I) 실패 0
- UP1(updater 편집 칸 Alt+화살표) 답 B: `UpdTextCard`·`UpdStepsCard`·`useUpdLog`의 `isDeskKey` 넘김 지움, `f7-updater` 기대 = 편집 칸에서 Alt+화살표 = 고른 카드 그대로. `ONLY=updater f7-admin` 151/151
- 마감: 사용자 "커밋 머지(master까지, 태그)·집서버와 test3 build 준비" -> 빌드 중 `tsc -b` 오류 1건(`Table.tsx` 빈 선택 `''` 타입) 고쳐 같은 커밋에 넣음 · 커밋 `feat/move-mode` -> dev `--no-ff` -> master + 태그 `supervisor-261209-move` · 빌드 `261209-move`(+`-win`, web `index-BnOr5YEO.js`)·집 서버 묶음 `home-update/261209-move` → `REF-home-deploy-updater.md` · push 안 함
- 배포 뒤 신고(12-09): 이름표가 오른쪽에 붙을 때 화면을 움직이면 위아래로 빠르게 튐 = "가운데에 가장 가까운 모서리" 규칙이 가운데를 지날 때 뒤집힘 -> 사용자 A안(보이는 변 우선, ZL1a) -> `labelSpot` 두 줄 + 단위 시험 · vitest 23 · typecheck · f5-zones layer 123/123 · f6-gesture I 37/37 · **커밋·배포 전**
- ZL1b(이름표 모양, 12-09 사용자 "추천대로"): 붙는 변 쪽 평평·간격 0 · vitest 368 · typecheck · f5-zones layer 125/125(모양 확인 항목 추가, 스크린샷 확인) · f6-gesture I 37/37 · **커밋·배포 전**
- CM4b(입력도 옮김, 12-09 사용자 A안 + "모바일 가상 키보드는?" -> 터치 기기 제외): `Table.tsx` `moveInput`(Alt+화살표 경로만) · 시험 `f11-spots` Q20 새로 · f11 전체 406/406 · f2-desk 213/215(실패 2 = ERR_NETWORK_CHANGED, keys 다시 34/34) · f12 113/113 · vitest 368 · **커밋·배포 전**
- (CURRENT에서 내림 12-09 저녁) 시험 칸 기록(전부 scratchpad, 재부팅 때 사라짐): 지시문 `move-mode-tests.md`·`-2.md`·`move-mode-run.md`·`fit-tests.md`·`fit-run.md`·`regress-run.md` / 칸 보고 `/tmp/claude-1000/s/103825416661/scratchpad/move-mode-tests-report.md`·`/tmp/claude-1000/s/263969248242/scratchpad/fit-tests-report.md` / 시험 로그 `/tmp/claude-1000/s/489431454918/scratchpad/logs/`
- ZL2(이름표 바깥 우선, 12-09 저녁, Fable 직접): 사용자 "공유 라벨이 안쪽에 들어오니 카드를 가림, 바깥에 있어야" + "바깥 자리가 없을 땐 안쪽에 표현하지 말자" -> 위 바깥 · 아래 바깥(매달림) · 없으면 숨김. `labelSpot` 다시 씀 · `zoneCam.test.ts` 9개로 · `f5-layer` ZL1 단계 기대 바꿈(under·top·none) · 결정 = `REF-move-mode.md` ZL2
- 12-09 저녁: ZL2 시험(f5-zones 전체 607/608 · f6-gesture F·P 36/36 · tagfix C5) -> 사용자 test1·폰 확인 -> `fix/move-mode-after`(`c29c229`) -> dev -> master 태그 `supervisor-261209-label` -> 빌드·집 서버 배포(16:57)·test3 교체(17:01)·push. 이동 모드 파트 + 뒤 고침 마감(사용자 마감 확인은 따로 안 받음)

- (12-09 밤 CURRENT에서 내림) 12-09 저녁 시험(Fable 직접, 전부 통과): typecheck · vitest 369 · `f3-tagfix` C1~C5·L1~L4 73/73 · `f3-layers SETTLE=1` 6/6 · `f5-zones` 전체 607/608(실패 1 = 낡은 overlap 두 손가락 이동) · `f6-gesture OWN=1` F·P 36/36 · `f3-tagfix` C5 4/4(ZL2 뒤)
- (같이 내림) BACKLOG 낡은 시험(이번에도 실패, 손대지 않음): f7-frame 새 카드 자리 5·[축소] 단추 · f5-overlap 두 손가락 이동

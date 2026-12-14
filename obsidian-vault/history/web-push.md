# history — 웹 푸시 알림

> → `REF-web-push.md` · → `CURRENT.md` · 앞 이력 = `history/user-env.md`(12-06 조사·12-07 N5)

## 2026-12-09
- 사용자 "다시 웹 푸시 작업을 해보려 해" → 남은 질문 N1·N2·N4를 다시 물음, Fable 전환 요청
- 사용자 제안: 송신 키(비밀, 본인) + 수신 공개키(공유 구역으로 엮인 사람에게 보임) + 내용을 서버로 → 서버가 송신자·관계를 판정해 보냄. N2 = R3, N1 = ①로 정해짐
- 답: W1(허용 판정) = 관계 판정 + 수신 설정 · W2(대상 단위) = 사람 단위(사용자가 "VAPID가 기기마다 생긴다"고 생각해 물음 → VAPID는 서버에 한 쌍, 기기마다인 것은 구독이라고 바로잡음) · W3 = 송신 키 여러 개 · W4 = 허용된 사람만 + 거절 목록
- P1·P2·P3·N4 = 추천대로. 사용자 "알림 내역도 저장해야 할까?" → W5(알림 내역 저장)로 물음
- W5 = 받은 알림 목록, 7일 뒤 서버에서 삭제(사용자). 사람마다 관리 확인 → 받는 사람마다 1행(내용 복사) 추천. 조율 끝, 계획은 Fable 전환 요청
- "무료야?" → 무료(VAPID 표준, 가입 없음)·제한 2개(4KB·보내기 횟수) REF에 적음. 테이블 (가)/(나) 설명 뒤 **(가)로 정함**. Fable 전환(사용자 `/model`) → 계획 조사 시작
- 사용자 "추천대로 + 빠른 진행안" → 브랜치 `feat/web-push`. WP2(약속 확정) = `REF-web-push-api.md`. herdr 칸 2개: `push-front`(w7:pB, Opus, WP4) · `push-test`(w7:pC, Sonnet xhigh, WP6)
- WP3(서버, Fable 직접) 끝: 마이그레이션 00009·쿼리·API·VAPID env·`-vapid`·`PUSH:CHANGE`·구역 사람 응답 `pushKey`·`NEXUS_PUSH_URL` 주입(`userEnv`에 덧붙임 = worker 변경 없음, 옛 worker는 못 받음). 의존 추가 `webpush-go` v1.4.0(+ `golang-jwt/v5`)
- 메인 직접 확인(임시 DB + desk 5057 + 가짜 푸시 서버, scratchpad `push/smoke.py`): 47/48 통과(실패 1 = 확인 스크립트가 구역 만들기 201을 200으로 기대). 본인·관계 판정·수신 설정·구독 주인 바뀜·로그아웃 삭제·410 삭제·복호(제목·링크·줄인 본문)·429 확인
- 단위 시험 걸린 것: 본문 줄이기를 "넘친 바이트만큼 글자 자르기"로 했더니 이스케이프되는 글자(`<` = 6바이트)에서 본문이 통째로 사라짐 → 이분 탐색으로 바꿈
- WP4(프론트 뼈대, Opus 칸) 끝: typecheck·vitest 397 통과. 메인 검토 뒤 `sw.js`에 "누르면 서비스 워커가 직접 읽음 처리" 추가
- WP1(화면 시안, Opus 직접) 게시: https://claude.ai/artifact/4JkRs62SR6aCDE23f7X9SQ — 사용자 확인 대기. 시안에 필요한 API 보강 1건(config `zones`)
- WP6(API 시험, Sonnet 칸) `scripts/check/desk/push.py`(+ `push_fake.py`, 49초): 431 중 428 통과·실패 1·SKIP 2. 실패 = `to:[null]`이 400이 아니라 본인에게 보내짐(JSON null -> Go "" -> 빈 항목 버림 -> 비면 본인). SKIP = 시간당 600(분당 30이 먼저)·1분 뒤 풀림(`LIMIT_WAIT=1`). 못 본 것 = 7일 삭제 고루틴·기존 회원 push_key 채움·VAPID_SUBJECT 없을 때 시작 거부 → 사용자에게 보고, 고칠지·모델 물음
- 사용자 (가) → 서버: `to` 빈 항목(null 포함) 400 · config에 `zones`(내가 닿는 구역, 시안 설정 탭용) 추가, 프론트 타입 `PushZone`. 다시 시험: `push.py` 429/431(실패 0, SKIP 2 그대로) · 메인 smoke 52/52(zones 3·null 1 추가). 시험 칸은 남은 컨텍스트 67%라 메인이 직접 돌림
- 사용자 "시안도 맘에 들어" → WP5를 Sonnet xhigh 칸(w7:pC `push-ui`, 앞 시험 칸은 /exit)에 맡김
- WP5(프론트 화면) 끝 · 메인 검토 문제 V1(팝업 위치 = PC 패널 높이 고정 `min(560px, 70vh)`)·V2(줄 끝 묶음 높이 26)·V3(속성 겹침 = `data-push-text`)·V4(설정 못 읽음 = `configFailed`+`reloadPushConfig`, `다시 시도`) Opus 직접 고침
- WP6(headless 화면 시험) `scripts/check/f13-push.mjs`+`f13-lib.mjs` 224항목. V5(패널 안 Alt 길게 → 이동 모드) = Popover·Drawer 종이에 `role="dialog"`(`CameraTools` `skipKey`) → 224/224. 한 번 `send` 묶음 종 클릭 8초 시간 초과(가끔 실패, 원인 못 봄)
- WP7(실기기, test1): 개발 VAPID 키 `~/.config/nexus/vapid-dev.env`(git 밖, `dev.env`엔 안 넣음) · 8022 다시 띄움(00009, push_key 채움) · 8021 vite(`NEXUS_PUSH_URL` = dev.env `PUBLIC_URL`). PC Edge·모바일 Edge(사용자는 Chrome 안 씀): 받기·curl 보내기·PC+폰 둘 다·종 숫자·알림 누름 → 읽음·화면 꺼진 폰·끄기 전부 통과. 아이폰 = BACKLOG
- W1(차단 안내): PC Edge는 사이트 알림 "차단", 폰은 **휴대폰 설정의 Edge 앱 알림 꺼짐**이 원인 → `push.util` `deniedHint`(아이폰·안드로이드·PC) + `PushSettings` 차단 줄 hint, vitest 54·f13 settings 41/41
- 코드 커밋 `ecff556`(feat/web-push) → 간이 이동 단추(`feat/quick-move`)와 같이 dev 머지·빌드(12-09 밤)
- 12-14 밤(브랜치 `feat/push-key-name`): 송신 키 변수 이름 `PUSH_KEY` -> `NEXUS_PUSH_KEY`(화면 기본 이름·보내기 예·Stop 훅 예에 `NEXUS_PUSH_LINK` 추가) · PK-B1 = 키 상자 "닫기" 뒤 포커스가 body로 빠져 Esc가 패널을 못 닫음(12-10부터 `f13-push` send 흔들림의 원인) -> 닫기 전에 "+ 송신 키"로 포커스. f13-push 224/224

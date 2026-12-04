# history — React 탁자 프론트: 카드 구현 이력 (12-02 ~, F2(탁자·카드 틀) 끝 · F3(터미널 카드) · 카드 이름 · F4(폴더·장비·이미지·영상 카드))
> F7(관리 탁자)부터는 → `history/react-rework-admin.md`

> → `REF-react-rework-f3.md`·`-f3-build`(F3) · `REF-react-rework-f4.md`·`-f4-build`(F4) · `REF-react-rework-f5.md`(F5, 12-03~) · `REF-react-rework-s1.md`(카드 이름 시험) / 앞 이력(S0 ~ S3, F0·F1) → `history/react-rework-build.md` · `CURRENT.md`

## 2026-12-02 (CURRENT 줄 원문, 12-02 `react-rework-build`에서 나눔)
- **12-02 아침** F2(탁자·카드 틀) 시험 157/157 통과(08:02 기록) -> 09:57 PC 재부팅(desk 8022·desk worker·vite 8021·herdr 칸 꺼짐, test3 8013은 systemd로 다시 뜸 = 재부팅 자동 시작 확인 → `REF-test3-service.md`). 사용자 답: 시험-5(보기 단계의 복사) = 그대로 둠. `REF-react-rework-s3.md` 10k자 -> "구현"·"시험"·"구현 순서" 절을 `REF-react-rework-s3-build.md`로 뗌. 대화 모델 = Fable(F3(터미널 카드) 조율 전)
- **12-02** 사용자 신고 복사-1(Claude Code 화면에서 복사 안 됨) -> F3에 넣기로. F3(터미널 카드) 약속 초안 → `REF-react-rework-f3.md`(지킴-1 ~ 지킴-10 · 새-1 ~ 새-8 · 복사-가 ~ 복사-라 · F3-1 ~ F3-7), 사용자 확인 전
- **12-02 F3(터미널 카드)**: 사용자 답(휠-1(카드 위 휠) = 카드 위는 카드 기능·Ctrl+휠은 탁자·바탕은 그냥 휠 / 단축키-1(카드별 단축키 끄기) = F3에, 이 브라우저에만 저장 / 나머지 추천대로) -> F3-1(조사): 복사-1 원인 확정(Claude Code는 OSC 52로 복사 요청, xterm이 버림 + 모드 1003의 움직임 보고가 Shift 선택을 지움) -> F3-2(API·스토어) ~ F3-5(복사) 구현 → `REF-react-rework-f3-build.md`. 개발용 명령 `scripts/check/desk/open-term.py`. F3-6(시험 스크립트)은 herdr 칸 `f3-term`
- **12-02 낮** 사용자 손 확인: 셸·Claude Code 복사 됨. 찾은 것 = 시험-F3-1(쉬었다가 끌면 드래그가 안 됨, 원인 확정·고치기 전) · F3 새 요소 찰떡 미적용. 사용자 답 = 시험 결과와 모아서 Fable로 한 번에, 찰떡은 Claude가 적절한 때. compact 전 vault 정리(CURRENT 블록 다시 씀, 옛 줄 → `history/current-archive-9.md`, `-wants` 약속-6(카드 위 휠)·약속-7(터미널 카드 단축키 끄기))

- **12-02 낮(compact 뒤)** F3-6(시험 스크립트) 끝: `f3-term.mjs` 176 · 173 · 실패 2 · 건너뜀 1(Claude 재실행도 같음). 실패 = 시험-F3-2(방문자 화면의 스크립트 카드 제목, `GET /nodes/:id` 404). 관찰-F3-3(주인 아닌 탭의 빈 자리). `f2-env.mjs`에 `--bypass-lock`(개발 vite가 떠 있으면 두 번째 vite가 막힘) -> `f2-desk.mjs` 157/157. 사용자에게 문제 넷 보고, 고치기 전 → `REF-react-rework-f3-build.md` "시험"·"찾은 문제"
- **12-02 낮** 사용자 답 "F3-2 (가) 방식" -> 넷 고침: 시험-F3-1(`mouseKeep.ts`, 누른 동안 낮은 마우스 방식 켜기를 안 넘김) · 시험-F3-2(서버 `nodeName`) · 관찰-F3-3(몸통 빈 자리 누름 = 포커스) · 찰떡 정리(`components/Chaltteok.tsx`). 시험 = `f3-term.mjs` 185 · 184 · 건너뜀 1 / `f2-desk.mjs` 157/157 / `procs.py` 182 · 178 / 실제 Claude Code 확인. 사용자 물음 "카드 이름을 카드 주인이 바꿀 수 있을까" -> 이름-Q1 ~ Q5로 해석을 보여 주고 답 대기 → `REF-react-rework-f3-build.md` "고친 것"
- **12-02 낮(Opus)** 카드 이름 바꾸기: 이름-Q1(누가) ~ Q5(어떻게) Claude 추천 -> 사용자 "추천대로 진행". 서버 `cards.name` + `PUT /cards/:id/name`, 화면 = 주인이 제목 글자 두 번 누름(보드 `onDoubleTap`이 가져가므로 `startNaming`). 처음엔 제목이 머리 띠 빈 자리를 다 차지해 "빈 자리 두 번 누름 = 카드 가운데"가 막힘 -> 제목을 글자 폭만으로. 시험 = herdr 칸(Sonnet xhigh)이 `cards.py`·`zones.py`·`f2-desk.mjs`에 묶음 `name`을 더함 -> 543 · 1422 · 217항목, 실패 0(에이전트가 스크립트 쪽 실수 둘을 고침, 제품 문제 없음) → `REF-react-rework-s1.md` "카드 이름"
- **12-02 오후(Opus)** F4(폴더·장비·이미지·영상 카드): F4-0(약속) Vue를 읽고 `REF-react-rework-f4.md` -> 물음 F4-Q1(폴더 두 번 누름) ~ Q6(장비 카드 메뉴) 사용자 "추천대로", 진행 = 빠른 진행안. F4-1(공용 바탕) 직접: 서버 영상 위치 API 되살림, 공용 창·노드·장비·전송 스토어·카드 동작·목록 부품·자동 제목·Table BODY 표. 이어서 herdr 칸 셋(`f4-folder`·`f4-device`·`f4-viewer`) 동시 → `REF-react-rework-f4.md` "F4-1(공용 바탕) 구현"
- **12-02 15시(Opus)** F4 칸 셋 끝(폴더 78/78·장비 90/90·영상 50/50 등 칸 자체 시험) -> Claude 다시 확인(typecheck·vitest 183·headless 다섯 카드 오류 0·시험 데이터 남지 않음) -> 문제 모아 보고(공용 요청 1~8·편집 창 9·겹침 10) -> 사용자 "장비 `새 파일`이 새 스크립트냐" 물음(아님 = 장비 디스크 파일) -> "20으로 확정하고 추천대로" -> 공용 고침 1~8 직접(터치 스크롤·내 루트 탭·메뉴 이벤트·isolation·찰떡 흐림·HScroll·전송 진행 줄 공용·끌기 사본 `copy`), 9 = F4-5 뒤로, 10 = 버그 아님. 칸 시험 다시 = 폴더·영상 전부 통과, 장비 89/90(시간 문제). 함정 = vite 빈 파일(`touch`) → `REF-react-rework-f4-build.md`
- **12-02 저녁(Opus)** F4-5(끌기) 계획 -> 사용자 "q1 터치도 반드시 지원, q2~4 추천대로" -> F4-5a(공용 `useCellDrag`·`DragSession`·칩·FLIP·`BoardHandle.nudge`)·5b(폴더: 순서·머물러 넣기·다른 카드·애니메이션)·5c(장비 사이 보내기)·5d(빈 곳 = 새 카드) + 미룬 9(편집 창 = RootLayout 한 벌) 직접. headless로 폴더 넷·장비 다섯(터치 포함)·편집 창 확인. 잡은 것 = 옵셔널 호출 인자 안 run · TDZ · vite 빈 파일 → `REF-react-rework-f4-build.md`
- **12-02 저녁(Opus)** compact 뒤 사용자 "기본안으로 진행" -> F4-6(시험): 지시문 `f4/brief-f4-6.md` -> herdr 칸 `f4-test`(Sonnet xhigh, 49분)가 저장소 `scripts/check/f4-cards.mjs` + 묶음 여섯(격리 환경 `f4-env`, 장비 `f4-chk`) 작성, 두 번 돌려 420 · 419 · 건너뜀 1 · 실패 0. 제품 쪽 찾은 것 넷(시험-F4-1(끄는 동안 느림) ~ 4(취소된 요청 패닉)) 고치지 않고 보고. 이어서 칸 `f4-rerun`(Sonnet high)이 `f2-desk`·`f3-term`·`*.py` 다시 → `REF-react-rework-f4-test.md`
- **12-02 밤(Opus)** F4-6 찾은 것 넷 + `f2-desk` 19건(시험-F4-5) 보고 -> 사용자 "1,2 추천대로" + "e2e는 한 번만 돌리고 실패한 부분만 다시"(규칙 바꿈) -> 직접 고침: 끄는 동안 느림(`dragPos`·`useStoreSel`, 자동 스크롤 538~554px/s) · 스크립트 노드 장비 400 · 내 루트 스크립트 = 흐림 + 편집 창 · 취소된 요청 롤백 로그 · `f2-desk` 따라가기. 새로 나온 시험-F4-6(방문자 runs 404)은 처음 원인을 잘못 짚어 서버 고침 (가)를 받았으나 다시 보니 구역 밖으로 나간 순간의 경합 -> 시험 거름만, 7(`f2-desk` 멈춤) = BACKLOG. **F4 마감** → `REF-react-rework-f4-test.md` "고친 것"
- **12-02 밤~(Opus·Fable)** S4(구역·방문자): 구역-Q19·Q20 사용자 "추천대로"(손님 = 보기까지, 링크 = 구역마다·링크마다 단계, 회원은 남고 손님은 링크와 함께 끝남) -> 빠른 진행안. S4-1(링크 거절) 칸 `s4-links`(worker `Root`·`underRoot`, `card.go` 방문자 카드 열기 확인, 꺼진 장비 = 409) ∥ S4-2(초대·손님 약속, Fable: 손님 = users 행) -> S4-3(서버 구현, Opus 직접) ∥ S4-4(`invites.py`, 칸 `s4-test`) -> 찾은 것 시험-S4-2(누가 와 있나 자격)·3(같은 구역 둘째 링크) 고침 -> S4-5(다시 돌리기, 칸 `s4-rerun`) 10개 전부 실패 0. **S4 마감** → `REF-react-rework-s4.md`(약속) · `REF-react-rework-s4-build.md`(구현·시험)
- **12-03(Opus)** Q1(다음 단계) 답 = F5(구역·방문자 화면). 조율: "폰 화면"은 Claude가 1차 시안에서 미룬 말임을 밝힘 · 그리기-1(바탕 길게 누름 메뉴) = 누른 채 밀어 고름 · 분할-1(구역 가장자리 스냅)~3 확정 · 라벨-1(구역 머리 라벨, 잡으면 구역 이동) 요청 -> 시안 v1 게시(https://claude.ai/artifact/4sjQ1cuoKXTQeRL3cwK8Nr, headless로 13장 찍어 확인, 콘솔 오류 0) → `REF-react-rework-f5.md`
- **12-03(Opus)** 시안 v2: F5-Q1(라벨 방식) = 바깥 탭 · Q2(라벨 자리) = 왼쪽 · Q3(구역을 옮길 때 카드) = 같이 옮김(S3 약속 고칠 것) · 초점-1(머리 띠 두 번 누르기 = 가로 맞춤, F2 동작 바꿈) · 분할-4(맞춤 유지 48px). 시안 버그: 포인터 캡처 때문에 dblclick target = table(`elementFromPoint`로 찾음) — 구현 때도 같은 함정
- **12-03(Opus)** 시안 v3: F5-Q5(줄일 때 밖으로 나가는 카드) = 밀어 넣음 · Q6 = 경계선 끌기(이웃도 같이) · Q7 = 비율 유지 · 폰 화면 = F5에 넣음. 맞춤 = 카드 칸 + 구역 비율로 계산 → 서버 열 추가 필요(`REF-react-rework-f5.md`)
- **12-03(Fable)** `/vault`·`/compact` 뒤 사용자가 Fable로 바꿈 -> "빠른 진행". **S5(서버 보강)** 직접: migration `00007`·`board/snap.go`·맞춤(`PATCH /cards/:id {snap}`)·경계선(`PATCH /zones/:id/split`)·구역 옮기면 카드 같이·크기 = 맞춘 카드 다시 계산 + 밀어 넣기·라벨 띠 겹침, 단위 시험 + 실제 호출 29 통과 -> F5-1(준비, 개발 서버 셋 다시 띄움) -> 약속 파일(`zone.api.ts`)·틀·경로를 먼저 넣고 herdr 칸 둘(Sonnet xhigh): F5-4(구역 설정 창, 약 10분)·F5-6(초대 페이지, 약 20분) ∥ Claude F5-2(구역 층)·F5-3(맞춤) 직접(보드 유틸에 `grabSlop`·`onLift`·오른쪽 클릭 메뉴 보탬). 에이전트가 찾은 것: 타입 검사 명령 `-p .`이 아무것도 검사 안 함(`-p tsconfig.app.json`이 맞음). 찾은 문제 다섯 = `REF-react-rework-f5-build.md` "찾은 것". 서버 시험 보강 = 칸 `s5-test`(Sonnet xhigh)
- **12-03 오후(Opus)** 서버 시험 보강(`s5-test` 칸) 결과 -> Q3 "추천대로": 시험-S5-2·3·4 Opus 직접(자리만 주면 `pre` 크기 · 크기 바꾸면 `Clamp`로 비율 다시 저장 · `relevel`이 잠근 뒤 자격 다시 읽음) + F5-5(방문자 화면: 누가 와 있나 `zoneIds`·이름표 얼굴·구역 밖 끌기 막기·손님 403 요청·찾음-F5-1 손님 세션은 응답 직전) + F5-7(겹침 표시 `CardOverlaps`·두 손가락 = 어디서든 탁자·찾음-F5-3 터치 대상 되돌림·두 번 누르기 = 가로 맞춤). 칸 `s5-fix1` = 서버 시험 고침, 남은 셋 = 시험-F5-1~3(Q4) · 칸 `f5-zones` = 프론트 시험 작성 중 → `REF-react-rework-f5-build.md`

## 2026-12-03 저녁 — F5 시험 마무리·구역 카메라·F5 마감 (Opus 직접 + 칸 `s5-fix2`(Haiku)·`f5-zones`(Sonnet))
- Q4 = 시험-F5-1(장비 카드만 둔 구역의 장비 명부, `workers.sql` 두 쿼리에 구역 위 카드 범위)·F5-3(4000 넘는 카드에 같은 크기를 줌, `placeCard` Fit 조건) 서버 고침 + F5-2(zones.py 탁자 50개 한도) 칸 고침 -> `zones.py` 1743·`invites.py` 468 전부 통과
- 저장소 프론트 시험 `f5-zones.mjs` 생김(422항목) -> 시험-F5-4(확대 중 탭 멈춤)·5(이름표 버튼 가림)·6(위 변 손잡이 가림) 고침
- 사용자 요청 구역 카메라(카메라-1~4) 구현 -> 상세 `REF-react-rework-f5.md` "구역 카메라", 결과 `-f5-build` 마지막 절
- 실제 화면 모음 아티팩트 https://claude.ai/artifact/RAbiJfSEiGhJKW4hYp1UFL
- F5 마감 = `feat/react-desk` 브랜치에 커밋 한 번(S1~S5·F0~F5 전부, master 머지는 파트 마감 때)
- 실수: 칸에서 `/model haiku`를 쳐 전역 기본 모델이 haiku로 저장됨 -> opus로 되돌리고 칸은 `claude --model`로 띄움 · 대기 루프의 `pgrep -f`가 자기 자신에 걸려 안 끝남(메모리 `herdr_agent_usage`)

## 2026-12-03 밤 — 주소창 막대 실험 → 전체 화면 버튼 (F6 앞)
- 사용자 문제 제기: 탁자처럼 스크롤 없는 화면은 폰 브라우저(Edge)가 주소창 막대를 숨기지 않음. 아이디어 = 문서를 길게 + 어두운 막 -> 살짝 내리면 잠금
- test1(8011)에 따로 만든 실험 페이지(scratchpad `barlab/`, Python 서버 + 사진 올리기 `/up.html?k=`)로 사용자 Edge 실기기 측정. 숨으면 641 -> 751, 숨는 조건 = 사람이 올리기 -> 멈춤 -> 내리기(스크립트 스크롤·손짓 속도·문서 길이 무관), 키보드를 닫으면 다시 나옴 → `REF-mobile-viewport.md` 8절
- 사용자 결정: 막 방식 버림 -> "그냥 화면에 항상 전체화면 버튼". 카메라에 맞춰 스크롤 움직이기도 Claude가 안 된다고 설명(스크립트 스크롤은 안 쳐 줌, 진짜 스크롤로 돌리면 올릴 때마다 막대가 나와 높이가 오감)
- 구현(Opus 직접): `CameraTools.tsx` 배율 알약 띠 맨 오른쪽 `FullscreenSeg`(`data-fullscreen`, `fullscreenEnabled` 없으면 칸 없음) · 폰에선 "전체" 글자 숨김(띠가 두 줄로 꺾임) · `Table.tsx` 띠 감싸개 `width: max-content` · `f2-desk.mjs` "전체" 버튼 `exact: true`
- 확인: tsc · vitest 201 · scratchpad `fs/fs1.mjs` 14/14. 실기기 아직(Q8). 커밋 안 함(파트 마감 때)

## 2026-12-03 밤 — F6(모바일 키보드) 구현·시험·고침·실기기 (Fable 직접 + 칸 `f6-keyboard`(Sonnet xhigh)·`f6-rerun`(Sonnet high))
- 약속·구현 = `REF-react-rework-f6.md`, 시험·찾은 것·고침 = `REF-react-rework-f6-test.md`
- 사용자 결정: F6-Q1(터미널 맞춤 방식) = 카메라 이동 + 배율(가로 600 미만만, 최대 200%)과 띄우기 둘 다, 터미널 카드 머리 띠 버튼으로 고름(이 브라우저에 하나, 기본 카메라) · F6-Q2(키 목록) = PgUp·PgDn 추가 · F6-Q3(Edge 빈 띠 실험) = 안 함 · Q8(실기기 확인 방법) = F6-7에서 한꺼번에 · F6-Q4(고칠 모델) = 전부 Fable 직접 · F6-Q5(PC 창 높이 줄임) = PC는 늘 가운데 고정(시험 기대값을 고침)
- 구현: `kb.store.ts`·`keyMods.ts`·`kbFit.ts`·`TermKeyBar.tsx` 새로, `Board.tsx`(`keyboardFit` prop · 펼침 이음) · `Table.tsx` · `TermCard.tsx` · `term.store.ts`
- 시험: 새 `scripts/check/f6-keyboard.mjs`(묶음 bar·cam·float·input·pc·ios, 420항목). 첫 결과 실패 9(원인 다섯) -> 고침 -> 전체 다시 417·실패 2(시험-F6-6(PC에서 줄인 동안 카메라) = 고침이 PC 동작을 바꿈) -> 기대값 고침 -> pc 20/20. `f2-desk` 두 번 누르기 옛 기대값 4개도 가로 맞춤으로 고침(cam·name 77/77)
- 실기기: test1(8011)에 두 번째 vite를 env로 띄워 연결, 사용자 "모바일에서 1~6 잘돼"(Edge·크롬). 실제 iPhone은 확인 없음
- 그 밖: 칸 `f6-keyboard`가 git 금지를 어기고 `git diff` 두 번 실행(읽기), 그 칸이 써 둔 피드백 초안은 사용자 "버리고"


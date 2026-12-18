# history — 카메라 모드 · 배율 칸 · 푸터 양끝 알약

> REF → `REF-camera-mode.md` / 현재 진행 → `CURRENT.md`

## 2026-12-05
- 오전: 집 서버를 완전히 껐다 켠 뒤 PC에서 영어 404 화면(쿠키 지우고 다시 로그인하니 풀림, 재부팅 다시 해도 정상) -> 재현 안 됨, BACKLOG "집 서버 재부팅 뒤 404 화면"
- 새 기능 조율: 영역 맞춤 -> 단축키 안(Alt+Shift 끌기) -> 사용자 "카메라 모드"로 바꿈. Q1(두 번 탭 방향)~Q5(배치) 조율, 시안 Design 캔버스(PC 흐름 눌러 보기 + 폰 A·B·C + 푸터 지금·가·나) v1~v7: C안·푸터 나·알약 순서·이전/영역 카메라 쪽·배율 칸(단계 + 끌기)·폭 줄임
- 구현(브랜치 `feat/camera-mode`, Opus 직접): gesture `camDown`·`rect` 모드 / Board 영역 사각형·`jump` / CameraTools 배율 칸·파란 알약·테두리 / Table 메뉴·Esc / 푸터 알약. 단위 시험 10개 추가(vitest 263 통과), typecheck 통과
- 브라우저 시험: herdr w7:p4 Sonnet xhigh가 `f6-gesture.mjs`에 G·H 묶음 작성 중(지시문 scratchpad `f6-camera.md`)
- 사용자 "기능 매우 맘에 든다" -> Alt 누르는 동안 카메라 모드 제안 -> Q-A(터미널의 Alt)~Q-D(창 전환) 추천대로(REF), 구현은 시험 결과 뒤

## 12-05 오전 — 브라우저 시험 결과 (herdr w7:p4 `f6-camera`, Sonnet xhigh)
- G(카메라 모드)·H(배율 칸·푸터) 13항목 중 11 PASS, FAIL = G4(카드 클릭: 고른 카드·z가 바뀜) · G9(터치: 카드 위 끌기가 pointercancel로 끊김, 두 번 탭 영역 안 됨). 기존 A~F 38/0. 스크립트 = `scripts/check/f6-gesture.mjs`(`ONLY=G,H`)
- 앱 문제(고치기 전, 모델 묻는 중): ① 터치 탭의 click이 카드 단추에 감(새 카드·X 닫기) ② 카드 몸통 touch-action(`TermView` pan-x, 스크롤 칸 pan-x pan-y)이 터치를 가져감 ③ 터미널 세로 쓸기에 `bindTouchScroll`도 같이 돎 ④ 카드들의 `onPointerDownCapture={onPick}`이 보드보다 먼저 = 고르기·맨 앞(z 서버 저장) ⑤ 입력 중 모드 켜면 포커스가 body로(의도 확인) ⑥ 360px 폭에서 파란 알약이 왼쪽 알약과 9px 겹침
- 시험 에이전트가 시작 때 `git log -1` 한 번 실행(지시 위반, 읽기 전용)
- 고침(사용자 "둘 다 추천대로 Opus", ⑤ = 켜는 순간에도 터미널 포커스 유지): ① `gesture.ts` end()에서 camPress면 `eatClick` ② 카메라 모드면 보드 host `data-board-cam` + `[data-board-item]` 안 전부 `touch-action:none!important` ③ `touchScroll.ts`가 `[data-board-cam]` 안이면 안 돎 ④ `Table.tsx` `selectRef`가 카메라 모드면 안 고름 ⑤ 카메라 단추·배율 칸 mousedown preventDefault + 메뉴로 켜면 마우스로 5초 안에 카드 안에서 빠진 포커스 되돌림(`watchLost`·`giveBack`, 터치는 안 되돌림 = 폰 키보드) ⑥ xs에선 끄기 단추 카메라 아이콘 숨김. 단위 +1(click 먹기) = vitest 264, typecheck 통과. 다시 확인 = herdr w7:p4 `f6-camera-2`(Sonnet high, 지시문 scratchpad `f6-camera-2.md`)
- 다시 확인(`f6-camera-2`, Sonnet high): ①~⑥ 모두 PASS(⑥ 360px 왼쪽 틈 1px로 빠듯), 전체 111/3(남은 3 = 시험 측정 방식). 에이전트 의심 2개 반영: 포커스 되돌리기는 **탁자 메뉴로 켤 때만**(`setCamMode(on, refocus)`, 단추는 애초에 안 뺏으므로 되돌리면 일부러 빠져나온 것까지 되돌림) · `eatClick`은 다음 누름(capture)이 오면 버림. 360px 위해 카메라 알약 단추 여백 xs 0.75
- **Alt 누르는 동안 카메라 모드 구현**: `feature/desk/altHold.ts` `watchAltHold`(순수 로직, 단위 5개) -> `CameraTools.tsx` `camAltStore`(held·shown)·`camActive()`·`watchCamAlt`(떼면 켠 모드 아니면 arm·back 버림) · `Table.tsx` Board `camMode = on || held`, 고르기 막기 `camActive()` · `CamFrame`·`ZoomPill` = on || shown(안내는 켠 모드만, 테두리 `data-cam-alt`) · `gesture.ts` 카메라 판정을 Alt 끌기(grabPan)보다 먼저(Alt 누른 채 두 번 누르기 영역). vitest 270·typecheck 통과. 브라우저 = herdr w7:p4 `f6-camera-3`(Sonnet xhigh, 지시문 scratchpad `f6-camera-3.md`, GA1~GA8·GB1~GB3)
- Alt 시험 결과(`f6-camera-3`, Sonnet xhigh): 전체 156/1. GA1~GA8(Alt) · GB1(포커스 되돌리기 메뉴만) · GB2(click 먹기 범위) PASS. FAIL = GB3 360px 왼쪽 틈 1px 그대로(원인 = `segSx` `minWidth: 34`가 여백 줄임을 무시). 에이전트 의심: 한/영 키가 `Alt`로 오는 환경 · 카드별 단축키 끄기(`deskKeysOffAt`) 무시 · 일시 모드에서 X가 안 먹음. 스크립트에 GA·GB 추가, 측정 방식 2건 고침. 고칠 모델 묻는 중
- 고침(사용자 "추천대로", Opus 직접): ① `segSx` minWidth xs 30(평소 알약도) ② Alt는 **왼쪽 Alt만**(`e.code === 'AltLeft'`, 오른쪽 = 한/영·AltGr) ③ 탁자 단축키 끈 터미널 포커스면 Alt 누르기 안 받음(`deskKeysOffAt`, `watchAltHold` 옵션 `skip`) ④ 알약 X = 켠 모드 끄기 + 일시 모드 취소(`bindCancel`, Alt 뗐다 눌러야 다시). 단위 +3 = vitest 273. 브라우저 확인은 가장자리 밀기 시험에 묶음
- 가장자리 카메라 밀기 구현(사용자 Q1(대상) = 영역·구역 그리기·카드 끌기·크기 조절, Q2·Q3 추천대로): 상세 = REF "가장자리 카메라 밀기". vitest 276·typecheck 통과. 시험 = herdr w7:p4 `f6-edge`(Sonnet xhigh, 지시문 scratchpad `f6-edge.md`, f6 묶음 I + Alt 손질 GA9~GA11·GB3 + f5 snap·f4 drag 회귀)
- 가장자리 밀기 시험(`f6-edge`, Sonnet xhigh): I1~I6·GA9~GA11·GB3 PASS, 전체 191/2, f5 snap 96/4, f4 drag 78/78. 앱 문제 = 폰 구역 벽 맞춤과 밀기 겹침(snap FAIL 4) · 끄는 중 축소 지도 위 지나면 카메라 뜀(I-map FAIL 2) · 판단 = 오른쪽 Alt 끌기
- 고침(사용자 "추천대로", Opus 직접): Board `edgeHold`(+`edgeSweep`)·Table 연결 · MiniMap `hasPointerCapture` · 오른쪽 Alt 끌기 그대로. vitest 276·typecheck. 확인(`f6-edge-fix`, Sonnet high): f6 I 34/34(`I-wall` 3항목 추가), f5 snap 103/103. 에이전트가 찾은 `pointercancel -> drop`은 BACKLOG
- **파트 마감**: 사용자 Q-C(커밋 시점) "바로 커밋" -> `feat/camera-mode` 커밋 + master `--no-ff` 머지(12-05). Q1(두 번 탭 방향) 폰 확인은 남음

## 2026-12-06 밤 — 작업H 맞춤 여백 줄이기
- 사용자 "포커스 드래그 상단은 마진 없어야 … 확대가 덜 된 느낌, Ctrl+Alt+N·헤더 더블탭도 모두" -> 위-1(위 정렬) 늘 위에 붙임 · 위-2(옆·아래 여백) 영역 끌기 12px · 위-3(Ctrl+Alt 이동) 위 여백만 0
- 구현 `CameraTools.tsx` `fitArea`·`fitWidthOn`·`FIT_SIDE`, `nav.ts` `revealShift` 넷째 인자 `top`(탁자·관리 탁자 0). 화면 시험 `f6-gesture.mjs` 묶음 J 28/28
- 작업E(선택 모드)와 같은 브랜치 `feat/select-mode`로 커밋·머지 → `REF-camera-mode.md` "맞춤 여백 줄이기 — 작업H"

## 12-18
- HP 작업 중 사용자 "이동 모드의 선택할때 화면센터에 정렬" -> 범위 ① 영역 맞춤만 -> "아래는 12px 패딩, 나머지는 0, 아래를 제외하곤 화면에 가득" -> `fitArea` 고침, `f6-gesture` J·G·I 기대값 고침(→ `REF-camera-mode.md` 끝 절 · `INDEX-desk-1218.md`)

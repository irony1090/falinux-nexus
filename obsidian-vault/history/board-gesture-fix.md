# history — 보드 제스처 손질

> 설계·결정 → `REF-board-gesture-fix.md` / 현재 진행 → `CURRENT.md`

## 2026-12-04 밤
- 사용자 신고 4개(핀치 뒤 튕김 · Ctrl+휠 양 · 카드 위 탁자 이동 · 터미널 위 Ctrl+휠) -> 조율(Q1(남은 손가락 끌기)~Q4(터치패드) 모두 추천대로) -> 브랜치 `fix/board-gesture`에서 Opus 직접 구현(`gesture.ts` · `BoardWindow.tsx`)
- 단위 시험 7개 추가, vitest 전체 247 · typecheck 통과
- 실제 브라우저(herdr 칸 Sonnet xhigh, 새 스크립트 `apps/frontend-react/scripts/check/f6-gesture.mjs`, `ONLY=A,F`로 골라 실행): A(터미널 위 Ctrl+휠)~F(핀치 뒤 관성) 모두 PASS, 34 PASS / 0 FAIL
  - Ctrl+휠 한 칸 0.803 / 1.246배 = 그냥 휠과 같음, Ctrl+휠 10 = 0.905배 · 휠 버튼·Alt 끌기 100px = 100px(배율 0.6에서도), 글자 선택·항목 고름 없음 · 핀치 뒤 바로 뗌 = 관성 0px, 한 손가락 빠른 끌기 238px · 핀치 뒤 550ms 끌기 95px
  - 칸 의심(코드 읽기): `wheelGain`이 |deltaY| 40에서 배율이 거꾸로 뜀(Ctrl+휠 39 = 약 1.48배, 40 = 약 1.09배) -> 빠른 터치패드 핀치가 40을 넘으면 덜 확대될 수 있음. 사용자에게 보고(고칠지 대기)
  - 못 본 것: 실제 장치(OS의 Alt+끌기 가로채기, 리눅스 휠 버튼 붙여넣기, 실제 터치패드 값), 20ms 미만 속도 0은 브라우저로 안 봄
  - 칸이 지시("git 금지")를 어기고 `git diff`를 읽기로 두 번 실행(바뀐 것 없음)
- Q5(40 경계) 사용자 "추천대로" -> `wheelGain`을 이어지는 공식으로 바꿈(단위 시험에 "값이 커져도 확대량이 줄지 않음" 추가), vitest 247 · typecheck 통과, `f6-gesture.mjs` `ONLY=A,B` 13 PASS / 0 FAIL · 콘솔 오류 0 -> 사용자가 test1(8011)에서 실제 장치로 확인할 차례
- 사용자 확인 "괜찮은 것 같아" -> Alt+휠 추가(Ctrl+휠은 그대로 두고 더하기, 사용자 "더하기로"): `gesture.ts` `zk = ctrlKey || altKey`. 단위 시험 1개 더(248), `f6-gesture.mjs` A에 Alt+휠 4개 더, `ONLY=A,B` 17 PASS / 0 FAIL
- Q6(두 손가락 끌기 뜻) = 폰 두 손가락 끌다 뗌, Q7(확대 중 관성) = 끔 -> 구현. 단위 시험 2개 더(250). f6 F에 2개 더: 처음엔 "두 손가락 끌다 같이 뗌 = 관성" FAIL(손가락별 pointermove 약 10ms 어긋남 -> 반쪽 상태로 확대 중 오판) -> 두 손가락이 다 움직였을 때만 기록으로 고침 -> f6 전체 한 번 40 PASS / 0 FAIL · 콘솔 오류 0
- 사용자 "두 손가락 이동 땐 확대를 막아야, 핀치인지 이동인지 확실히 구분" -> Q8(판정 고정)·Q9(확대 중 이동)·Q10(적용 범위) 추천대로 -> 구현. 단위 시험 고침·추가(253). f6 전체 41/1: 나란히 끌기 관성 FAIL(시간 대체를 핀치 시작부터 재서 늦게 온 첫 반쪽 상태로 zoom 판정) -> 차례 첫 움직임부터 재도록 고침 -> F 다시 13/0 · 콘솔 오류 0
- 사용자 폰 확인 "매우 맘에 든다"(12-04 밤) -> 커밋은 요청 때(브랜치 `fix/board-gesture`, `f6-gesture.mjs`는 아직 git 밖 새 파일 = 같이 넣음)
- 사용자 "커밋하고 머지해줘" -> `fix/board-gesture` 커밋 + master `--no-ff` 머지(push는 안 함)
- 12-04 23:49 사용자 요청: master·dev push(`c264966`) · test3 새 빌드 `261204-gesture`로 `build/CURR/desk`·`worker` 링크 바꾸고 `nexus-desk`·`nexus-worker` 재시작(8013 200, worker 집 서버 재접속·보관 터미널 다시 붙음) · Windows 묶음 `build/home-update/261204-gesture` 만듦(업로드·배포 = 사용자) → `REF-home-deploy-updater-1204.md` "12-04 제스처 묶음"

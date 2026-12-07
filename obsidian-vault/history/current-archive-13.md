# CURRENT 보관 13 (12-07 저녁~)

> CURRENT에서 내려보낸 옛 줄 원문. 색인 = `INDEX-current-archive.md`

## 12-07 저녁 내려보냄 (탁자 손질 12-06~07 마감 정리 때 — 작업J·작업O 진행 줄, 작업J 조율 표, 작업K·L·M·N 끝낸 것)
## 세션 시작 시 먼저 할 것 (12-07 오후 — 작업J 커밋 끝, 작업O 시험 끝·사용자 PC 확인 대기)
1. **작업J(키보드 카메라 카드별 기억) = 커밋 `9c88b38`·머지 `a7b4acc`(push 안 함)** → `REF-kb-cam-memo.md`. 세션 모델 Opus로 돌아옴. 사용자가 "마감하기 전에 기능 한 가지 더" = **작업O(화면 글자 등록)** → `REF-cam-spots.md`. **12-07 구현 끝(브랜치 `feat/cam-spots`, 커밋 전), 시험 칸 w7:p7(Sonnet xhigh, 지시문 scratchpad `agentO-test.md`)이 `f11-spots.mjs` 작성 -> 실행 끝: f11 175/177(O9 시험 잘못 고쳐 19/19) · f10 145/145 · f6-gesture G,K 148/148**
   - OQ11(모드를 끝낸 키) = 사용자 "안(B)" -> 막고 모드만 끝(Ctrl+Alt는 예외) -> `SPOT_STEPS=O4,O7` 69/69. **사용자 PC 확인(test1) 중**: 찾음-O1(한글 Shift) = 한글 상태에서 Shift 길게 + 글자 = 선택 모드가 켜짐(영어·Ctrl은 막힘). 콘솔 기록으로 원인 확정 = 한글 조합 중엔 글자 keydown이 안 옴(keyup·compositionstart·input만, isComposing true) -> 취소가 keydown에만 걸려 있었음. 사용자 "그렇게 고쳐줘" -> `keyHold.ts` 누르는 동안 compositionstart·input·다른 키 keyup도 취소(Alt used 중은 제외) + 단위 시험 2 -> vitest 334·typecheck 통과 · 시험 칸(w7:p7이 닫혀 있어 새 칸 **w7:p9** Sonnet xhigh, 지시문 `agentO-step3.md`) O3·O12에 한글 조합 흉내 3항목 -> `SPOT_STEPS=O1,O3,O12` 70/70 · f10 K 42/42. **사용자 PC 다시 확인 기다림** (12-07 16:2x 자동 모드 권한 검사가 API 529 과부하로 한동안 판정 못 함 = Bash 막힘, 사용자가 `!`로 실행) -> 확인되면 커밋(`feat/cam-spots` + `--no-ff`) -> 마감 정리(MEMORY 접기)
   - 요청: Ctrl+Alt+숫자(카드 이동)처럼 Ctrl+Alt+알파벳 = 등록해 둔 화면(위치+배율)으로 이동. 등록 = Ctrl 길게 누르기(화면 등록 모드)에서 글자, 브라우저 저장
   - OQ1(등록 방법)~OQ7(적용 범위) = 사용자 "추천대로": Ctrl 0.8초 게이지 -> 등록 모드 알약(등록된 글자 표시) -> 글자 = 저장 · 가운데 지점(탁자 좌표)+배율 · 이 브라우저·탁자별(`/`·`/b/:hash`) · A~Z(`e.code`) · 짧게 부드럽게, 선택 그대로 · 저장·빈 글자 알림, 덮어쓰기 그냥 · Table만, PC만(폰은 BACKLOG), 단축키 끈 터미널 안 받음
   - 사용자 걱정: "터미널 포커스면 Shift 길게(선택 모드)가 안 바뀜, Ctrl도 그럴까" = 찾음-E1(입력칸 Shift, `CameraTools.tsx` `TYPING`)로 일부러 막은 것. 물은 것: OQ8(입력 중 길게 누르기) = 입력칸·터미널이면 게이지 다 찬 뒤 **떼는 순간** 전환(그 사이 다른 키 = 취소, 키는 원래대로), Shift도 같이 고칠지 · OQ9(터미널 Ctrl+Alt+글자) = 등록된 글자만 탁자로(`keysOff.ts` `isDeskKey`), 나머지는 터미널로
   - 답: OQ8 = 추천대로(Shift도 같이) · OQ9 = 등록된 글자만 탁자로 + 사용자 "등록을 취소할 수 있는 행동도 필요" -> OQ10(등록 지우기) 물음: 등록 모드에서 Delete -> 지우기 모드 -> 글자 + 알약 글자 칩 × 클릭(추천 둘 다)
2. 사용자 폰 확인(12-07 test1): 기억 유지 "잘돼" · 머리 띠 한 번 눌러도 키보드 유지 + 두 번 누르기 됨(JQ5 안 A) · 지운 뒤 닫았다 열어도 자동 맞춤
3. 바뀐 파일(커밋됨): `apps/frontend-react/src/{feature/desk/kbCamMemo.ts(+test),board/view/Board.tsx,pages/Table.tsx,feature/desk/component/CardFrame.tsx}` · 시험 새 `scripts/check/f6-memo.mjs` + `f6-keyboard.mjs`(묶음 등록)·`f6-float.mjs`(머리 띠 두 번 기대) · vault(`REF-kb-cam-memo.md`·`history/kb-cam-memo.md`)
4. 마감 때 할 것: MEMORY가 10k자를 조금 넘음 -> 12-07 마감 파트(작업I·작업K·L·M·N·작업J)를 `INDEX-desk-1207.md`로 접기(파트 구분은 사용자 확인)
5. 개발 worker(8022용) = **12-07 16:12 다시 띄움**(사용자 요청, 작업O PC 확인용, `cmd/worker` `go run . -env desk.env`, 로그 scratchpad `dev/worker-8022.log`, `go` 2388060 · `worker` 2388191). 확인 끝나면 PID로 끔. 작업K·L·M·N = 마감(`a39042b` → `REF-desk-1207.md`)

## 다음 작업 — 작업J (12-07 조율 끝)
| 작업 | 사용자 요청 | 조율 답 |
|---|---|---|
| 작업J(키보드 카메라 카드별 기억) | "모바일에서 가상 키보드를 띄운 채 화면 이동/배율 조정해 맞춰 둔 상태를 카드별로 기억해서, 그 카드로 다시 키보드를 띄우면 그 위치로" | 지금 = 키보드 열림 시 카드 전체 자동 맞춤(최대 200%), 닫히면 열기 전 카메라로(`REF-react-rework-f6.md` 맞춤 줄). JQ1(기억하는 곳) = **이 브라우저만** · JQ2(카드가 움직이면) = **카드 기준 상대 위치로 따라감, 카드 크기가 바뀌면 기억 지우고 자동 맞춤** · JQ3(기억 지우기) = **키보드 열린 채 머리 띠 두 번 누르기(맞춤)가 기억도 지움** · JQ4(대상 카드) = **키보드가 뜨는 모든 카드 입력칸(경로 입력 등)으로 통일** · 닫힐 때 열기 전 카메라로 돌아가는 것은 그대로 |

- 12-07 추가 조율(사용자 "추천대로"): 조율 2(화면 폭) = 기억에 화면 폭도 저장, **폭 다르면 기억 안 쓰고 자동 맞춤**(지우지 않음) · 조율 3(키보드 열린 채 머리 띠 두 번) = **기억 지움 + 키보드 자동 맞춤**, 닫힐 때 열기 전 카메라로 돌아가는 것 유지(지금은 `restoreCam`이 `kb.saved`를 지움) · 큰 화면(폭 600 이상)·띄우기 방식 = 기억 적용 안 함(지금도 카메라 안 움직임)
- **작업J 조사 메모**: 맞춤 = `board/view/Board.tsx` N7(`watchKeyboard` 507줄 근처·`fitInput`·`boardInput`, `kb` ref의 `saved`·`fit`, 사용자가 움직이면 `kb.fit` 지움 = `pan` 942줄 근처) · 사용처가 카메라를 정함 = `keyboardFit` 속성(`Table.tsx` -> `kbFit.ts` `containCam`, 터미널만·`null` = 안 움직임) · 머리 띠 두 번 = `Table.tsx` `onDoubleTap` -> `CameraTools.tsx` `fitWidthOn` -> `restoreCam` · 작업K가 더한 `keepKeyboardCam`(모드 들어갈 때). 설계 안(12-07 계획 때): 보드는 공용이라 "닫힐 때 이번에 사용자가 움직였으면 그 카메라를 알림" 콜백만 더하고, 기억(카드 id -> 배율·카드 기준 위치·카드 크기·화면 폭, userPrefs)은 Table, 적용은 `keyboardFit`이 돌려줌

## 12-07 끝낸 것 (마감: 커밋 `36e1588`·머지 `a39042b`, push 안 함) → `REF-desk-1207.md` · `history/desk-1207.md`
- 작업K(모드 들어가면 포커스 해제) · 작업L(구역 포커스 버튼 여백) · 작업M(구역 크기 라벨) · 작업N(구역 칸 맞춘 카드끼리 자리 바꾸기, 서버 `POST /cards/:id/swap` 포함)
- 바뀐 파일(커밋됨): `apps/core/cmd/desk/router/{card,board}.go` · `apps/frontend-react/src/{board/core/sizeTag.ts(+test),board/view/Board.tsx,board/index.ts,feature/desk/deskMode.ts,feature/desk/component/CameraTools.tsx,feature/desk/api/desk.api.ts,feature/desk/zone/{zone.store.ts,ZoneLayer.tsx,zoneCam.ts,zoneCam.test.ts},pages/Table.tsx}` · 시험 `scripts/check/desk/zones.py` · `apps/frontend-react/scripts/check/{f2-desk,f5-zones,f6-cam,f6-gesture,f6-float,f6-etc}.mjs` + 새 `f5-size.mjs`·`f5-swap.mjs` · vault


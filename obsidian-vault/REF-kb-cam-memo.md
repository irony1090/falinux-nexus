# REF — 작업J(키보드 카메라 카드별 기억)

> 이력 → `history/kb-cam-memo.md` / 현재 진행 → `CURRENT.md` / 키보드 맞춤 바탕(N7·`keyboardFit`) = `REF-react-rework-f6.md` · 모드 포커스(작업K `keepKeyboardCam`) = `REF-desk-1207.md` · 반복 주제 = `REF-mobile-viewport.md`

> 12-07 마감(`INDEX-desk-1207.md`) · 커밋 `9c88b38`·머지 `a7b4acc`(브랜치 `feat/kb-cam-memory`, push 안 함)

## 무엇
폰에서 가상 키보드를 띄운 채 손으로(끌기·핀치) 맞춰 둔 카메라를 **카드별로 기억**하고, 그 카드로 다시 키보드를 열면 자동 맞춤 대신 그 상태로 간다. 닫히면 열기 전 카메라로 돌아가는 것은 그대로.

## 결정
| 번호(이름) | 답 |
|---|---|
| JQ1(기억하는 곳) | 이 브라우저만 = userPrefs `desk.kbCam`(localStorage `nexus.user.desk.kbCam`) |
| JQ2(카드가 움직이면) | 카드 기준 상대 위치라 따라감. 카드 크기가 바뀌면 기억 지우고 자동 맞춤 |
| JQ3(기억 지우기) | 키보드 열린 채 포커스 카드의 머리 띠 두 번 누르기 = 기억 지움 + 키보드 자동 맞춤(닫히면 열기 전 카메라로) |
| JQ4(대상 카드) | 키보드가 뜨는 모든 카드 입력칸(터미널 + 경로 입력 등), 카드 id별 |
| JQ5(머리 띠 포커스) | 안 A = 키보드 열린 채 포커스가 그 카드 몸통 안이면 머리 띠를 눌러도 포커스(키보드)를 지킴(한 번 누르기 포함). **머리 띠를 끌면 작업J 전부터처럼 포커스가 풀림**(끄는 중 풀림, 원인 미확정 — 터치 끌기는 mousedown이 없어 `keepKbFocus`가 안 돎, 그대로 둠) |
| 조율 2(화면 폭) | 기억에 화면 폭 저장, 폭이 다르면 그때만 안 씀(지우지 않음) |
| 확인 1(저장 시점) | 그 열림 동안 손으로 움직였을 때만, 닫히는 순간(또는 열린 채 다른 입력칸으로 포커스가 옮겨가는 순간)의 카메라 |
| 확인 2(다른 카드 머리 띠) | 키보드 열린 채 다른 카드 머리 띠 두 번 = 지금처럼 그 카드 가로 맞춤, 기억 안 지움 |
| 확인 3(화면 밖 기억) | 기억한 자리에서 카드가 보이는 영역(키보드·키 줄 위)과 48px(카드가 더 작으면 카드 크기) 미만으로 겹치면 그때만 자동 맞춤, 기억은 남김. 저장도 같은 조건 |
| 확인 4(터미널 아닌 입력칸) | 작은 화면(폭 600 미만)만. 띄우기 방식 터미널은 저장·적용 안 함 |
| 확인 5(기억 개수) | 최근 100장, 오래된 것부터 지움 |

## 저장 모양
`{ "<카드 id>": { s, ox, oy, w, h, vw, t } }` — s = 배율 · ox·oy = 카드 왼쪽 위 끝의 화면 px(보드 영역 기준, **oy는 보이는 영역 위 끝 기준** = iOS에서 화면이 밀려도 따라감) · w·h = 저장 때 카드 크기(보드 단위) · vw = 화면 폭 · t = 저장 시각

## 구현
| 곳 | 내용 |
|---|---|
| `feature/desk/kbCamMemo.ts` | 순수 함수 `seen`(보이는지)·`toMemo`·`memoCam`(`'drop'` = 크기 바뀜, `undefined` = 이번만 안 씀)·`putMemo`(상한) + 저장 `saveKbCam`·`kbCamOf`·`dropKbCam`. 단위 시험 7 |
| `board/view/Board.tsx` N7 | `kb` ref에 `target`(이번 키보드의 입력칸)·`moved`(손으로 움직임)·`view`(열린 동안 보이는 영역). `pan`·`zoom`이 `moved` 켬, `animateTo`가 끔. `tellKbCam` = `moved`면 속성 `onKeyboardCam(el, cam, view)` 부름: 닫힐 때 + 열린 채 다른 입력칸 포커스 때. 핸들 `refitKeyboard()` = 열려 있으면 포커스 입력칸에 다시 맞춤(`kb.saved` 그대로), 맞췄으면 true |
| `pages/Table.tsx` | `kbTarget`(카드·영역·기억 대상인지) · `keyboardFit` = `kbCamOf ?? 자동 맞춤` · `onKeyboardCam` = `saveKbCam` · `onDoubleTap` = 키보드 열림 + 포커스가 그 카드면 `dropKbCam` -> `refitKeyboard`(안 맞췄으면: 띄운 카드 = 그대로, 그 밖 = 가로 맞춤) |
| `feature/desk/component/CardFrame.tsx` | 머리 띠 `onMouseDown` `keepKbFocus`(JQ5): `kbStore.open` + 포커스가 이 카드 몸통(머리 띠 밖) + 누른 곳이 입력칸 아님 -> `preventDefault` |

- **순서 의존**: `tellKbCam`은 카메라를 옮기기(`animateTo`) 전에 부른다. `animateTo`가 `moved`를 지우므로 순서가 바뀌면 손으로 맞춘 카메라가 안 전해진다(닫힘 = 복귀 `animateTo` 앞, 포커스 이동 = `fitInput` 앞)
- **`moved`를 `animateTo`가 지우는 이유**: 프로그램이 옮긴 카메라(다시 맞춤·`restoreCam`·`show`·`panBy`)를 기억으로 저장하지 않게. 손 관성(`startFling`)은 `animateTo`가 아니라 유지됨
- 작업K(모드 들어가면 포커스 해제)와: `keepKeyboardCam` 뒤 키보드가 닫히면 `moved`였을 때 그 자리 카메라가 저장됨(그대로 둠)
- 지운 카드의 기억은 남음(상한 100으로만 정리)

## 알려진 것 · 확인 못 한 것
- 키보드가 여러 단계로 내려가며 `visualViewport` resize가 여러 번 오면 `view`가 닫히는 도중 값일 수 있음(oy 기준·보이는지 판정이 조금 느슨해짐). Android(한 번에 바뀜)·iOS(끝에 한 번)에선 문제 없을 것으로 봄, 실제 기기 미확인
- **사용자 폰 확인(12-07, test1)**: 기억 유지 "잘돼" · 머리 띠 한 번 눌러도 키보드 유지 + 두 번 누르기 됨(JQ5 안 A가 실제 폰에서도 됨) · 지운 뒤 닫았다 다시 열어도 자동 맞춤
- 띄우기 방식으로 띄운 카드의 머리 띠 두 번(키보드 열린 채) = 기억만 지우고 카메라 안 움직임(가로 맞춤 카메라로 옮기면 띄운 자리가 어긋남). 큰 화면(600 이상) = 포커스 유지 + 가로 맞춤

## 시험
- 12-07 결과: typecheck·vitest 324 · `ONLY=memo` 전체 한 번 140/143(실패 2 = J3 환경 `ERR_NETWORK_CHANGED`·J12 포커스 항목, 건너뜀 1 = 100장 상한은 단위 시험) -> J3만 다시 통과, J12는 포커스 항목을 기록으로 바꿔 통과 · 회귀 f6-keyboard cam 100/101(기존 건너뜀 1)·float 143/143·나머지 묶음 통과 · f6-gesture G,K 148/148 · f7 phone 38/38
- 단위 `kbCamMemo.test.ts` 7 · 화면 `scripts/check/f6-memo.mjs`(묶음 `memo`, `f6-keyboard.mjs`에 등록: J1 기억 ~ J11 보이는 영역 밖 · J12 머리 띠 끌기, `MEMO_STEPS=J3,J12` = 그 단계만). 실행 = `ONLY=memo node scripts/check/f6-keyboard.mjs`

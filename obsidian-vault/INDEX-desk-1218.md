# INDEX — 탁자 12-18 묶음: HP(길게 눌러 첫 방향 고르기) · 영역 맞춤 가운데 · WP(휠 카메라 이동) · DZ(100% 걸림) (마감 12-18, 브랜치 `feat/hold-pick`, 배포 전)

> 세션 시작 시 읽지 않는다. 이 파트의 REF가 필요할 때 여기서 고른다. → `MEMORY.md` · `HISTORY.md` · `CURRENT.md`
> **지금 몸짓 규칙 전체 = `REF-gesture-rules.md`**(이 파트 결과 포함, atcha도 참고하는 원본)

## 파트 요약
- HP = 한 손가락 0.4초 누르면 메뉴, 처음 16px 방향이 메뉴 쪽 = 메뉴 고르기 / 나머지 세 방향 = 사각형(기본·선택 = 고르기, 이동 모드 = 영역) / 안 움직이고 떼면 메뉴가 남음. 두 번 탭 끌기 = 확대·축소만. 꺾쇠 표시는 넣었다가 사용자가 빼게 함. 시험에서 Y1(메뉴 옆 바깥 누름)·Y3(옛 안내 문구) 고침
- 영역 맞춤 = 아래 12px만 뺀 칸에 가득, 가운데(전 = 위에 붙임·옆 12)
- WP = Ctrl 없는 휠 = 카메라 이동(한 칸 32px, 가속 최대 3배), 고른 카드 위만 카드 안 스크롤, Alt·이동 모드 = 늘 이동. Z2(루트 카드 몸통 고르기)·Z3(관성 중 휠) 고침
- DZ = 연속 확대가 100%를 지나면 늘 멈춤, 20% 더 밀어야 넘어감(폰 진동). PC 확대 감도 1/4(`PC_ZOOM_SENS`). Z1(걸림 경계값) 고침
- 시험: 새 `scripts/check/f16-holdpick.mjs` · `f6-gesture` 새 묶음 `WP`·`DZ` · headless 12개 파일 휠 확대 = Ctrl+휠로 · 단위 597

## REF / history
| 묶음 | REF | history |
|---|---|---|
| HP(길게 눌러 첫 방향 고르기) | `REF-hold-pick.md` | `history/hold-pick.md` |
| WP(휠 카메라 이동)·DZ(100% 걸림)·Z1~Z3 | `REF-wheel-pan.md` | `history/wheel-pan.md` |
| 영역 맞춤 가운데 | `REF-camera-mode.md` 끝 절 "영역 맞춤 = 가운데" | `history/camera-mode.md` 12-18 |
| 몸짓 규칙 모음(이 파트 뒤 지금 규칙 전체) | `REF-gesture-rules.md` | `history/gesture-rules.md` |
| 시안(B안 확정) | https://claude.ai/artifact/3CeNmLmiwUxmkRpRWnzBS8 (Design 캔버스 `Direction`) | — |

## 이 파트에만 해당하는 결정
- 없음 — 다른 파트에서도 지킬 것은 `REF-gesture-rules.md` 12절과 MEMORY "탁자 몸짓 규칙" 줄

## 마감 때 열려 있던 질문 = 지금대로 둠 (사용자가 꺼내면 다시)
| 번호(이름) | 내용 |
|---|---|
| D2(카드 몸통)·D3(마우스·선택 모드 가정) | 사용자가 test1에서 써 보고 "좋아 맘에든다" = 지금대로로 받아들임(따로 답한 것은 아님) |
| (약속 밖) 이동 모드 Esc | 남은 메뉴가 있을 때 첫 Esc = 모드만 꺼짐, 둘째 = 메뉴 닫힘 |
| (약속 밖) 메뉴 첫 줄 48px | 위로 20~30px만 올리면 방향이 정해졌다는 표시가 없음(꺾쇠를 뺀 뒤) |

## 옮긴 줄 원문 (12-18 저녁)
### CURRENT 맨 위 블록(옛)
## 세션 시작 시 먼저 할 것 (12-18 `/vault` — HP(길게 눌러 첫 방향 고르기) 시험 중. 브랜치 = `feat/hold-pick`(커밋 전). 모델 = Fable)
1. (끝) 12-18 12:43 시험 칸 끝: 회귀 8묶음 다시 돌린 것까지 모두 통과, 실패는 흔들림·시험 잘못뿐. 앱 쪽 확인 = Y1(메뉴 옆 바깥 누름)·Y2(카드 몸통 누름 안 됨)·Y3(옛 안내 문구) -> 사용자 "고쳐줘" -> Y1·Y3 Opus로 고침(`f16 ONLY=stay,ctx` 36/36), Y2 = 그대로·REF만(`REF-hold-pick.md` "시험에서 나와 고친 것"). **남은 것 = 커밋 물음·칸 `w7:pK` 닫기**. 12-18 오후 영역 맞춤 가운데 정렬(`REF-camera-mode.md` 끝 절)도 같은 브랜치에 넣음(사용자 확인 전). 보고 전문 = `~/.claude/projects/-home-jh-bae-irony-nexus-apps-frontend-react/` 가장 새 jsonl. 칸이 고친 시험 = `gesture.test.ts`·`menu.test.ts`·`f10-selmode`·`f6-gesture`·`f7-mode` + 새 `scripts/check/f16-holdpick.mjs`
2. **결과를 표로 모아 사용자에게 보고**(통과/실패·원인 추정) + 웹 푸시. **실패를 바로 고치지 않는다** — 고칠 모델을 묻고(HP 몸짓 판정 = 최상 = Fable 추천, 시험 스크립트만의 문제 = Sonnet xhigh) 답을 받은 뒤 고친다
3. (끝) 12-18 11:27 사용자가 test1에서 직접 써 보고 "좋아 맘에든다" = 화면 확인 끝. D2(카드 몸통)·D3(마우스·선택 모드 가정)는 **지금대로**로 받아들임(Claude 해석 — 따로 짚어 답한 것은 아님, 사용자가 다시 꺼내면 `REF-hold-pick.md` "열린 것")
4. 시험·폰 확인이 끝나면: 커밋(파트 단위, `feat/hold-pick` -> dev `--no-ff`)을 물음 · **Fable로 할 일이 끝났으니 Opus로 돌아가자고 말함**(`/model opus`) · 칸 `w7:pK` 닫기
- 설계·결정·구현 전부 = `REF-hold-pick.md`(이것부터 읽음) · 이력 `history/hold-pick.md` · 시험 지시문 `~/.cache/nexus-claude/ct/hp-test-instructions.md`

### CURRENT 하던 일 행 · 어기면 안 되는 것
| HP(길게 눌러 첫 방향 고르기) | 한 손가락 0.4초 = 메뉴(꺾쇠는 12-18 사용자가 써 보고 없앰) -> 첫 16px 방향이 메뉴 쪽(보통 위) = 메뉴 고정 / 그 밖 = 사각형 고정(기본·선택 모드 = 고르기, 이동 모드 = 영역) / 안 움직이고 뗌 = 메뉴 남음(탭으로 고름). 두 번 탭 끌기 = 확대·축소만. 버린 것 = A안(0.4초 사각형·0.8초 메뉴, 시안 비교에서 사용자가 B안 고름) | G1(몸짓)·P1(고리·메뉴)·B1(보드 연결) 구현 끝·`tsc -b` 소스 통과 / T1(단위 시험) = typecheck·vitest 577개 통과(칸 중간 보고) / T2(headless 시험) = 시험 칸 진행 중 / 12-18 11:20 사용자 직접 확인 시작 / 폰 확인·커밋 전 | `REF-hold-pick.md` · 시안 https://claude.ai/artifact/3CeNmLmiwUxmkRpRWnzBS8 (Design 캔버스 `Main` = A안, `Direction` = B안) |
| WP(휠 카메라 이동) | Ctrl 없는 휠 = 카메라 이동(가로·세로, 가속 = 써 보며 조절), 고른 카드 위만 카드 안 스크롤, Ctrl+휠 = 확대. 같은 브랜치 `feat/hold-pick` | 구현 끝(12-18 15:20) · herdr 칸 `w7:pK`(Sonnet xhigh) 시험 고치기·실행 중 -> 결과 보고 -> 사용자 test1 확인·가속 조절 -> HP·영역 맞춤과 한 번에 커밋 물음 | `REF-wheel-pan.md` |
| 몸짓 규칙 문서 | 지금 탁자 몸짓 규칙 전부(모드·누름·두 번 탭·두 손가락·휠·확대·100% 걸림·끌기·키·맞춤 + 옮길 때 지킬 것) | 12-18 씀. 몸짓을 바꾸면 같이 고침 | `REF-gesture-rules.md` |
  - HP(12-18): 메뉴·사각형 갈림은 `gesture.ts` onMove의 `hold`·`wait` 한 곳에서만(한 누름에서 오가지 않게) · 방향은 메뉴 자리를 잰 뒤에만 정함(`press.menuDir()` undefined면 기다림) · 사각형이 되는 누름 = `rectOk()`(머리 띠·스크롤 칸·컨트롤 제외) · 오른쪽 클릭 메뉴와 남은 메뉴는 `Board.tsx` `pinMenu` 하나를 같이 씀

### MEMORY
- **진행 중 파트**: HP(길게 눌러 첫 방향 고르기) → `REF-hold-pick.md` · WP(휠 카메라 이동) → `REF-wheel-pan.md` · 폰 정지 깜빡임·발열 조사 → `REF-rest-flicker.md` / 마감 파트 = `HISTORY.md` "마감 파트"(REF가 필요하면 INDEX부터)

### HISTORY
- HP(길게 눌러 첫 방향으로 메뉴·사각형 고르기, 12-18~) → `history/hold-pick.md` ↔ `REF-hold-pick.md`
- WP(휠 카메라 이동, 12-18~, 진행 중) → `history/wheel-pan.md` · `REF-wheel-pan.md`
- 탁자 몸짓 규칙 모음(12-18, atcha 참고용 원본) → `history/gesture-rules.md` · `REF-gesture-rules.md`

# INDEX — 탁자 12-22~25 묶음: SP1(영역 아래 띠) · 단축키·설정 창 · 알약 포커스 (마감 12-25)

> 세션 시작 시 읽지 않는다. 이 파트의 REF가 필요할 때 여기서 고른다. → `MEMORY.md` · `HISTORY.md` · `CURRENT.md`

## REF / history
| 묶음 | REF | history | 빌드 |
|---|---|---|---|
| SP1(영역 아래 띠 빼기, 12-22) | `REF-fling-area.md` "영역 아래 여백" | `history/fling-area.md` | `261222-spotpad` |
| 단축키·설정 창(12-24): 디렉토리 카드 단축키 · 설정 창 배치 · 모드 키 바꾸기 · SK1~SK3 | `REF-shortcuts.md` | `history/shortcuts.md` | `261224-shortcuts` |
| 알약 포커스(12-25): FK1(Shift 기본값) · FK2(알약 포커스) · FK3(종 패널 화살표) · FB1~FB5 | `REF-pill-focus.md` | `history/pill-focus.md` | `261225-pillfocus` |

## 어기면 안 되는 것 (코드를 다시 건드릴 때)
- `footFocus.ts` 키는 켜질 때만 창 capture에 등록(순서 의존) · 나갈 때 겹친 메뉴·패널을 위에서부터 모두 닫은 뒤 포커스를 돌려줌 → `REF-pill-focus.md` "구현"
- `keyHold`·`watchModeKeys`는 설정을 effect 의존으로 받지 않고 누를 때 읽음(순서 의존) · Ctrl+휠 확대는 고정(터치패드 핀치) → `REF-shortcuts.md` "구현"
- 옛 시험은 시험 계정에 `moveKey=AltLeft`를 저장해 옛 키 뜻으로 돎

## 옮긴 줄 원문
### HISTORY
- 하단 알약 포커스 · 이동 모드 기본 키 Shift(12-24 구현, 커밋 전) → `history/pill-focus.md` ↔ `REF-pill-focus.md`
- 단축키·설정 창(마감 12-24: 디렉토리 카드 단축키 · 설정 창 배치 · 모드 키 바꾸기 · SK1~SK3) → `history/shortcuts.md` ↔ `REF-shortcuts.md`
- 탁자 SP1(영역 아래 띠 빼기, 마감 12-22, `INDEX-desk-1211.md` FL-6의 뒤 고침) → `history/fling-area.md` ↔ `REF-fling-area.md` "영역 아래 여백"
### MEMORY
- **불변(이동 모드 12-09)**: "이동 모드" = 카메라 모드 + 위치 판 합친 것(왼쪽 Shift 길게·두 번), "간이 이동 모드" = Shift 누른 채 · 선택 모드 키 = Ctrl(길게는 뗄 때) · 둘 다 기본값, 계정 설정으로 바뀜(12-24 `REF-shortcuts.md`) · Ctrl+Alt 탁자 키 없음(리눅스 데스크톱 전환) · keyHold 창 capture 순서 의존 → `REF-move-mode.md`
- **탁자 손질(마감)**: 12-04~06 `INDEX-desk-1205.md` / 12-06~07 `INDEX-desk-1207.md` / 12-08 `INDEX-desk-1208.md` / 12-08 뒤~12-10 `INDEX-desk-1209.md` / 12-10~11 `INDEX-desk-1211.md` / 12-14 `INDEX-desk-1214.md` / 12-18 `INDEX-desk-1218.md` (묶음별 내용 = `HISTORY.md` "마감 파트")

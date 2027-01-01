# INDEX — 카드 끝 걸림·화면 가장자리 맞춤·여백 (마감 2027-01-01)

> 세션 시작 시 읽지 않는다. 이 파트의 REF가 필요할 때 여기서 고른다. → `MEMORY.md` · `HISTORY.md` · `CURRENT.md`

## REF / history (빌드 `270101-edgesnap`, 태그 `supervisor-270101-edgesnap`)
| 묶음 | REF | history |
|---|---|---|
| ED(카드 끝 걸림 160px)·KE(키보드가 열린 동안도 걸림)·터치 확대 걸림 60px | `REF-edge-detent.md` | `history/edge-detent.md` |
| ES(화면 가장자리 맞춤 9칸)·HK(머리 띠 탭 = 키보드 안 띄움)·EA(끝에서 멈춤)·EB(라벨이 머리 띠를 피함) | `REF-edge-snap.md` | `history/edge-snap.md` |
| SP(여백 숫자 한곳 `deskSpace.ts`, 옆·위 0 · 아래 32) | `REF-desk-space.md` | `history/desk-space.md` |

- 시험 = `scripts/check/f23-edge.mjs` · `f24-edgesnap.mjs`, 걸림 값 = `scripts/check/hold.mjs`(앱 값을 바꾸면 같이). ES5 보고 원문 = `~/.cache/nexus-claude/ct/es5/report.md`
- 남은 실패 = GB3(폭 360 이동 모드 알약 6px 넘침, 전부터) → CURRENT "고치지 않고 모아 둔 문제"

## 어기면 안 되는 것 (코드를 다시 건드릴 때)
- 여백 숫자는 `deskSpace.ts`에만. `SNAP_GAP` 8은 서버 `snap.go`와 같아야 함
- 끝 걸림 선 = 카드 맞춤 여백과 늘 같게
- `moveEdge`는 `hoverSnap` 뒤, `dropEdge`는 `dropSnap` 뒤(구역 -> 위치 -> 화면 가장자리)
- `detentStep`은 문턱을 소수 오차만큼만 넘었을 때 누적을 지우지 않음(KE-Q1)
- 새 prop(`still`·끝 걸림)을 안 준 보드(관리 탁자)는 예전과 같게
- 안 밀리는 채 끝에서 0.6초 멈추면 맞춤이 켜지는 것(EA)은 정한 동작

## 옮긴 줄 원문
### HISTORY
- **카드 끝 걸림(진행 중 01-01)** → `REF-edge-detent.md` · `history/edge-detent.md` · **화면 가장자리 맞춤·머리 띠 키보드(구현, 폰 확인 전)** → `REF-edge-snap.md` · `history/edge-snap.md` · **여백 한곳으로(구현, 폰 확인 전)** → `REF-desk-space.md` · `history/desk-space.md`
### MEMORY
- **진행 중 파트** → `HISTORY.md` "진행 중"(카드 끝 걸림·가장자리 맞춤·여백: 끝 걸림 선 = 카드 맞춤 여백과 늘 같게) / 마감 파트 = 같은 파일 "마감 파트"(REF가 필요하면 INDEX부터)

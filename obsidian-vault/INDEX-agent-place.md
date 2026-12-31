# INDEX — 에이전트 자리 도구 (마감 12-30)

> 세션 시작 시 읽지 않는다. 이 파트의 REF가 필요할 때 여기서 고른다. → `MEMORY.md` · `HISTORY.md` · `CURRENT.md`

## REF / history
| 묶음 | REF | history | 빌드(모두 집 서버 배포 끝) |
|---|---|---|---|
| 자리 도구: AI가 탁자 배치·보는 화면을 읽고(`view_desk`) 터미널 카드의 자리·크기를 바꿈(`place_terminal`) · 연결선(PL6) · PF1~PF5 | `REF-agent-place.md` | `history/agent-place.md` | `261230-agentplace` |
| PF7(화면 밖에서 크기 바뀌면 글자가 늘어남) · PF6(AI가 연 터미널의 크기 주인) | 같은 문서 "PF6·PF7" | 같은 파일 | `261230-termstretch` |
| PF8(고른 터미널 두 손가락 끊김) | 같은 문서 "PF8" · `REF-gesture-rules.md` · `REF-term-touch.md` | 같은 파일 | `261230-termpinch` |

- 바탕(권한·쓰기 도구) = `INDEX-agent-1230.md` · 안내 페이지 원고 = `user/site-pages/agent.md`·`guide.md`
- 미룬 것 = PF9(폴더 목록 두 손가락 끊김) · 기기 확인 남은 것 → `BACKLOG.md`

## 어기면 안 되는 것 (코드를 다시 건드릴 때)
- 순서 의존: 탁자 행 -> 카드 행 잠금, 권한 판정은 잠근 뒤 다시(`agentPut`) → `REF-agent-place.md` "어기면 안 되는 것"
- 터미널 카드 행은 `deleteProcCard`로 지움(바로 지우면 자식의 `rev`가 안 올라 다른 탭이 모름)
- `Kinds`의 `CanParent`(터미널 = false)는 그대로(바꾸면 사람이 터미널에서 다른 카드를 여는 길까지 열림)
- 구역을 드나드는 이동·자기 카드 옮기기는 막음. AI는 카메라를 움직이지 않음
- PF6: AI가 **열 때만** 마지막으로 만진 화면을 크기 주인으로. 그 뒤엔 안 바꿈
- PF7: 그린 폭 = 칸 폭 x 칸 수. `css.canvas.width`로 되돌리지 않음
- PF8: 터미널 상자 `touch-action: none`. `pan-x`로 되돌리지 않음

## 옮긴 줄 원문
### HISTORY
- 에이전트 자리 도구(12-30~: AI가 탁자 배치·보는 화면을 읽고 터미널 카드를 옮김) → `history/agent-place.md` ↔ `REF-agent-place.md`
### MEMORY
- **진행 중 파트**: 에이전트 자리 도구(12-30) → `REF-agent-place.md` (조사만: 폰 정지 깜빡임·발열 → `REF-rest-flicker.md`) / 마감 파트 = `HISTORY.md` "마감 파트"(REF가 필요하면 INDEX부터)

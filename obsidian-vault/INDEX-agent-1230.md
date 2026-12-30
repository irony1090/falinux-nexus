# INDEX — 에이전트 간 통신(MCP) · 환경 변수 한 표 (마감 12-30)

> 세션 시작 시 읽지 않는다. 이 파트의 REF가 필요할 때 여기서 고른다. → `MEMORY.md` · `HISTORY.md` · `CURRENT.md`

## REF / history
| 묶음 | REF | history | 빌드 |
|---|---|---|---|
| 에이전트 간 통신: Nexus 터미널 안의 AI가 같은 탁자의 다른 터미널을 보고 일을 시킴(다른 장비도), 카드마다 막기·읽기·읽기+쓰기 | `REF-agent-mcp.md` | `history/agent-mcp.md` | `261230-agent`(집 서버 배포 끝, 마이그레이션 00015) |
| 환경 변수 한 표: 셸에 늘 넣는 변수 = `router/shellVars.go` 하나, 관리자 화면은 응답 그대로 | `REF-global-env.md` "한 표" | `history/global-env.md` | `261230-envlist` |

- 안내 페이지 원고 = `user/site-pages/agent.md`(주소 `/page/agent`) · `user/site-pages/guide.md`
- 다음에 이어질 것 = E1(외부 접근, API 키) → `BACKLOG.md`
- 못 본 것 = 실제 폰에서 카드 머리·창

## 어기면 안 되는 것 (코드를 다시 건드릴 때)
- 판정은 `agentAuth.go` 한 곳, 도구는 요청 트랜잭션을 쓰지 않음, 도구 panic은 `agentTool`이 잡음 → `REF-agent-mcp.md` "어기면 안 되는 것"
- 남의 입력은 **DB에 적은 뒤** 보냄(`taintAgent`) · 지난 보고 버리기는 **쓰기 전에** · 조용한지 보기와 `busy` 켜기는 한 잠금 → 같은 문서 "쓰기 도구"·"시험에서 나온 문제"
- 치다 만 글에 "전체 화면은 예외"를 넣지 않음(Claude Code가 전체 화면 모드) → "치다 만 글"
- 셸에 넣는 변수를 늘릴 때는 `shellVars` 표에만. 화면에 이름 목록을 적지 않음

## 옮긴 줄 원문
### HISTORY
- 에이전트 MCP(12-30~: 터미널 안의 AI가 같은 탁자의 다른 터미널을 보고 일을 시킴) → `history/agent-mcp.md` ↔ `REF-agent-mcp.md`
### MEMORY
- **진행 중 파트**: 에이전트 MCP(구현 중, 12-30) → `REF-agent-mcp.md` · 폰 정지 깜빡임·발열 조사 → `REF-rest-flicker.md` / 마감 파트 = `HISTORY.md` "마감 파트"(REF가 필요하면 INDEX부터)

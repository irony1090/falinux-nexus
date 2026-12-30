# REF — 에이전트 자리 도구: 탁자 배치 보기 · 터미널 카드 자리·크기 (12-30)

> → 바탕 `REF-agent-mcp.md`(권한·쓰기 도구) · 이력 `history/agent-place.md` · 색인 `INDEX-agent-place.md`(마감 12-30)

## 결정 (사용자 12-30)
| 번호(이름) | 결정 |
|---|---|
| PL-Q1(권한) | 카드 허용 값이 읽기+쓰기면 자리·크기도 바꿀 수 있음(예전 "사용자 카드 옮기기는 막음"을 바꿈). 에이전트가 연 터미널은 처음부터 됨 |
| PL-Q2(구역 경계) | 구역을 드나드는 이동은 막음: 그 구역 사람에게 터미널이 보이거나 안 보이게 되므로 |
| PL-Q3(자기 카드) | 자기 자신의 카드는 못 옮김 |
| PL-Q4(기준 화면) | 본인 탭 중 마지막으로 만진 화면이 기준, 나머지도 목록에 보임. 에이전트는 카메라를 움직이지 않음(읽기만) |

## 도구 (`router/agentPlace.go`)
- `list_terminals`에 자리 칸. `view_desk`(새) = 보는 화면·구역·모든 카드의 종류·이름·자리. 남의 터미널·끝난 터미널은 이름 없이 자리만. 목록에 합치지 않은 까닭 = 부를 때마다 탁자 전체가 딸려 와 토큰이 늘어남
- `place_terminal`(새)·`open_terminal` = `beside`+`side` / `in_view` / `x`·`y` 중 하나 + `width`·`height`
- beside = 그 방향으로 32 띄우고 막히면 더 멀리(`board.PlaceSide`). in_view = 화면 안에서 가운데에 가장 가까운 빈자리(`board.PlaceIn`), 없으면 거절. 좌표 = 겹쳐도 놓고 겹친 번호를 알림 + 맨 앞으로
- 맞춘 카드를 옮기면 사람이 옮길 때처럼 풀리고 맞추기 전 크기(`freeSize`, `placeAt`과 같이 씀)
- 열면서 자리를 못 잡으면 터미널은 남기고 이유를 같이 알림

## 보는 화면
- `TAB:CAMERA {hash, x, y, w, h, zoom, vw, vh, idle}`(브라우저 -> 서버, `feature/desk/viewReport.ts`): 카메라·창 크기가 멈춘 뒤 0.3초, 다시 붙었을 때, 3초 넘게 만에 만졌을 때. 아래 알약 띠(40px)는 뺀 영역
- 탭 등록부 메모리에만(`browserTab.camera`). 값에 hash를 같이 실어 탁자를 바꾼 직후의 옛 값을 안 씀. `idle`로 보내는 까닭 = 재연결 때 안 만진 탭이 최근으로 오르지 않게

## 어기면 안 되는 것
- 순서 의존: 탁자 행 -> 카드 행 잠금, 권한 판정은 잠근 뒤 다시(`agentPut`)
- 구역 판정은 `zoneOf` 결과가 카드의 `zone_id`와 같은지로만

- 터미널 카드 행을 지울 때는 `deleteProcCard`로(자식의 부모를 올림). `DeleteCard`를 바로 부르면 FK SET NULL이 `rev`를 안 올려 다른 탭이 모른다

## PL6(연결선) — 사용자 12-30 승인·구현
- 에이전트가 연 터미널 카드의 `parent_id` = 부른 터미널 카드 -> 원래 있던 이음선이 그려짐(프론트·DB 변경 없음). 직접 연 터미널에 일을 맡긴 것·이미 열려 있던 카드에는 선 없음
- `execSpot.agent`면 `spotOnBoard`가 터미널도 부모로 받는다. 탁자 행을 잠근 뒤 그 탁자 카드만 보므로 부른 카드가 닫혔거나 다른 탁자로 갔으면 부모 없음. `Kinds`의 `CanParent`(터미널 = false)는 그대로: 바꾸면 사람이 터미널에서 다른 카드를 여는 길까지 열림
- 터미널 카드는 지우는 길이 따로 셋(`closeProcCard`·`sweepHiddenCard`·자동 삭제 `purgeProcesses`)이고 예전엔 자식을 안 올렸다(터미널이 부모일 수 없었음) -> `deleteProcCard`로 묶음. 탁자를 지울 때 옮겨지는 카드는 부모를 비움(`MoveCardToBoard`, 원래대로)

## 시험에서 나온 것 (PL4 -> 고침)
| 번호(이름) | 문제 | 고친 것 |
|---|---|---|
| PF1(화면 안에 붙여 놓기) | in_view가 간격 0으로 놓아 크기 조절 손잡이가 옆 카드 16px를 덮음 | `PlaceIn` = Gap 띄운 자리 먼저, 없을 때만 붙임 |
| PF2(맞춘 카드에 너비만) | 높이도 맞추기 전 값으로 | 크기만 주면 지금 크기 기준(`sizeOnly`) |
| PF3(열 때 크기만) | 기본 크기로 자리를 잡고 키워 겹침 | `newSize`를 `execSpot.size`로 넘겨 그 크기로 빈자리 찾기 |
| PF4(만짐 3초 간격) | 3초 안의 톡 한 번이 안 알려짐 | 버리지 않고 간격이 찰 때 보냄 |
| PF5(자동 삭제 때 선 끊김) | 끝난 지 7일 된 부른 카드를 FK로 지워 자식의 부모가 null, 신호 없음 | process를 지우기 전에 카드마다 `deleteProcCard`(잠근 뒤 한 장씩 다시 읽음 = 부모·자식이 같이 지워져도 순서 무관) |

## PF6·PF7 (배포 뒤 사용 중에 나옴, 12-30 고침 — 빌드 `261230-termstretch`)
### PF7(화면 밖에서 크기 바뀌면 글자가 늘어남) = 사용자 신고 "글자 크기가 평소보다 큰 느낌"
- 원인: 화면 밖 터미널은 xterm이 그리기 크기 바꿈을 미룸(`RenderService.ts` `_pausedResizeTask`) -> `feature/process/store/termGl.ts` `stretch`가 `term.onResize` 다음 프레임에 **옛 캔버스 폭**(`css.canvas.width`)으로 나눔 -> 가로 배율이 새 칸 수/옛 칸 수만큼 커짐(56->80칸 = 1.5배, 정상 1.05). 다시 보일 때 크기는 맞춰지지만 `restretch`를 부르는 사람이 없어 남음. 화면 밖 10초(`GL_AWAY_MS`)에 WebGL을 떼었다 다시 붙이면 풀림
- 원래 있던 버그(V1(가로 늘림) → `REF-term-webgl-build.md`). 줄·칸 수와 내용은 정상, 보이는 모습만
- **고침**: 그린 폭 = `Math.round(dimensions.css.cell.width * term.cols)`(칸 폭은 칸 수와 무관 = 때를 안 탐). **`css.canvas.width`·화면 요소 폭으로 되돌리지 말 것**. `watcher`는 안 건드림
- 시험: `f3-gl.mjs` `offsize`(배율 100%·175%, 화면 밖에서 키우고·줄이고 10초 안에 보러 감). 옛 코드에서 4건 실패(1.69배·0.65배) -> 고친 뒤 통과. V1(175% 빈 띠)은 `same` 묶음으로 유지 확인

### PF6(AI가 연 터미널의 크기 주인)
- 원인: `agentOpen` 끝의 `resyncSizeOwners` -> `sizeOwnerCandidates`가 **연결된 순서**로 첫 탭을 고름. 탭·기기가 둘이면 보는 화면이 주인이 아님(격리 재현 `owner 0`), 눌러 포커스해도 안 넘어오고 "이 탭 크기로 맞추기" 단추만. 먼저 연결된 탭이 가려져 있으면 크기가 늦거나 안 바뀜(추정: 가려진 탭은 ResizeObserver가 안 돎)
- **고침**: `agentWrite.go` `agentSizeOwner` = `screensOn`(마지막으로 만진 순)에서 `takeSizeOwner`가 되는 첫 화면, 없으면 `resyncSizeOwners`. **열 때만** — `place_terminal`·나중의 만짐은 주인을 안 바꿈
- 시험: `f21-agent.mjs` `owner`(창 둘, "이 탭 크기로 맞추기"를 안 누름). 옛 코드에서 4건 실패 -> 통과. 셸 크기를 잴 때는 잴 때마다 표식을 다르게(앞 줄을 다시 읽어 틀린 실패가 났음)

### PF8(고른 터미널 두 손가락 끊김) = 사용자 신고 "폰에서 확대는 되나 축소가 안됨"
- 원인: 이 폰이 크기 주인이 아니면 터미널 상자 = `overflow: auto` + `touch-action: pan-x`. 사람 손은 둘이 동시에 안 닿음 -> 첫 손가락이 옆으로 약 60ms 먼저 움직이면 브라우저가 가로 스크롤로 가져가 `pointercancel` -> 보드 `takeTwo`가 둘을 못 모음. 안 고른 카드는 `guardDown`이 막아 줘서 괜찮았음. 키보드·기준 배율 걸림과 무관
- **고침**: `TermView.tsx` `touchAction: 'none'` + 가로 쓸기도 `util/touchScroll.ts`가 함(`scrollSide`, 처음 방향으로 고정, 관성, 크기 고정 상자일 때만). **`pan-x`로 되돌리지 말 것**. updater 로그 상자(`runParts.tsx`)는 탁자 밖이라 `pan-x` 그대로
- 시험: `f6-pinch.mjs`(`ONLY=pinch node scripts/check/f6-keyboard.mjs`, `PINCH=out,in,own,side`로 나눠 동시에). 옛 코드에서 10건 실패 -> 통과. 두 손가락 시험은 **첫 손가락을 먼저 움직여야** 이 끊김이 보임(동시에 대면 늘 통과)
- 실기 확인(12-30 밤, `261230-termpinch` 집 서버 배포 뒤): 사용자 폰에서 축소 됨
- 미확인: 실기에서 확대는 되고 축소만 안 된 까닭(재현은 둘 다 끊김)

### PF9(폴더 목록 두 손가락 끊김) = 안 고침, `BACKLOG.md`로(12-30 사용자)
- PF8과 같은 끊김이 폴더 카드의 목록 위에서도 남(12-30 headless: 첫 손가락 60ms 먼저, 세로·비스듬히·가로, 축소·확대 전부 `pointercancel`). 목록은 브라우저가 스크롤(`data-board-scroll` = `pan-x pan-y`)이라 터미널보다 고칠 범위가 큼(장비 디렉토리·모아 보기 등 스크롤 칸 전부, 다른 카드는 안 재 봄). 안 고른 상태로 잰 것도 끊겼으나 그때 정말 안 고른 상태였는지는 미확인. 사용자 신고 아님
- 고칠 곳: `board/view/Board.tsx` 스크롤 칸 CSS + `gesture.ts`. 목록 스크롤을 앱이 직접 맡게 되어 스크롤 느낌이 바뀔 수 있음(그래서 폰에서 불편할 때만)

### 재현 스크립트(`~/.cache/nexus-claude/ct/agent-place/`)
- `repro-gl-stretch-gen.py`(PF7)·`repro-size-owner-gen.py`(PF6): `apps/frontend-react/scripts/check`에서 실행하면 `f21-agent.mjs`를 바탕으로 `tmp-size.mjs`를 만듦(PF7은 브라우저 인자에 `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader` 추가 필요, 설정 `termGl: 'on'`). `ONLY=near,away`(PF7)·`ONLY=one,hid`(PF6) + `F4_DB`·`SUPERVISOR_PORT`·`WEB_PORT`를 따로. 끝나면 `tmp-size.mjs`를 지움. 약 30초
- `built-web-login.mjs` = 빌드된 `web/`의 로그인 화면 확인(폴더 이름만 바꿔 씀) · 시험은 포트·DB를 나눠 동시에(단 `f21` 두 벌은 스크린샷 폴더가 겹쳐 `ONLY`로 나눠야 함)

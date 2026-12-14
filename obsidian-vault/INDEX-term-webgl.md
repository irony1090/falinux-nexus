# INDEX — LT(터미널 지연 원인 파악) · H2(터미널 WebGL 그리기) (마감 12-14, 배포 12-11 밤 test3·집 서버)

> 세션 시작 시 읽지 않는다. 이 파트의 REF가 필요할 때 여기서 고른다. → `MEMORY.md` · `HISTORY.md` · `CURRENT.md`

## 파트 요약
LT = 터미널 지연 원인 측정(구간별·사용자 성능 기록) → 원인 = xterm DOM 그리기가 탭 메인 스레드를 채움. H2 = 터미널을 WebGL로 그리기 + 칸 수는 DOM 칸 폭 + 설정 "터미널 그리기"(바쁠 때 탭 CPU 61~63% -> 24%). `feat/term-webgl`, test3·집 서버 배포 12-11 밤. 사용자 마감 확인 12-14 밤("예전과 비교하면 정말 다른 프로그램같을 정도", "H2 마감해줘").

## REF / history
| 묶음 | REF | history |
|---|---|---|
| LT 1차 측정·고칠 후보 | `REF-term-latency.md` | `history/term-latency.md` |
| LT 2차 측정(원인 확정) | `REF-term-latency-trace.md` | `history/term-latency-trace.md` |
| H2 설계(W-F·W-D) | `REF-term-webgl.md` | `history/term-webgl.md` |
| H2 구현·시험·성능 전후(G0~G7) | `REF-term-webgl-build.md` | `history/term-webgl-build.md` |

## 남은 것 (BACKLOG)
- H1(포커스 없는 터미널 그리기 묶기) · 폰 WebGL 기본값 · 한글 조합 위치 재기 — 모두 `BACKLOG.md`에 그대로(H2 뒤에도 느리면)

## 이 파트에만 해당하는 결정
- 없음 — 터미널 그리기 코드를 다시 건드릴 때 지킬 것(아래 원문)은 MEMORY "불변(H2)" 한 줄 포인터로 남김

## 옮긴 줄 원문
- MEMORY: - **진행 중 파트**: LT·H2(터미널 지연 -> WebGL 그리기, 12-11~, 사용자 며칠 써 봄) `REF-term-latency.md`·`REF-term-latency-trace.md`·`REF-term-webgl.md`·`REF-term-webgl-build.md`(history 짝 = `HISTORY.md` "진행 중") / 폰 정지 깜빡임·발열 조사 → `REF-rest-flicker.md` / 마감 파트 = `HISTORY.md` "마감 파트"(REF가 필요하면 INDEX부터)
- HISTORY "진행 중":
- LT(터미널 지연 원인 파악, 12-11~): 구간별 측정·결론(브라우저 그리기)·고칠 후보 → `history/term-latency.md` ↔ `REF-term-latency.md`
  - 2차 측정(사용자 작업 관리자·성능 기록 2개·기록기·WebGL 실험, 원인 확정) → `history/term-latency-trace.md` ↔ `REF-term-latency-trace.md`
  - H2(터미널 WebGL 그리기) 설계: 확인한 사실 W-F1~W-F8·정할 것 W-D1~W-D7 → `history/term-webgl.md` ↔ `REF-term-webgl.md`
  - H2 구현·시험·성능 전후(G0~G7, `feat/term-webgl`) → `history/term-webgl-build.md` ↔ `REF-term-webgl-build.md`
- CURRENT 하던 일: | H2(터미널 WebGL 그리기) | 터미널을 WebGL로 + 칸 수는 DOM 칸 폭 + 설정 "터미널 그리기"(측정: 바쁠 때 탭 CPU 61~63% -> 24%) | **끝: test3·집 서버 배포(12-11 밤)**. 사용자가 며칠 써 봄(Q11) · H1은 그 뒤 | `REF-term-webgl.md` ↔ `history/term-webgl.md` · `REF-term-webgl-build.md` |
- CURRENT 열린 질문: | Q11(H2 마감) | (12-14 답: "조금만 더, 체감은 정말 좋아짐" — 열어 둠, 며칠 뒤 다시) "회사에서 스크롤·에코 시험은 어땠나요? H2를 마감할까요?" | 느리면 H1 계획, 괜찮으면 H2 마감·INDEX 접기(MEMORY 10k 넘음 해소) | 결과 듣고 정함 | `REF-term-webgl.md` · `BACKLOG.md` H1 |
- CURRENT 어기면 안 되는 것:
  - H2(터미널 WebGL 그리기): 칸 수는 렌더러와 무관하게 글자 폭 그대로(W-D2 — WebGL 칸 폭으로 세면 폰·DOM 보는 쪽이 넘침) · WebGL 화면 가로 늘림(V1)은 크기 알림의 **다음 프레임**에 렌더러 폭으로 계산(`termGl.ts` `restretch` — 바로 읽으면 옛 칸 수 폭), 마우스는 `scaleMouse` 가로·세로 따로 · headless 기본(SwiftShader)은 DOM으로 남겨 기존 e2e가 그대로 돌게(W-D4, `failIfMajorPerformanceCaveat`로는 못 거름) · 터치 기기도 자동 = 켬(12-11 밤 바꿈, 사용자 확인) · 뗄 때·터미널 없앨 때 WebGL 컨텍스트를 직접 놓음(애드온 dispose는 안 놓음 — 순서 = dispose 다음, `termGl.ts` 머리 주석) · 보드 좌표 층에 will-change 추가 금지는 그대로 → `REF-term-webgl.md`

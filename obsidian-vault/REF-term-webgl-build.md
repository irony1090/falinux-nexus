# REF — H2(터미널 WebGL 그리기) 구현·시험 기록 (12-11 17시~, 브랜치 `feat/term-webgl`)

> → 이력 `history/term-webgl-build.md` · 설계(W-F·W-D·계획 G0~G7) `REF-term-webgl.md` · 왜 하는지 `REF-term-latency.md` · 진행 `CURRENT.md`

## 구현 (12-11 17:0x~17:35)
- G0(그리기 묶음 분리) 코드: 새 `store/termScreen.ts`(`createScreen(onOpen)` -> `TermScreen` = `term`·`fit`·`mount`·`unmount`·`isOn`·`fitSize`·`resize`·`focus`·`dispose`, 글꼴 `termFontReady`) · 새 `util/xtermDom.ts`(`termBoxOf`·`screenEl` = xterm 클래스 이름을 아는 곳 하나) · `term.store.ts`는 버퍼·입력 쪽만(`handles` 값 = `TermScreen`, `attach`·`detach` 없어짐, open 직후 할 일은 `createScreen`의 `onOpen`으로: 한글 조합 막기 -> 클립보드 순서 그대로) · `TermView`는 `handleOf(uid).mount/unmount/isOn/fitSize/resize`. 안 옮긴 것: 업데이트 로그 터미널(`feature/updater/hook/useUpdLog.ts`, 따로 만든 xterm — 글꼴 12·스크롤백 5000, WebGL 대상 아님)
- 시험에 준 약속 P1~P8 = `~/.cache/nexus-claude/ct/g3-test-instructions.md`(설정 키 `nexus.user.settings.termGl` · `.xterm[data-term-gl]` · `__term.handleOf(uid).usesGl()` · `__term.gl()` · 최대 8 · 화면 밖 10초 · 잃음 30초 뒤 한 번)
- xterm 내부 확인: DOM 칸 폭 = `round(글자폭 x cols) / cols`(`DomRenderer._updateDimensions`, dpr은 약분됨) · WebGL = `floor(글자폭 x dpr) / dpr` · 높이는 둘 다 `floor(ceil(글자높이 x dpr) x lineHeight)` -> G1은 `_charSizeService` 값으로 DOM 식을 그대로 계산 · WebGL 애드온은 컨텍스트를 잃으면 3초 기다린 뒤 `onContextLoss` · 애드온 dispose = DOM 렌더러를 새로 만들어 붙임
- G0 시험(12-11 17:3x, Sonnet high 칸): typecheck · vitest 518/518 · `f3-term` 222/223(건너뜀 1 = 원래 범위 밖) · `f3-layers`(진단용, 19분, 오류 0 — 통과/실패가 없는 스크립트라 G4 회귀에서는 뺌)
- G1(칸 수 계산) 코드: 새 `util/termFit.ts`(`fitCells` = DOM으로 그린 화면 폭 `round(글자폭 x cols)`이 상자를 안 넘는 **가장 큰** 칸 수 — FitAddon처럼 지금 칸 수에 기대지 않아 한 번에 정해짐. FitAddon식(`floor(상자 / (round(글자폭 x 지금cols) / 지금cols))`)은 지금 칸 수가 작으면 한 칸 덜 나옴(cols 2 -> 81)이라 버림) + `termFit.test.ts` · `termScreen.ts`의 `measure`가 상자·여백·스크롤 막대(14)는 FitAddon과 같게 읽고 글자 크기는 `_core._charSizeService`(없으면 경고 한 번 + 못 맞춤) · `fit.proposeDimensions`는 시험용 별칭으로 남김(`@xterm/addon-fit`는 이제 업데이트 로그 터미널만 씀)
- G2(WebGL 붙이기·고르기) 코드: 새 `util/termGlPick.ts`(순수: `glAllowed`·`isSoftGl`·`pickGl`, 상수 `GL_MAX` 8·`GL_AWAY_MS` 10초·`GL_RETRY_MS` 30초·`GL_SWAP_MS` 10초) + 시험 · 새 `store/termGl.ts`(`trackGl(term)`을 `termScreen.mount`가 open 직후 부름 -> IntersectionObserver로 보임 · `onWriteParsed`로 마지막 출력 때 · 입력창 focus · 설정 store 구독 -> `evaluate`가 `pickGl` 결과대로 뗌 먼저·붙임 나중 · 애드온은 동적 import · `.xterm[data-term-gl]` 표시 · `usesGl`·`glInfo`) · 설정 `termGl`(`settings.util.ts` `SPECS`, 화면은 "이 브라우저에서만"에만 "터미널 그리기" 자동/켬/끔) · `package.json` `@xterm/addon-webgl ^0.19.0`
  - **찾은 것(틀리면 깨짐)**: 애드온 dispose는 WebGL 컨텍스트를 놓지 않음(`WebglRenderer`가 캔버스만 떼어 냄, 캔버스가 메모리에서 치워질 때까지 남음) -> 화면 밖·안을 오가면 탭 한도에 닿아 브라우저가 쓰는 중인 것을 잃게 함 -> `drop`이 dispose **다음에** `WEBGL_lose_context.loseContext()`(먼저 놓으면 애드온이 "잃음"으로 받아 3초 뒤 알림)
  - 터치 기기 `auto`에서는 확인용 컨텍스트도 만들지 않음 · 자리 바꿈 규칙: 쓰던 것은 그대로, 자리가 차면 화면 밖 것 -> (포커스한 터미널이면) 가장 조용한 것 -> (그 밖) 10초 넘게 더 조용한 것만
  - 메인 빠른 확인(`~/.cache/nexus-claude/ct/smoke/gl-smoke.mjs`, 하드웨어 GL headless): auto = WebGL 82x25 칸폭 8.000 화면 656 / off = DOM 82x25 칸폭 8.402 화면 689 / `loseContext` 4.5초 뒤 DOM 복귀 · 스크린샷 글자 정상
- G7(H4a 축소 지도) 코드(Sonnet xhigh 하위 에이전트, 메인이 diff 검토): `CameraTools.tsx` `MapCards`(`memo`, 카드 표시를 보드 좌표 그대로) + 묶음 요소 하나에 `transform: translate(ox - x1*k, oy - y1*k) scale(k)` · 둥글기는 묶음의 `--mr`(= 1.5px / k를 5% 단위로 묶은 값) · 등록 위치 표시·보이는 영역 사각형은 그대로 · 시험 스크립트는 `[data-minimap]` 바깥 상자만 읽어 영향 없음(에이전트 확인)
- 시험 시작(17:35): 칸 `g3`가 `f3-gl` 전체 -> G4 회귀. 바뀐 점 메모 = `~/.cache/nexus-claude/ct/g2-notes.md`

## 시험 결과 (12-11 17:35~18:32, 칸 `g3` Sonnet xhigh)
| 시험 | 결과 |
|---|---|
| G3 새 e2e `scripts/check/f3-gl.mjs`(1138줄, 묶음 `pick`·`same`·`set`·`max`·`away`·`lost`·`keep`·`error`) | **265/265**(첫 실행 8건 실패는 스크립트 탓: Playwright 배율 흉내에서 캔버스가 CSS 크기로 잡힘 -> 실제 배율로 띄움 · 포커스 250ms 뒤 카드를 화면 안으로 데려오는 기존 동작이 끌기를 덮음 -> 600ms 기다림) |
| typecheck · vitest | 통과 · 49파일 534개 |
| `f3-term` | 222/223(건너뜀 1) |
| `f3-tagfix` | 71/73 — **C5 2건 = 낡은 시험**(아래 T-G4a) |
| `f6-cardtouch` · `f12-boards` · `f11-spots` | 576/576 · 113/113 · 410/410 |
| `OWN=1 f6-gesture` | 314/316(GB3 알려진 것 + I1 흔들림, I 묶음만 다시 37/37) |
| `f7-admin` `ONLY=settings` | 123 통과·건너뜀 2 |
- (약속 밖)인데 통과: 다른 탭도 설정을 따름 · 보는 창을 열고 닫아도 주인 창 WebGL 유지 · 10초 안에 돌아오면 캔버스를 새로 안 만듦 · "Too many active WebGL contexts" 경고 없음(옆에서 24번 열고 닫아도)
- (시험 못 함): P5의 "최근 출력 우선" 순서는 단위 시험만 · 한글 조합은 CDP 흉내만(실제 IME·실기기 터치는 사용자 확인 G6)

## 시험에서 나와 고친 것 (12-11 18:4x 보고 -> 19:0x 사용자 "고쳐줘", Fable 직접)
| 번호(이름) | 내용 | 고칠 곳 |
|---|---|---|
| T-G4a(낡은 시험 `f3-tagfix` C5) | G7이 카드 표시를 묶음 요소 아래로 옮겼는데 시험이 `[data-minimap]`의 바로 아래 자식을 읽음 -> "카드 박스 못 찾음". 선택자만 바꾼 사본은 4/4, 보이는 영역 사각형은 계산값과 0.1px까지 같음 | `f3-tagfix.mjs:333` `[...box.children]` -> `[...box.firstElementChild.children, ...[...box.children].slice(1)]` |
| T-G3a(터미널을 없앨 때 컨텍스트를 직접 안 놓음) | `trackGl`의 untrack은 애드온을 놓기만 하고 `term.dispose`에 맡김 -> 컨텍스트는 캔버스가 치워질 때까지 남음. 재현 안 됨(24번 열고 닫아도 잃음·경고 없음) | `store/termGl.ts` untrack에서 `drop(e)` 먼저 |
- 고친 내용(19:0x): T-G4a = `f3-tagfix.mjs` 축소 지도 자식 읽기를 "첫 자식(카드 묶음)의 자식 + 나머지 바로 아래 자식"으로 · T-G3a = `termGl.ts` untrack이 WebGL 캔버스를 기억했다가 **마이크로태스크에서**(= 바로 이어지는 `term.dispose` 뒤) 컨텍스트를 놓음(untrack 안에서 애드온을 떼면 없어질 터미널에 DOM 렌더러를 새로 만들게 돼서 이 방식)
- 다시 시험(19:04~19:07, 메인 직접): typecheck · vitest 534 · `ONLY=C5 f3-tagfix` 4/4 · `ONLY=away,lost,keep f3-gl` 94/94

## 성능 전후 (G5, 12-11 18:33, `lt-pan.mjs` `GPU=1 PREVIEW=1 TRACE=0 SEC=5`, 터미널 4개·색 있는 부하, 2회)
| 단계 | 전(`dist-lt` = dev 8b3bb15) renderer | 후(`dist-h2` = 이 브랜치) renderer |
|---|---|---|
| 쉼 | 2% | 2% |
| 쉼 + 끌기 | 17% | 16% |
| 바쁨 | 61~63% | 24% |
| 바쁨 + 끌기 | 66~68% | 30% |
| 바쁨 + 타자 | 63~64% | 24~25% |
- keydown -> 다음 그림: 전 중앙 24·최대 32~40ms / 후 중앙 16·최대 16ms · 25ms 넘는 프레임: 후 0건(L12 첫 회의 흔들림은 다시 안 나옴) · GPU 프로세스 9~12%로 같음
- 쉼 + 끌기는 그대로(17 -> 16%): 이 측정은 카드 4개라 G7(축소 지도) 효과가 안 드러남 — 카드가 많은 사용자 탁자에서 봐야 함
- 빌드: 애드온은 따로 나뉜 조각 `addon-webgl-*.js` 113KB(쓸 때만 받음)

## 성능 전후 — 무거운 부하에서 (12-11 20:5x, 사용자 밖에서 부탁 "네가 측정좀 해줄수있어?")
- 부하 = vitest 반복 2줄(측정 도구가 시험 포트 5051을 써서 e2e 부하는 끄고 바꿈), 부하 평균 17~30(사용자 기록 때 11보다 무거움). 같은 `lt-pan.mjs` 설정, 2회
| 단계 | 전 renderer | 후 renderer | 끌기 이동 처리(5초) 전 -> 후 |
|---|---|---|---|
| 쉼 | 4~5% | 3~5% | |
| 쉼 + 끌기 | 28~32% | 25~30% | 89~98 -> 89~106 |
| 바쁨 | 98~102% | 55~61% | |
| 바쁨 + 끌기 | 92~95% | 50~65% | **20~23 -> 78~103** |
| 바쁨 + 타자 | 88~91% | 44~58% | |
- keydown -> 다음 그림: 전 중앙 32·p90 88·최대 96~128ms / 후 중앙 16~32·p90 32~72·최대 40~160ms(2회째에 한 번 튐)
- 읽기: 전은 바쁠 때 탭 메인 스레드가 꽉 차(약 100%) 끌기 이벤트를 5초에 20번 남짓만 처리(카메라가 거의 안 따라옴) — 사용자 증상 "카메라 이동도 엄청 느려짐"과 같은 꼴. 후는 여유가 남아 끌기가 4배 넘게 처리됨. GPU 프로세스는 13~24% -> 22~37%로 늘어남(그리기를 GPU로 옮긴 몫)

## 사용자 확인 G6 (12-11 21시쯤)
- 사용자 "켜져있는게 좋은것같아 모바일쪽에서도 깜빡임도 없는것같구" = PC WebGL 좋음 + 폰도 설정 "켬"으로 써 보니 깜빡임 없음
- 답(21시): "그래 머지하고 설정은 바꿀수있도록 계속 냅둬줘 며칠 써보게" -> `glAllowed(mode, gl)`에서 터치 기기 조건 뺌(auto = 하드웨어 GL이면 켬), 설정 안내 글 고침, `f3-gl` pick 폰 auto 기대 = WebGL · 보는 폰 장면은 `off`로(DOM 보는 쪽 안 넘침을 계속 보려고) -> `ONLY=pick,same` 127/127 -> 커밋 `d048fbf`(feat/term-webgl) -> dev 머지
- (옛 물음 Q-W6) 폰 기본값도 켬으로 바꿀지(W-D1 바꾸기 — `glAllowed`의 auto에서 터치 기기 조건을 뺌, 소프트웨어 GL 가려내기는 그대로) · 발열은 더 써 봐야 앎 · 그다음 커밋·dev 머지
- 사용자 물음(21시) "gpu말고도 포커스외 터미널은 좀 지연처리 같은것도 한거지?" -> **안 했음**: H1(포커스 없는 터미널 그리기 묶기)은 BACKLOG(H2 효과를 본 뒤에도 느리면). H2에 든 것 = 그리기를 GPU로 + 화면 밖은 xterm이 원래 안 그림 + 축소 지도. 할지 물음(Q-W7)

## V1(가로 늘림, 12-12) — 오른쪽 빈 띠 없앰 (브랜치 `feat/term-gl-stretch`)
- 신고: 사용자 서피스 프로(Windows 배율 175%)에서 터미널 오른쪽이 빔, 폰·다른 PC는 꽉 참, 설정 "터미널 그리기 = 끔"이면 꽉 참 -> W-F1(WebGL 칸 폭 내림 8.402 -> 8.0)이 W-D2(칸 수 = DOM 폭)와 만나 생기는 약 5% 띠(설계 때 받아들인 것)
- 고친 것: `termGl.ts` `stretch`(WebGL일 때 `.xterm-screen`에 `scaleX(domWidth(cols) / 렌더러 css.canvas.width)`, 원점 왼쪽 위, 뗄 때 풂) — 계산 시점 = 붙인 뒤·`term.onResize`·`_renderService.onDimensionsChange`의 **다음 프레임**(`restretch`). 재발 방지: 크기 알림이 렌더러가 폭을 다시 계산하기 전에 와서 그때 읽으면 옛 칸 수(80칸 640px) 기준으로 1.077배 넘쳤음, 화면 요소 style 폭도 같은 이유로 안 읽음 · `scaleMouse.ts` 가로·세로 비율 따로(늘림은 가로만) · 한글 조합 상자(`.xterm-helpers`)는 화면 안이라 같이 늘어남(xterm `CoreBrowserTerminal` 구조 확인)
- 시험: typecheck · vitest 534 · 빠른 확인 `~/.cache/nexus-claude/ct/smoke/stretch-smoke.mjs`(하드웨어 GL + 실제 배율 1.75 — Playwright 배율 흉내 말고 `--force-device-scale-factor` + `viewport: null`): WebGL 보이는 폭 689 = DOM 689, `scaleX(1.0503)`, 오른쪽 끝 단어 더블클릭 = 그 단어 · `f3-term` scale·drag·copy·wheel 66/66 · `f3-gl` 전체 261/265 -> 실패 4 = 빈 띠를 기대하던 옛 항목(`:513`·`:515`) -> 사용자 "고쳐줘" -> 보이는 폭 = DOM ±1·늘림 걸림 / 그리는 칸 폭(렌더러 내부) = 8.0으로 바꿈 -> `ONLY=same` 80/80
- 사용자 확인(test1): "잘맞는다. 폰에서도 괜찮고 서피스도 괜찮"(12-12)
- **12-30 고침(PF7)**: 화면 밖에서 칸 수가 바뀌면 늘림이 옛 폭으로 계산돼 글자가 커 보였음 -> 그린 폭을 칸 폭 x 칸 수로 계산 → `REF-agent-place.md` "PF7"

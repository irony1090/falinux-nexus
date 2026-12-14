# REF — H2(터미널 WebGL 그리기) 설계 (12-11~, W-D1~W-D7 사용자 확인 12-11 17:2x)

> → 이력 `history/term-webgl.md` · 왜 하는지 `REF-term-latency.md` "결론" · 실험 숫자 `REF-term-latency-trace.md` L12 · 구현·시험 기록 `REF-term-webgl-build.md` · 진행 `CURRENT.md` · 지킬 옛 규칙 `REF-rest-flicker.md`(층 will-change는 기기로만) · `REF-term-font.md`(칸 크기) · `REF-react-rework-board.md` R1(배율과 xterm)

## 설계 전에 확인한 사실 (12-11 17시, Fable)
| 번호(이름) | 사실 | 근거 |
|---|---|---|
| W-F1(칸 폭이 다름) | WebGL 렌더러는 글자 폭을 기기 px로 **내림**(`floor(글자폭 x dpr)`), DOM은 그대로. Cousine 14px = 8.402px -> WebGL은 dpr 1·1.25·1.5·2에서 8.000px, 2.625에서 8.381, 3에서 8.333. **같은 상자(710px)에서 DOM 82칸 · WebGL 87칸**(dpr 1~2). 높이는 둘 다 16px로 같음 | xterm `DomRenderer.ts` 116행 · addon `WebglRenderer.ts` 566행 · 측정 `~/.cache/nexus-claude/ct/smoke/lt-cols.mjs` |
| W-F2(섞이면 넘침) | 크기 주인이 WebGL(87칸)이고 보는 쪽이 DOM이면 87 x 8.402 = 731px > 상자 710 -> 가로로 넘침(폰·대체 그리기). 반대면 오른쪽에 빈 띠 | W-F1에서 계산 |
| W-F3(소프트웨어 GL 가려내기) | headless 기본 크롬 = SwiftShader. `failIfMajorPerformanceCaveat`로는 **안 걸러짐**(true로 나옴) -> `WEBGL_debug_renderer_info`의 이름에 SwiftShader·llvmpipe가 있는지로 가려야 함 | `scratchpad/glcheck*.mjs` |
| W-F4(headless에서 실제 GPU) | `--enable-gpu --ignore-gpu-blocklist --use-angle=vulkan --enable-features=Vulkan` = Intel Arc로 WebGL(이 PC). `--use-angle=gl`은 webgl2 없음 | 같은 스크립트 |
| W-F5(DOM 줄에 기대는 시험) | `xterm-rows`를 읽는 시험 = `f3-term`(7곳)·`f3-layers`·`f12-boards`·`f7-updater`. W-F3대로 headless 기본은 DOM으로 남으므로 그대로 통과해야 함 | grep |
| W-F6(화면 밖은 이미 안 그림) | xterm이 화면 밖 터미널 그리기를 멈춤(L12) -> WebGL을 붙일 대상 = 화면에 보이는 터미널 | `REF-term-latency-trace.md` L12 |
| W-F7(붙이는 자리) | `term.store.ts` `attach`의 `term.open(el)` 뒤(애드온은 open 뒤에만). 끄는 동안 사본으로 xterm 요소를 옮겨 붙여도(`mounts`) 캔버스·컨텍스트는 그대로 따라감(실험 빌드에서 깨짐 없음, 시험으로 확인할 것) | 코드 |
| W-F8(컨텍스트 수) | 크롬은 탭당 WebGL 컨텍스트 약 16개, 넘으면 가장 오래된 것을 잃음(`onContextLoss`). 애드온을 dispose하면 xterm이 DOM 렌더러로 돌아감 | xterm 문서 |

## 정한 것 (12-11 17:2x 사용자 "그렇게하자" — W-D1만 아래처럼 바꿈, 나머지 제안대로)
| 번호(이름) | 제안 | 이유 · 버린 안 |
|---|---|---|
| W-D1(기본 = PC만, 폰은 스위치로) — **12-11 21시 바꿈: 폰도 자동 = 켬**(사용자 폰에서 켜 보고 "깜빡임도 없는것같구", 설정 스위치는 며칠 써 보게 그대로 둠) | 기본값: PC = WebGL, 터치 기기(coarse) = DOM. **폰은 W-D5 스위치 `on`으로 켜서 사용자가 직접 써 봄** -> 깜빡임 없고 발열이 줄면 그때 폰 기본값도 바꿈 | 사용자 "폰쪽도 하면 좋은게 아닌거구나?" -> 폰도 효과 기대(12-08 발열 원인이 같은 DOM 그리기)지만 폰 깜빡임은 사용자 손으로만 확인됨 + 고친 이력 4번 + 폰 WebGL 한도·GPU 메모리가 작음 -> 순서만 뒤로 |
| W-D2(칸 수는 DOM 칸 폭으로) | 크기 주인의 칸 수 계산을 렌더러와 무관하게 "글자 폭 그대로(8.402)"로 -> 어느 기기·렌더러든 칸 수가 같고 WebGL 쪽만 오른쪽에 빈 띠(dpr 1에서 약 5%) | W-F2 넘침을 없앰. 버림: 글꼴 15px(9.0px로 dpr 1·2만 맞고 1.25·1.5는 안 맞음, 모든 사용자 칸 수가 바뀜) · letterSpacing(정수 px만 됨) |
| W-D2a(빈 띠 없앰, 12-12) | 사용자 신고(서피스 175%: 터미널 오른쪽이 빔, "끔"이면 꽉 참) -> **V1(가로 늘림)**: WebGL일 때만 `.xterm-screen`을 `scaleX(DOM 폭 / 그려진 폭)`로 늘림(배율은 따로 안 봄, 빈 띠 없으면 1). 칸 수(W-D2)는 그대로 · 마우스는 `scaleMouse` 가로·세로 따로 · 사용자 확인 "서피스·폰 괜찮" → `REF-term-webgl-build.md` "V1" | 버림: 가운데 정렬(빈 공간 그대로) · 그대로 두기 |
| W-D3(누구에게 붙이나) | 화면에 보이는 터미널에만, 최대 8개(포커스·최근 출력 순). 화면 밖으로 나가 10초 지나면 떼서 DOM으로 | W-F8 한도(16)의 절반 = 끄는 사본·여유. 버림: 처음 8개 고정(뒤에 연 터미널이 계속 DOM) |
| W-D4(못 쓰면 DOM) | 소프트웨어 GL(W-F3)·컨텍스트 잃음·애드온 실패 = 그 터미널은 DOM으로(잃음은 30초 뒤 한 번 다시 시도) | headless 시험이 지금대로 DOM(W-F5) · GPU 없는 PC 보호 |
| W-D5(끄고 켜는 스위치) | 설정 화면 없이 `localStorage` 값 하나(`off` = 항상 DOM, `on` = 가려내기 무시·시험용) | 문제 생기면 바로 끌 수 있게 · WebGL 시험은 W-F4 옵션 + `on` |
| W-D5a(설정 항목으로 바꾸는 안, 12-11 16:5x 제안 — 답 없이 다음 지시가 와서 **이대로 구현, 다르면 말해 달라고 알림**) | 사용자 "모바일에선 토글로 켜고 끌 수도 있는거지?" -> 지금 W-D5는 숨은 `localStorage` 값이라 폰에서는 바꿀 방법이 없음(개발자 도구 없음). 제안 = 설정 화면 항목 "터미널 그리기" 자동/켬/끔, `settings.util.ts` `SPECS`에 추가, **"이 브라우저에서만" 겹에만** 저장(기기마다 달라야 함), 바꾸면 새로 고침 없이 바로 적용(G2의 붙임·뗌 그대로 씀) | 버림 후보: URL `?gl=on`으로 값 쓰기(폰에서 주소 고치기 번거로움) |
| W-D5b(설정 스위치 유지, 12-14 확정) | 사용자가 며칠 써 본 뒤 "남겨두자" — 설정 "터미널 그리기"(자동/켬/끔)를 계속 둔다. 근거 = 어떤 기기에서 WebGL이 이상하면 사용자가 끌 유일한 길 | 버림: H2 마감 때 스위치 없애기 |
| W-D6(배율 품질) | 캔버스를 CSS 배율로 늘리거나 줄임(다시 그리지 않음) — 100% 밖에서는 DOM보다 조금 덜 선명할 수 있음. 사용자가 미리보기 빌드로 직접 보고 정함 | 버림: 배율마다 캔버스 해상도 바꾸기(xterm이 dpr을 창에서만 읽음, 배율 걸음마다 다시 그리면 옛 확대 깜빡임과 같은 꼴) |
| W-D7(묶음 내려받기) | 애드온은 쓸 때만 내려받음(동적 import) | 폰은 안 받음 |

## 시험 계획 (초안)
- 단위: 누구에게 붙일지 고르는 함수(보임·포커스·최근 출력·한도 8) · 칸 수 계산(W-D2)
- e2e 새 묶음(GPU 옵션 W-F4 + 스위치 `on`): 캔버스가 생김·버퍼 글자 같음 / DOM·WebGL 칸 수 같음(W-D2) / 10개 중 8개만 / 화면 밖 10초 뒤 뗌·돌아오면 다시 / `WEBGL_lose_context`로 잃게 하면 DOM으로 돌아와 글자 그대로 / 끄는 사본에서 그려짐 / 선택·복사 / 한글 조합 / 배율 50%·125% 마우스 자리(`scaleMouse`)
- 회귀(headless 기본 = DOM 그대로): `f3-term`·`f3-layers`·`f3-tagfix`·`f6-cardtouch`·`f6-gesture`·`f12-boards` · vitest · typecheck
- 성능: `lt-pan.mjs`(`GPU=1 PREVIEW=1`) 전후 + 25ms 넘는 프레임(L12 첫 회에 보인 흔들림) 원인 보기

## 구현 계획 (12-11 17:3x 제시, **17:0x 승인: G0 포함 + 빠른 진행안**) — 브랜치 `feat/term-webgl`(dev에서)
| 번호(이름) | 작업 | 난이도 | 모델 · 누가 |
|---|---|---|---|
| G0(그리기 묶음 분리, 12-11 17:0x 승인 "(가) 방향") | 사용자 "현재 렌더링 부분 별도 캡슐화도 필요할듯해" -> 내 해석: `term.store.ts`(470줄)에 섞인 xterm 화면 쪽(글꼴 `TERM_FONT*`·`termFontReady` · `new Terminal` 옵션·`FitAddon` · `attach`·`detach`·`mounts` · `.xterm-screen` 찾기)을 새 모듈 하나로 옮기고, store에는 process 상태·소켓·버퍼 쓰기만 남김. `TermView.layout`·`touchScroll`·`scaleMouse`는 xterm 안쪽 대신 그 모듈 함수만 부름. **동작은 그대로(옮기기만)** -> 그 뒤 G1·G2가 그 모듈 안에 들어감 | 상 — 옮기기만이지만 과거 버그 자리(`mounts` 사본·한글 조합·글꼴) | Fable 직접, 끝나면 `f3-term`·`f3-layers`만 먼저(Sonnet high herdr 칸) |
| G1(칸 수 계산) | 크기 주인의 칸 수를 글자 폭 그대로로 계산(W-D2): 새 `util/termFit.ts` + `TermView.tsx` `layout` + 단위 시험 | 상 — 주인·보는 쪽 모두에 걸림, xterm 안쪽 값(`_charSizeService`) 사용 | Fable 직접 |
| G2(WebGL 붙이기·고르기) | 새 `util/termGl.ts`(가려내기 W-D4·고르기 W-D3·잃음 처리·스위치 W-D5·동적 import W-D7) + `term.store.ts` `attach`·dispose 연결 + `TermView` 보임 감시 + `package.json`(`@xterm/addon-webgl@0.19.0`) + 단위 시험 | 최상 — 붙임·뗌·사본 옮김·잃음의 순서 의존 | Fable 직접 |
| G3(새 e2e) | `scripts/check/f3-gl.mjs`(GPU 옵션 W-F4 + 스위치 `on`) — 시험 계획 절 항목 | 중 — 새 스크립트 | Sonnet xhigh (herdr 칸 새로) |
| G4(회귀) | typecheck · vitest · `f3-term`·`f3-layers`·`f3-tagfix`·`f6-cardtouch`·`f6-gesture`·`f12-boards` | 중 — 있는 시험 실행 | Sonnet high (같은 칸) |
| G5(성능 전후) | `lt-pan.mjs` 전후 + 25ms 넘는 프레임 원인 | 중 | Fable 직접(내 스크립트) |
| G6(사용자 눈 확인) | test1에서 PC(빈 띠 W-D2·선명도 W-D6)·폰(스위치 `on`) | — | 사용자 |
| G7(H4a 축소 지도, 선택) | `CameraTools.tsx` `MiniMap` 묶음 transform + `f11-spots`·`f6-gesture` | 중 | H2 뒤 Opus 직접(모델 전환) |
- 빠른 진행안: G3를 G1·G2와 동시에(먼저 약속 = 상자의 `data-term-gl` 값·스위치 이름·dev 전역 `__term` 칸) · G7을 Sonnet xhigh 하위 에이전트로 동시에(다른 파일) -> 약 40분~1시간 줄어듦, 대가 = 토큰 + 약속이 바뀌면 G3 다시 + G7 결과 내가 검토

## 진행
- 구현·시험·성능 기록(G0~G7, 12-11 17시~) → `REF-term-webgl-build.md`

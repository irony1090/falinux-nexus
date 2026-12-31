# REF — 모바일 가상 키보드·뷰포트 (반복 주제, 프로젝트 무관)

> **다른 프로젝트에서도 같은 문제가 생기므로 프로젝트 고유 내용과 섞지 않는다**(전역 CLAUDE.md "Vault 반복 주제 분리"). 새 프로젝트에선 이 파일 이름 그대로 새로 만들고 아래 지식을 옮겨 쓴다.
> 처음 정리 = Nexus 2026-10-14 파트(모바일 가상 키보드). Nexus 구현 → `REF-mobile-keyboard.md` / 이력 → `history/mobile-viewport.md`(이 주제) · `history/mobile-keyboard.md`(Nexus 측정 경위) / 색인 → `INDEX-mobile-keyboard.md`

## 1. 뷰포트 메타 `interactive-widget` (Android 크롬 계열, iOS는 무시)
| 값 | 키보드가 뜨면 | `position: fixed; bottom: 0` | 쓸 때 |
|---|---|---|---|
| `resizes-visual`(크롬 108+ 기본) | 레이아웃 그대로, visualViewport만 줄어듦 | **키보드 뒤에 가려짐** | 레이아웃을 절대 안 바꾸고 싶을 때. 위치는 `vv.offsetTop + vv.height`로 직접 |
| `resizes-content` | 레이아웃이 키보드 위까지 줄어듦(`innerHeight`·`dvh`·`100%` 모두) | 키보드 바로 위 | **권장**(아래 3의 브라우저 오차가 가장 작음, 웹 터미널들(sessile·term-server)도 이 방식). 레이아웃이 줄어 생기는 재배치는 4로 막음 |
| `overlays-content` | 아무것도 안 줄어듦 | 키보드 뒤 | 가상 키보드 API(`navigator.virtualKeyboard.overlaysContent = true`)와 같은 효과 |

- iOS Safari는 이 메타를 무시: 레이아웃은 그대로, visualViewport만 줄고 **문서를 밀어 올림**(`vv.offsetTop` > 0) -> `bottom: 0`은 키보드 뒤. 위치는 항상 `vv.offsetTop + vv.height`로 잡으면 두 경우 모두 맞음

## 2. 키보드 열림 판정
- "레이아웃 높이 - 보이는 높이"는 resizes-content에선 0이라 못 씀
- **기준 높이 방식**: 키보드가 없을 때의 보이는 높이(`vv.height * vv.scale`, 핀치 확대 제외)를 기억 -> 그보다 120 넘게 줄면 열림, 닫힘일 때마다 기준 갱신
  - 너비가 바뀌면(폴드 펴기·회전) 기준 다시
  - `fullscreenchange` 뒤 약 1초는 기준을 따라감(Edge 전체 화면 끝내기 = 110 줄어듦, 주소창 접힘 = 약 56 — 둘 다 120 미만이지만 여유 확보)
- 실측 키보드 높이(Galaxy Fold 8 접음, dpr 2.6): 약 250 CSS px, 화면 752의 1/3. 120 문턱은 넉넉함

## 3. 브라우저별 실측 (Galaxy Fold 8, 2026-10-14)
| 브라우저 | 키보드 위 끝 계산 | 실제와 차이 |
|---|---|---|
| 크롬(주소창 위, 기본·전체 화면) | `innerHeight - 키보드` | **정확** |
| Edge 태블릿 크기(펼침, 막대 위 고정) | 같음 | 정확 |
| Edge 폰 크기 전체 화면 | 같음 | **약 40 위**(2026-10-20 재측정, 10-14 "정확" 정정) — 레이아웃을 291 줄이는데 키보드는 약 251. 모든 값(vv·inner·dvh/svh/lvh)이 같은 461이라 대체 값 없음 |
| **Edge 폰 크기 기본 화면**(주소창·탐색 줄이 **아래**, 스크롤하면 숨는 막대 111) | resizes-visual = 641 - 250 = 391 | **약 81 위** — 키보드가 뜨면 막대가 얇은 주소 줄(약 28)로 줄어드는데 반영 안 함 |
| 〃 | resizes-content = 레이아웃 442.7 | **약 34 위**(가장 작음) |
| **삼성 인터넷 31(펼침 704, 12-31)** 기본 화면 | 613.7 | **정확**. 키보드 위에 얇은 주소 줄 24가 남고 그것까지 뺌 |
| **〃 전체 화면** | 637.7 | **24 아래(가려짐)** — 주소 줄 24는 전체 화면에서도 남는데 빼지 않음. `vv`·`inner`·`client`·`dvh/svh/lvh` 모두 637.7 |
| 〃 기본 화면 + `overlaysContent = true` | 908.6 - 294(`boundingRect` 높이) = 614.6 | 1 이내로 맞음. `boundingRect`의 x·y는 0으로 옴(높이만 씀). |
| 〃 전체 화면 + 겹치기 | 932.6 - 294 = 638.6 | **약 24 아래(가려짐)** — 겹치기로도 못 구함. 전체 화면에서는 주소 줄 24를 알려 주는 값이 없음 |
| **삼성 인터넷 접음(폭 480, 12-31)** 기본 화면 | 423 | **40 위**(빈 띠, 페이지 밖이라 못 그림) — 접으면 키보드보다 40을 더 줄임(Edge 접음 40과 같은 값) |
| 〃 전체 화면 | 447 | **16 위** — 40을 더 줄이고 주소 줄 24는 안 뺌 = 가려지지 않음. 24 보정은 펼친 폭에만 맞음 |

- 삼성 인터넷 12-31 측정 원본 = `user/samsung-keyboard-1231/`(키보드 스크린샷 4장 + `측정기록.jsonl`). 키보드 없을 때 높이 = 기본 836.6 · 막대 숨음/전체 화면 932.6(차이 96), 잠깐 797.7까지 내려감(932.6과 135 차이 = 120 문턱을 넘음, 이유 미확인). 접은 화면은 안 잼
- Edge 폰 크기 기본 화면에서 **브라우저가 주는 모든 값이 틀림**: visualViewport, 레이아웃(`innerHeight`·고정 요소), 가상 키보드 API `boundingRect`(391+250), CSS `env(keyboard-inset-top)`(391), `svh/dvh/lvh`(641/641/751, 키보드가 떠도 그대로). 안 보이는 100% 요소 + resize 이벤트도 같은 값을 물려받음
- `lvh - 키보드 - 주소 줄(28)`로 맞출 수는 있으나 주소 줄 높이를 짐작해야 하고 크롬(위 주소창)에는 안 맞음 -> 쓰지 않음
- 같은 증상 제보: 삼성 인터넷 "Bottom address bar causing wrong initial visualviewport height?"(Samsung 개발자 포럼, 주소창 아래일 때만, 공식 해결 없음). 크롬 계열 **하단 주소창** 브라우저 공통 문제로 봄
- 사용자 안내: 그런 브라우저에선 전체 화면(Fullscreen API)이면 정확
- **(2026-10-20 정정)** Edge 폰 전체 화면도 약 40 위 -> 위 표 고침. 빈 띠는 페이지 밖이라 페이지가 그릴 수 없음. "전체 화면이면 정확" 안내는 크롬에만 해당. 측정 → Nexus `REF-board-keyboard.md` "판정 결과"

## 4. resizes-content에서 레이아웃 재배치 막기
- 화면 크기로 배치를 정하는 영역(타일·그리드)은 키보드가 열린 동안 **키보드 전 높이(px)로 고정**하고, 바깥 상자에 `overflow: clip`
  - `hidden`이 아니라 `clip`: hidden은 브라우저가 포커스 요소를 보이게 하려고 스크롤할 수 있음. clip은 스크립트·포커스로도 스크롤 안 됨
  - 높이를 `dvh` 그대로 두면 한 프레임이라도 줄어 ResizeObserver -> 터미널 fit -> PTY 크기 변경이 퍼질 수 있음. 상태(px)로 주면 레이아웃이 먼저 줄지 않음
- 가려지는 부분 처리 두 방식:
  - (옛 Nexus) 영역 전체를 `translateY`로 올림(커서 줄 기준). 크기 불변이지만 화면보다 긴 영역은 윗부분이나 커서 아래가 안 보임. 전환 중 측정은 `getComputedStyle(el).transform`의 `m42`로 지금 이동량을 빼서 계산
  - (2026-10-20 Nexus 현행) **포커스된 입력 영역만 `position: fixed`로 띄워** 가로 자리·폭은 두고 높이 = 보이는 영역 위 끝~키 줄 위 끝. 나머지 배치는 그대로(빠진 grid 칸은 빈 채 남음), 터미널은 rows만 바뀜(cols 그대로라 줄바꿈 재계산 없음). 상세 → Nexus `REF-board-keyboard.md` "맞춤 계획"
- 키보드 위 고정 요소(특수 키 줄)는 transform 걸린 요소 **밖**에 둠(transform 안이면 fixed 기준이 그 요소로 바뀜)
- 다른 화면 영향: 다이얼로그는 줄어든 화면 가운데로 다시 정렬, 전체 화면 다이얼로그는 키보드 위까지 줄어 아래 버튼이 보임(resizes-visual보다 나음)

## 5. 키보드 위 버튼 줄
- 버튼은 `pointerdown`에서 `preventDefault` -> 입력 포커스 유지(빠지면 키보드가 닫힘). `<button>` 대신 `div role=button`
- 수정 키(Ctrl·Alt): 탭 = 다음 글자 하나, 누른 채 = 뗄 때 해제 둘 다 지원. 누르는 중 가상 키보드를 치면 `pointercancel`이 올 수 있어 걸린 채 남겨 다음 글자에 적용 — Android(Fold 8, 삼성 키보드)에서 누른 채 c 동작 확인
- 한글 자판 상태 Ctrl + 자모: 두벌식 자리 -> 영문으로 바꿈(ㅊ -> c). 삼성 키보드에서 바로 나감(조합 지연 없음) 확인

## 5-1. 입력 중 목록을 눌러도 키보드 유지 (2026-10-23 Nexus 실기기 확인)
| 문제 | 입력칸 아래 자동완성 목록을 누르면 입력칸이 blur -> 모바일 키보드가 내려감(다시 올라오며 화면이 출렁임) |
|---|---|
| 방법 | 목록 상자에 `@mousedown.prevent`(= `mousedown`에서 `preventDefault`). 터치 뒤 호환 `mousedown`의 기본 동작(포커스 이동)이 막혀 입력칸이 포커스 유지, `click`은 그대로 옴 -> 고른 뒤 바로 다음 글자 입력 |
| 확인 | 사용자 폰 "자동완성을 눌러도 키보드 안 내려가서 좋더라"(Nexus 파트(경로 직접 입력), `PathInput.vue`) |
| 주의 | 목록의 버튼은 `tabindex="-1"`(Tab이 목록으로 안 감). blur로 닫는 입력칸이면 이게 없으면 목록을 누르기도 전에 닫힘 |

## 6. 확인 방법 (헤드리스)
- resizes-visual·iOS 흉내: `addInitScript`로 `window.visualViewport`를 가짜 EventTarget(높이 = 실제 - 키보드)로 바꾸고 `resize` 이벤트 발행
- resizes-content 흉내: `page.setViewportSize`로 창 높이를 키보드만큼 줄임(레이아웃·보이는 영역이 같이 줄어듦)
- 함정: playwright `keyboard.type('B')`(대문자, shiftKey 없는 합성 keydown)는 실기기와 다르게 동작할 수 있음 -> 명령 키는 소문자로
- 헤드리스로 못 보는 것: 실제 키보드 높이, 브라우저 막대 변화(3의 Edge 문제), IME 조합 -> 실기기 사진으로 확인(Nexus는 개발 서버 사진 업로드 도구 사용 → Nexus `REF-photo-upload.md`)

## 7. 확대(핀치·더블탭) 막기 (2026-10-25 Nexus 적용)
| 방법 | 먹는 브라우저 | 비고 |
|---|---|---|
| 줌-1(viewport) `maximum-scale=1, user-scalable=no` | Android 크롬 계열 | iOS Safari는 iOS 10부터 무시(단 입력칸 포커스 자동 확대는 막힘). `interactive-widget`과 같은 content에 같이 씀 |
| 줌-2(전역 touch-action) `html { touch-action: pan-x pan-y }` | 크롬 + iOS Safari 13+ | 하위 `pan-x`·`none`·`manipulation`과 교집합이라 기존 터치 동작 그대로. 스크롤 상자 안에서도 핀치 막힘(크롬 실측) |
| 줌-3(iOS 보강) `document` `gesturestart` -> `preventDefault` | iOS Safari만(gesture 이벤트) | touch-action이 안 먹는 옛 iOS 대비 |
- 크롬 헤드리스 실측(폰 390, `--enable-viewport --enable-pinch --touch-events=enabled` + CDP 두 손가락 `dispatchTouchEvent` 벌리기 -> `visualViewport.scale`): 막기 전 머리 줄 5.00·스크롤 몸통 2.33 / 줌-1만·줌-2만·둘 다 = 전부 1.00
- 함정: `Input.synthesizePinchGesture`는 막기 전에도 1.00이라 판별 불가 — 두 손가락 터치를 직접 보낼 것. iOS는 헤드리스로 못 봄 -> 실기기
- 키보드 판정(2절)의 `vv.scale`은 확대를 막으면 항상 1 — 영향 없음
- Nexus: `index.html`(줌-1) · `styles/global.scss` `html`(줌-2) · `main.ts`(줌-3), master에 바로 커밋 + test3 `web`만 교체

## 8. 스크롤 없는 화면에서 주소창 막대 숨기기 (2026-12-03 실험, Edge 폰 기본 화면·하단 막대 111)
탁자·그리드처럼 문서 스크롤이 없는 화면은 브라우저가 주소창 막대를 숨기지 않는다. 문서를 일부러 길게 만들어 사용자가 내리게 하는 방식(어두운 막 -> 내리면 잠금)을 실험했다. 실험 페이지 원본 = Nexus scratchpad `barlab/index.html`(재부팅 때 사라짐), 결과 사진 = 같은 곳 `barlab-shots/`
| 사실 | 값·근거 |
|---|---|
| 숨으면 | `innerHeight`·`dvh` 641 -> 751(= `lvh`), `clientHeight`·`svh`는 641 그대로. `position: fixed; height: 100dvh` 요소가 751로 꽉 참 |
| 맨 아래 닿기 | 닿아도 막대가 다시 나오지 않음 |
| **숨는 조건** | **사람이 올리기(페이지 위로) -> 잠깐 멈춤 -> 내리기(페이지 아래로)**. 페이지를 연 뒤 내리기만 반복하면 안 숨음. 스크립트 `scrollTo`로 내렸다 올리는 것은 안 쳐 줌. 손짓 속도·문서 길이(160·3000)와는 무관 |
| 다시 나옴 | 키보드를 닫을 때, 사용자가 막대를 불러낼 때 |
| 판정 | "숨었다" = `innerHeight >= lvh`(lvh는 `100lvh` 요소 높이로 잼). 잠금은 이 값으로만 정한다(스크롤 양으로 정하면 안 숨었는데 잠김). 다시 나옴 = 숨은 뒤 `innerHeight < lvh - 40`(입력 포커스 중은 키보드라 뺌) |
| 그 밖 | 막 상태에선 문서 가운데에서 시작해야 올릴 자리가 있음 · 맨 위에서 손가락을 내리면 새로고침 -> `html { overscroll-behavior-y: none }` |
- **결론(Nexus 12-03 사용자)**: 손짓이 까다롭고 키보드를 닫을 때마다 다시 해야 해서 **막 방식은 버리고 전체 화면(Fullscreen API)으로 간다: 화면에 항상 전체 화면 버튼.** 카메라에 맞춰 스크롤을 움직이는 안도 버림(스크립트 스크롤은 사람 손짓으로 안 쳐 줌, 진짜 스크롤로 돌리면 올릴 때마다 막대가 나와 높이가 오감) 전체 화면 + 키보드 = 3의 "Edge 폰 크기 전체 화면 약 40 위"가 이번에도 같게 나옴(탁자 413, 키보드 위 끝 453)
- 막대가 보이는 상태 + 키보드(`resizes-content`): 레이아웃 395, 그 아래 빈 띠 약 30 + 얇은 주소 줄 28, `lvh` 453 = 주소 줄 아래 끝(= 키보드 위 끝)

## 9. 뒤로 버튼 뒤 키보드 다시 뜸 (2026-12-06 Nexus 작업F, Android Edge 실기기 신고)
| 항목 | 내용 |
|---|---|
| 증상 | 터미널 키보드를 **안드로이드 뒤로 버튼**으로 내린 뒤 아래 알약 카메라 단추(켜기·끄기)·배율 칸 -/+를 누르면 키보드가 다시 뜸 |
| 원인 | 뒤로 버튼은 키보드만 내리고 **입력칸 포커스는 남김** + 단추가 포커스를 지킴(`onMouseDown`/`onPointerDown` preventDefault = 입력 중 키보드를 지키려고 넣은 것) -> Chromium(Android)은 편집칸에 포커스가 있는 채 **탭**이 일어나면 키보드를 다시 띄움. 사용자 F5(+/- 확인)로 확정. 카메라 모드 탭(보드가 pointerdown을 막음)도 같은 길 |
| 고침 | 키보드가 **닫힌 채 터치**하면(`pointerType === 'touch'` + 보드 N7 판정 `kbStore.open` false) 터미널에 남은 포커스를 먼저 `blur` — document `pointerdown` capture(보드·단추가 막기 전). Nexus `feature/process/util/kbFocus.ts` `dropsKbFocus` + `kb.store.ts` `watchKb`. 키보드가 열려 있으면 그대로(단추가 포커스를 지킴) |
| 다시 열기 | 터미널을 다시 누르면 xterm이 mousedown에서 `focus()` -> 키보드 열림 |
| 범위 | 터미널(`[data-term-uid]`)만. 다른 입력칸은 blur로 닫히는 것(이름 고치기 등)이 있어 건드리지 않음 |
| 한계 | 블루투스 키보드처럼 화면 키보드 없이 치는 경우 `open`이 false라 단추를 누르면 터미널 포커스가 풀림(다시 누르면 됨) |

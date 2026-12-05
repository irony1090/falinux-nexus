# REF — 터미널 글꼴·글자 크기 고정 (12-05 결정, 구현 전)

> 이력 → `history/term-font.md` / 현재 진행 → `CURRENT.md` / 코드 = `apps/frontend-react/src/feature/process/store/term.store.ts`(`termFontSize`·`createHandle`) · `feature/process/component/TermView.tsx`(크기 주인 `layout`) / 크기 주인 설계 = `INDEX-react-rework.md`에서 새-7(크기 주인)

## 증상 (사용자 신고 12-05)
- 같은 터미널(크기 조절 안 함)을 PC와 폰에서 보면 폰에서만 터미널 안에 스크롤이 생김. 사용자가 앗차 글(`atcha.irony1090.app/t/T-03596nyOVKNx0gp3uIQ87o`)에 PC·폰 스크린샷을 올려 보여 줌
- 스크린샷 비교: 줄이 꺾이는 위치가 같음(= cols·rows 같음). 폰은 오른쪽 창 줄 끝이 잘리고 위 몇 줄이 밀림(= 폰의 글자 한 칸이 더 큼)

## 원인
| 확인한 것 | 내용 |
|---|---|
| 크기 주인 | PC가 자기 글자 칸 크기로 상자에 맞는 칸 수를 PTY에 보냄. 보기만 하는 폰은 그 칸 수로 고정하고 넘치면 상자 안 스크롤(`overflow: auto`) — 설계대로 |
| 글자 크기 | `0.875rem`(html 글자 크기를 따름). 사용자 폰 Edge = 접근성 "기본 확대/축소" 100%뿐 -> 이건 원인 아님 |
| 글꼴 | 지정 없음 = xterm 기본 `courier-new, courier, monospace`. Windows = Courier New, 안드로이드 = 기기 고정폭 -> 칸 폭·높이가 다름(**유력 원인**) |
| 반올림 | xterm 6 DOM 렌더러: 칸 폭 = 글자 폭 x dpr(내림 없음), 높이만 `ceil(h x dpr)` -> 차이 1% 안쪽 |

## 결정 (사용자 "추천대로", 안 가(글꼴·크기 고정))
| 번호(이름) | 정한 것 |
|---|---|
| 안 가(글꼴·크기 고정) | 고름. 안 나(보기만 할 때 맞춰 줄이기)는 안 함 |
| 글자 크기 | **14px 고정**(= 지금 16 x 0.875, PC 화면 그대로). 브라우저 기본 글꼴 크기 설정(PC Chrome 설정 -> 모양 -> 글꼴 크기, 폰 Chrome 접근성 -> 텍스트 크기)은 터미널에 안 먹게 됨 — 페이지 확대·탁자 배율은 그대로 |
| 글꼴 | **Cousine**(Courier New와 치수가 같은 무료 글꼴, 영문만, 수십 KB)을 앱 파일에 내장(CDN 아님 — 집 서버도 외부 연결 없이). 한글은 기기 글꼴로 그리되 두 칸에 맞춰짐 |
| 순서 | 글꼴을 다 받은 뒤(`document.fonts.load`) 칸 크기를 다시 재게(받기 전 재면 옛 글꼴 치수가 남음) |

- 계획: Opus 직접(하~중, 파일 2~3개) / 확인 = Sonnet high(herdr 칸, 같은 칸 수에서 PC 폭·360px 폭 터미널 폭 비교)
- 남는 차이 = dpr 반올림(1% 안쪽) — 끝에 한 칸쯤 스크롤이 남을 수 있음
- 시작 = 카메라 모드(`feat/camera-mode`) 마무리 뒤, **새 브랜치**

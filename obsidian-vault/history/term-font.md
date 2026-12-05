# history — 터미널 글꼴·글자 크기 고정

> REF → `REF-term-font.md` / 현재 진행 → `CURRENT.md`

## 12-05 낮 — 신고·원인·결정
- 사용자: 같은 터미널인데 PC와 폰에서 폰만 터미널 안 스크롤 -> 크롬 탭으로 앗차 글의 스크린샷 두 장을 열어 비교(cols·rows 같음, 폰 칸이 큼)
- 처음엔 글자 크기 설정(`0.875rem`)을 가장 유력으로 봤으나 사용자 폰 Edge 기본 확대 100% 확인 -> 유력 원인 = 글꼴(xterm 기본 글꼴, 기기마다 다름)로 바로잡음
- 안 가(글꼴·크기 고정) / 안 나(보기만 할 때 맞춰 줄이기) / 가+나 중 사용자 안 가. "글자를 키워 쓰던 설정"(브라우저 기본 글꼴 크기)이 뭔지 물어 답함 -> "추천대로"(14px + Cousine 내장 + 글꼴 받은 뒤 다시 재기). 카메라 모드 마무리 뒤 새 브랜치에서

## 12-05 낮 — 구현·시험 (브랜치 `fix/term-font`, Opus 직접)
- 구현 = REF "구현". typecheck·vitest 276. 시험(herdr w7:p4 `f3font`, Sonnet xhigh): f3-term 묶음 `font` 38/38(Cousine 14px·앱 내장·html 글자 크기 무관·PC/폰 흉내 82x25 같은 폭·늦게 받아도 다시 맞춤), 전체 220/1. FAIL = 기존 `owner` 묶음 전제(둘째 탭 html 22px로 칸 수 차이) 깨짐 = 시험 문제
- headless는 원래 증상(Windows·안드로이드 글꼴 차이)을 재현 못 함 -> 사용자가 test1 8011에서 PC·폰 확인: **둘 다 잘 맞음**
- `owner` 묶음 전제 고침(herdr w7:p4 `f3owner`, Sonnet xhigh): owner 16/0, font 38/38 · 사용자 "그렇게 하자, vault 정리와 빌드파일 생성까지" -> 커밋·master `--no-ff` 머지 · 빌드 `261205-camfont`(linux)·`-win`·집 서버 묶음 `home-update/261205-camfont` · 카메라 모드·보드 제스처와 함께 `INDEX-desk-1205.md`로 접음

# history/mobile-viewport — 모바일 가상 키보드·뷰포트 (반복 주제)

> 지식 → `REF-mobile-viewport.md` / Nexus 측정·구현 상세 경위 → `history/mobile-keyboard.md` / 색인 → `INDEX-mobile-keyboard.md`

## 2026-10-14 — 반복 주제로 분리 (Nexus 파트(모바일 가상 키보드) 마감 때)
- 사용자: "가상 키보드 관련 이슈는 별도 색인으로 처리하고 다른 프로젝트에서도 일어날 수 있으니 중요도가 높아" -> 프로젝트와 무관한 지식(뷰포트 메타 3가지, 열림 판정, 브라우저별 실측, 재배치 막기, 버튼 줄, 헤드리스 흉내)을 `REF-mobile-viewport.md`로 분리. 전역 CLAUDE.md "Vault 반복 주제 분리"에 지정 주제로 추가
- 근거 측정은 모두 Galaxy Fold 8(접음·펼침) + 크롬·Edge 사진(user vault `user/vrKeyboard/photo_2026-10-14_*`) — 경위는 `history/mobile-keyboard.md` 2026-10-14(3)~(6)

## 2026-10-20 — Edge 전체 화면 빈 띠 관찰 (조사 중)
- Nexus 헤더·푸터 개편 확인 중 사용자 사진: Edge 폰 전체 화면 + 키보드에서 키 줄과 키보드 사이 빈 띠, 기본 화면도 주소창 위에 빈 띠. 3절 "전체 화면 = 정확"과 어긋남 -> REF 3절에 의문 표시. 측정 도구·판정표 → Nexus `REF-board-keyboard.md` "전체 화면 키보드 가림"

## 2026-10-20 — Edge 폰 전체 화면 재측정: 약 40 위
- Nexus 측정 상자 사진: 전체 화면 키보드 열림 때 vv·inner·dvh/svh/lvh 전부 461, 실제 키보드 위 끝 약 501. 3절 표의 "정확"을 정정. 상세 → Nexus `REF-board-keyboard.md` "판정 결과"

## 2026-10-23 — 자동완성 목록을 눌러도 키보드 유지
- Nexus 파트(경로 직접 입력) 모바일 확인: 목록 상자 `mousedown.prevent`로 입력칸 포커스 유지 -> 키보드 안 내려감(사용자 실기기). REF 5-1절

## 2026-10-25 — 확대 막기(줌-1~3)
- 사용자: Nexus 웹 터치 줌 막기(아이폰 포함, 앱 전체, master 바로) -> 줌-1(viewport)·줌-2(전역 touch-action)·줌-3(iOS gesturestart) → REF 7절. 크롬 헤드리스로 막기 전후·방법별 비교(전부 1.00), test3 `web` 교체(옛 것 `web.bak`, 그 전 `web.bak.press-pager-전`)
- 사용자 확인 OK(아이폰은 미확인, "괜찮을 것 같다" → `BACKLOG.md`) -> test1 닫음
- 사용자 요청으로 test3 웹 백업 `web.bak*` 4개 삭제(13M씩)

## 2026-12-03 밤 — 스크롤 없는 화면의 주소창 막대 (Nexus React 탁자, Edge 폰 실기기)
- 문서를 길게 + 어두운 막 -> 내리면 잠금 방식을 실험 페이지로 측정(사용자 Galaxy·Edge 하단 막대). 숨는 조건 = 사람이 올리기 -> 멈춤 -> 내리기, 스크립트 스크롤은 안 쳐 줌, 키보드를 닫으면 다시 나옴. 잠금은 `innerHeight >= lvh`로만 판정해야 함
- 결론: 막 방식 버리고 화면에 항상 전체 화면 버튼(Nexus `CameraTools.tsx` `FullscreenSeg`). 전체 화면 + 키보드의 Edge 빈 띠 40은 다시 확인됨 → REF 8절

## 2026-12-06 저녁 — 뒤로 버튼 뒤 키보드 다시 뜸 (Nexus 작업F)
- 사용자 신고(Android Edge): 뒤로 버튼으로 키보드를 내린 뒤 카메라 모드 켜기·끄기마다 다시 뜸 -> 재현 조건 F1~F4 -> F5(배율 -/+도 뜸)로 원인 확정 -> 키보드 닫힌 채 터치하면 터미널 포커스 blur → REF 9절. 단위 4개, 사용자 폰 확인 대기
- 사용자 test1 폰 확인 "동작 잘돼" -> 커밋 `bfb3e7b`(`fix/kb-refocus`), master 머지

## 2026-12-31 — 삼성 인터넷 키보드 높이 실측 (Nexus KB2, Galaxy 폴드)
- 측정 페이지(`~/.cache/nexus-claude/kbprobe/`, 10px 줄무늬 자 + 값 자동 기록)로 잼. 펼침 = 기본 정확 · 전체 화면 24 가려짐(겹치기 방식도 같음). 접음(앱 스크린샷으로 잼) = 기본 40 · 전체 화면 16 틈 → REF 3절
- 교훈: 폴드는 **접음·펼침을 둘 다** 재고 보정값을 넣을 것(펼침만 재고 24를 넣어 접은 화면 틈이 벌어짐)

# history/base-zoom — BZ(기준 배율)
> → REF-base-zoom.md · → CURRENT.md

## 12-19
- 사용자 요청 -> 해석 확인 4가지(처음 화면·기기 구분·설정 위치·다른 100% 자리) -> 답: 처음 = 전체 맞춤 유지(상한 BZ) · 기기 = coarse 둘 · 설정 = 5% 슬라이더, 두 겹 · 모두 같은 기준 -> N7만 100%(사용자 "n7.100%로 두자", "추천대로 진행")
- 구현(Opus 직접): 브랜치 `feat/base-zoom`(dev에서). `tsc -b` 통과 · vitest 597/597
- 시험: herdr 칸 `w7:pM`(Sonnet xhigh), 지시문 `~/.cache/nexus-claude/ct/bz-test-instructions.md` — 100% 전제 시험 고치기 + `f6-gesture` 새 묶음 `BZ` + settings 단위 시험
- 시험 끝(칸 `w7:pM`, 약 2시간 10분): typecheck · vitest 599 · headless 대부분 통과, 알려진 실패(GB3·F8R1·f5-overlap 두 손가락·f4 viewer)만. 시험 고친 것 = 100% 전제 기대값 -> 50%(lib·f6-gesture·f2·f5-layer·f5-overlap·f7-frame·f7-phone·f6-memo·f6-cardtouch·f15) · f3-tagfix·f4-folder 터치 = 브라우저 BZ 100 고정 · 새 묶음 `f6-gesture` `BZ`. 칸 보고 = `~/.claude/projects/-home-jh-bae-irony-nexus-apps-frontend-react/4aec4937-*.jsonl`
- 앱 쪽으로 나온 것(사용자에게 보고, 고칠 모델 답 대기): BZP1(50% 이름표 판정) · BZP2(핀치 중 정지 = 움직임 끝) · BZP3(폰 50%에서 폴더 칸 이름 길게 누르기) — REF-base-zoom.md "시험에서 나온 것"
- 사용자 "고쳐줘" -> BZP1·BZP2·BZP3 고침(Opus 직접). BZP3은 `f4-folder` 길게 누르기 단계에 기록 코드를 넣어 재현(pointerdown 대상 = `BUTTON[data-dg-lbl]`, click = 장비 지정 창). tsc · vitest 599 · `f4-cards ONLY=folder` 122/122. 닿는 묶음 다시 돌림 = 메인이 직접(`OWN=1`, 칸이 빌드한 bin), 시험 칸 `w7:pM` 닫음
- 다시 돌림(메인 직접): BZP3 첫 수정(capture stopPropagation)이 칸 위 핀치를 막음 -> 기록만 하는 방식으로 다시 고침. 최종: tsc · vitest 599 · `f6-gesture` BZ·DZ·G 181/182(GB3) · `f6-cardtouch` 576/576 · `f4-cards` folder 122/122 · device 100/100(`f4-device`에 BZ 100 고정 — 머리 띠 (150,16) 누름이 50%에서 띠 밖) · `f3-tagfix` C1·C2 통과, C4(낡음)·C5(미니맵 peek라 멈춘 뒤 null, **변경 전 코드에서도 같음**) 실패

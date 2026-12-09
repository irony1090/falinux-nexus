# history — 집 서버 배포: updater 이후

→ `REF-home-deploy-updater.md` · 12-04~12-06 `history/home-deploy-updater-1204.md` · 11-12~11-24 `history/home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `history/home-deploy-updater-1105.md` · 11-03~11-04 `history/home-deploy-updater-setup.md` · 그 전 `history/home-deploy.md` · `CURRENT.md`

## 2026-12-07 저녁 화면 글자 등록 묶음
- 사용자 "마감해도 될 것 같아. vault 정리 커밋 머지(main까지). test3/집서버 모두 빌드 준비" -> 작업O 머지 `161141a` · 태그 `SPOTS-261207` · test3용 `build/261207-spots` · `build/261207-spots-win` · 묶음 `build/home-update/261207-spots`(단계는 `261207-pinchrel` 그대로). test3 교체·집 서버 배포는 아직(사용자)
- 12-07 저녁: 사용자 집 서버 배포 끝 -> Claude curl 확인: nexus·direct 공개 `index.html` = `index-BYroRkL3.js`, 직전 `index-CgY7anWq.js` = `text/html`, swap 401

## 2026-12-08 오후 탁자 손질 묶음
- 사용자 "마감 vault 정리. 커밋 머지(master에 태그까지). 그리고 test3와 집서버 빌드까지" -> 커밋 `e0c1b71` -> dev `50c04c1` -> master `f4a6325` + 태그 `supervisor-261208-panel` -> 빌드 `261208-panel`·`-win` -> test3 교체(8013 `index-CDmAZ9xS.js`, worker 다시 붙음·오류 0) -> 묶음 `home-update/261208-panel`(steps 승계, diff 같음). 업로드·배포 = 사용자 대기
- 12-08 오후: 사용자 "집서버 업데이트했어" -> Claude curl 확인: nexus·direct 공개 `index.html` = `index-CDmAZ9xS.js`, 새 js 200 `text/javascript`, 직전 `index-BYroRkL3.js` = `text/html`

## 2026-12-08 저녁 모드 포커스·정지 깜빡임 묶음
- 커밋 `3c3116a`(MF1)·`278a36a`(레이어 배율 기준) -> dev `3c0c0f8` -> master `4f6031a` + 태그 `supervisor-261208-layer`(시험 칸이 도는 중이라 별도 작업 트리에서 머지, 메인 작업 트리는 `fix/mode-focus-layer`에 둠) -> 빌드 `261208-layer-win` -> 묶음 `home-update/261208-layer`. 업로드·배포 = 사용자 대기
- 12-08 저녁: 사용자 "집서버 업데이트했고 test3도 업데이트해줘" -> curl 확인(nexus·direct `index-B85pXMbu.js`, 직전 = `text/html`) · test3 `261208-layer` 빌드·교체(8013 200, worker 다시 붙음, 오류 0)

- 12-09: 이동 모드 묶음 `home-update/261209-move` 만듦(web `index-BnOr5YEO.js`) -> 사용자 배포 -> curl 확인(nexus·direct 새 js, 직전 = `text/html`)
- 12-08 밤: 사용자 "집서버 배포했어"(`261208-focus`, 커밋 전 작업 트리) -> curl 확인(nexus·direct `index-B_YxQ6VV.js`, 직전 `index-B85pXMbu.js` = `text/html`). test3 교체(8013 `index-B_YxQ6VV.js`, worker 다시 붙음, 오류 0)
- 12-09 저녁: `home-update/261209-label` 만듦(web `index-v3H109O-.js`) -> 사용자 updater 배포(16:57) -> curl 확인. `90-prune` "skip (in use?) worker.exe.old-20261209-165720" 질문 -> 보관 터미널이 쥔 옛 exe라 정상으로 답함 · test3 교체(17:01) · `build/` 최신 3벌만 남기고 정리(사용자 요청, 메모리 `feedback_build_keep_three`)

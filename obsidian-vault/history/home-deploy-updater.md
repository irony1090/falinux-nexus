# history — 집 서버 배포: updater 이후

→ `REF-home-deploy-updater.md` · 12-04~12-06 `history/home-deploy-updater-1204.md` · 11-12~11-24 `history/home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `history/home-deploy-updater-1105.md` · 11-03~11-04 `history/home-deploy-updater-setup.md` · 그 전 `history/home-deploy.md` · `CURRENT.md`

## 2026-12-07 저녁 화면 글자 등록 묶음
- 사용자 "마감해도 될 것 같아. vault 정리 커밋 머지(main까지). test3/집서버 모두 빌드 준비" -> 작업O 머지 `161141a` · 태그 `SPOTS-261207` · test3용 `build/261207-spots` · `build/261207-spots-win` · 묶음 `build/home-update/261207-spots`(단계는 `261207-pinchrel` 그대로). test3 교체·집 서버 배포는 아직(사용자)
- 12-07 저녁: 사용자 집 서버 배포 끝 -> Claude curl 확인: nexus·direct 공개 `index.html` = `index-BYroRkL3.js`, 직전 `index-CgY7anWq.js` = `text/html`, swap 401

## 2026-12-08 오후 탁자 손질 묶음
- 사용자 "마감 vault 정리. 커밋 머지(master에 태그까지). 그리고 test3와 집서버 빌드까지" -> 커밋 `e0c1b71` -> dev `50c04c1` -> master `f4a6325` + 태그 `supervisor-261208-panel` -> 빌드 `261208-panel`·`-win` -> test3 교체(8013 `index-CDmAZ9xS.js`, worker 다시 붙음·오류 0) -> 묶음 `home-update/261208-panel`(steps 승계, diff 같음). 업로드·배포 = 사용자 대기
- 12-08 오후: 사용자 "집서버 업데이트했어" -> Claude curl 확인: nexus·direct 공개 `index.html` = `index-CDmAZ9xS.js`, 새 js 200 `text/javascript`, 직전 `index-BYroRkL3.js` = `text/html`

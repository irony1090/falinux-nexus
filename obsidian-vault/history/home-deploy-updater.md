# history — 집 서버 배포: updater 이후

→ `REF-home-deploy-updater.md` · 11-12~11-24 `history/home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `history/home-deploy-updater-1105.md` · 11-03~11-04 `history/home-deploy-updater-setup.md` · 그 전 `history/home-deploy.md` · `CURRENT.md`

## 2026-12-04 밤 제스처 묶음
- `build/home-update/261204-gesture` 만듦(desk.exe -> supervisor.exe, worker.exe, web, `261124-pin` steps 4개). 같은 때 test3도 `261204-gesture`로 교체. 업로드·배포 = 사용자 → `REF-home-deploy-updater.md` "12-04 제스처 묶음"
- 12-05 0시대 사용자 집 서버 배포 끝 -> 공개 해시 `index-BgKfNQra.js`(nexus·direct) 확인, BACKLOG "집 서버에 서버 수정 넣기" 지움
- 사용자 확인: 집 서버 `supervisor.err.log` `Loaded` 줄 비밀값 4개 가려짐(로그 비밀값 가림 집 서버 반영 끝)

## 2026-12-05 낮 카메라·글꼴 묶음
- 사용자 "vault 정리와 빌드파일 생성까지" -> 태그 `CAMFONT-261205` · test3용 `build/261205-camfont` · `build/261205-camfont-win` · 묶음 `build/home-update/261205-camfont`(169개) → `REF-home-deploy-updater.md` "12-05 카메라·글꼴 묶음"
- 사용자가 집 서버 배포 -> Claude curl 확인(nexus·direct `index-RI6Qt9Y2.js`, 직전 js = `text/html`) · 사용자 "test3도 반영" -> 14:33 `build/CURR` 링크 교체 + `nexus-desk`·`nexus-worker` 재시작(8013 200, 보관 터미널 2개 다시 붙음) · 사용자 "vault 정리 push까지" -> vault 커밋·master·dev push

## 2026-12-06 저녁 환경 변수 프리셋 묶음
- 사용자 "커밋 머지 배포까지" -> 작업C 커밋 `68ca40e`·머지 `e35d7d8` · 태그 `USERENV-261206` · test3용 `build/261206-userenv`(16:25 교체, goose v8) · `build/261206-userenv-win` · 묶음 `build/home-update/261206-userenv`(169개) → `REF-home-deploy-updater.md` "12-06 저녁 환경 변수 프리셋 묶음". 집 서버 업로드·배포 = 사용자

## 2026-12-06 새벽 내 장비 탭 묶음
- 사용자 "vault 정리 커밋 머지, test3/홈서버 배포까지" -> 작업A 머지 `f1038c9` · 작업B 머지 `78800b8` · 태그 `ROOTDEV-261206` · test3용 `build/261206-rootdev` · `build/261206-rootdev-win` · 묶음 `build/home-update/261206-rootdev`(169개) → `REF-home-deploy-updater.md` "12-06 내 장비 탭 묶음"
- 12-06: 사용자 집 서버 배포 끝 -> Claude curl 확인: nexus·direct 공개 `index.html` = `index-qChWG_Dd.js`, 직전 `index-RI6Qt9Y2.js` = `text/html`
- test3 00:01 교체(Claude, 사용자 요청) · 집 서버 = 업로드·배포는 사용자

## 2026-12-07 저녁 화면 글자 등록 묶음
- 사용자 "마감해도 될 것 같아. vault 정리 커밋 머지(main까지). test3/집서버 모두 빌드 준비" -> 작업O 머지 `161141a` · 태그 `SPOTS-261207` · test3용 `build/261207-spots` · `build/261207-spots-win` · 묶음 `build/home-update/261207-spots`(단계는 `261207-pinchrel` 그대로). test3 교체·집 서버 배포는 아직(사용자)
- 12-07 저녁: 사용자 집 서버 배포 끝 -> Claude curl 확인: nexus·direct 공개 `index.html` = `index-BYroRkL3.js`, 직전 `index-CgY7anWq.js` = `text/html`, swap 401

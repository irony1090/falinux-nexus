# history — 집 서버 배포: updater 이후

→ `REF-home-deploy-updater.md` · 12-04~12-06 `history/home-deploy-updater-1204.md` · 11-12~11-24 `history/home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `history/home-deploy-updater-1105.md` · 11-03~11-04 `history/home-deploy-updater-setup.md` · 그 전 `history/home-deploy.md` · `CURRENT.md`
- 12-07~12-08 묶음 이력 → `history/home-deploy-updater-1207.md`

## 2026-12-09 밤 웹 푸시·간이 이동 단추 묶음
- `build/home-update/261209-push`(master `supervisor-261209-push`, 첫 마이그레이션 묶음 00009, VAPID env 없음) 만듦 — 업로드·배포는 사용자
- 12-10 오전 사용자 배포 끝. Claude curl 확인: 공개 `index.html` = `index-Dubd1gA7.js`(새 js 200 `text/javascript`) · 직전 `index-v3H109O-.js` = `text/html`(갈아치우기) · `/sw.js`·`/manifest.webmanifest` 200 · `/api/push/config` = 401(로그인 필요라 VAPID는 curl로 못 봄 -> 폰 [받기]로 확인)
- 12-10 사용자: 송신 키를 환경 변수 프리셋 `PUSH_KEY`에 넣고 새 터미널에서 `REF-web-push-api.md` 예시 curl로 푸시 확인 끝(이미 켜진 터미널엔 프리셋·`NEXUS_PUSH_URL` 없음 = 정상)

## 2026-12-11 이름표·배율 125%·손님 터미널 묶음
- 14:2x: `feat/name-tag` 커밋 `c15fd52` -> dev 머지 `2734a43` -> 태그 줄 `SUPERVISOR-NAMETAG-261211`·`WORKER-NAMETAG-261211` -> `scripts/build.sh 261211-nametag`(+ `-win --os windows`) -> 묶음 `build/home-update/261211-nametag/` -> test3 교체(14:25) -> `261209-move` 세 벌 지움 -> master 머지 + 태그 `supervisor-261211-nametag` + push. 집 서버 업로드·배포 = 사용자

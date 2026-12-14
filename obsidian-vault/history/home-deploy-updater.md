# history — 집 서버 배포: updater 이후

→ `REF-home-deploy-updater.md` · 12-04~12-06 `history/home-deploy-updater-1204.md` · 11-12~11-24 `history/home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `history/home-deploy-updater-1105.md` · 11-03~11-04 `history/home-deploy-updater-setup.md` · 그 전 `history/home-deploy.md` · `CURRENT.md`
- 12-09 밤~12-10 묶음 이력 → `history/home-deploy-updater-1209.md` · 12-07~12-08 → `history/home-deploy-updater-1207.md`

## 2026-12-11 이름표·배율 125%·손님 터미널 묶음
- 14:2x: `feat/name-tag` 커밋 `c15fd52` -> dev 머지 `2734a43` -> 태그 줄 `SUPERVISOR-NAMETAG-261211`·`WORKER-NAMETAG-261211` -> `scripts/build.sh 261211-nametag`(+ `-win --os windows`) -> 묶음 `build/home-update/261211-nametag/` -> test3 교체(14:25) -> `261209-move` 세 벌 지움 -> master 머지 + 태그 `supervisor-261211-nametag` + push. 집 서버 업로드·배포 = 사용자
- 12-14 밤 `261214-guide` 묶음(PP·GE·NJ·SG, 마이그레이션 00012·00013) 만듦 · master `c10de34` 태그 `supervisor-261214-guide` · `261210-fling` 지움 → `REF-home-deploy-updater.md` "12-14 밤"
- 12-14 23시 `261214-pushkey` 묶음(NEXUS_PUSH_KEY·PK-B1, 프론트만) 만듦 · master `b7dbe4c` 태그 `supervisor-261214-pushkey`(push 전) · `261212-killclose` 지움 → `REF-home-deploy-updater.md` "12-14 밤(23시)"

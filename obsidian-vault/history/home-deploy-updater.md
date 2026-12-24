# history — 집 서버 배포: updater 이후

→ `REF-home-deploy-updater.md` · 12-04~12-06 `history/home-deploy-updater-1204.md` · 11-12~11-24 `history/home-deploy-updater-1112.md` · 옛 묶음 11-05~11-11 `history/home-deploy-updater-1105.md` · 11-03~11-04 `history/home-deploy-updater-setup.md` · 그 전 `history/home-deploy.md` · `CURRENT.md`
- 12-12 밤~12-14 묶음 이력 → `history/home-deploy-updater-1214.md` · 12-11~12-12 낮 묶음 이력 → `history/home-deploy-updater-1211.md` · 12-09 밤~12-10 묶음 이력 → `history/home-deploy-updater-1209.md` · 12-07~12-08 → `history/home-deploy-updater-1207.md`

## 2026-12-15 묶음
- 저녁 `261215-unreg`(MD1·MD2, 프론트만) 묶음 만듦 · 회귀 통과 · master 태그 `supervisor-261215-unreg` push → `REF-home-deploy-updater.md` "12-15 저녁"
- 12-18 저녁 `261218-wheel`(HP·WP·DZ·영역 맞춤·robots.txt, 프론트만) 묶음 만듦 · master 태그 `supervisor-261218-wheel` push → `REF-home-deploy-updater.md` "12-18 저녁"
- 12-24 `261224-shortcuts` 빌드(linux·win) + 집 서버 묶음(176개, `updstore.Check` 0) · 사용자 배포 끝 + curl 확인 · `261218-wheel` 두 벌 지움 → REF "12-24"
- 12-22 `261222-spotpad` 빌드(linux·win) + 집 서버 묶음(176개, `updstore.Check` 0) · `261215-unreg` 두 벌 지움 · 사용자 배포 끝 + curl 확인 → REF "12-22"
- 12-19 밤 `261219-basezoom` 빌드(linux·win) + 집 서버 묶음(176개, `updstore.Check` 0) · `261214-pushkey` 두 벌 지움 · 업로드 대기 → REF "12-19 밤"
- 12-19 밤 사용자 `261219-basezoom` 배포 끝 · Claude curl 확인(`index-B4St7bji.js` nexus·direct, 직전 js = text/html, API 401)

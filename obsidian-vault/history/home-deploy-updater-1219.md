# history — 집 서버 배포 묶음 12-15~12-19 (2026-12-25 분할)

→ `REF-home-deploy-updater-1219.md` · `history/home-deploy-updater.md`

- 저녁 `261215-unreg`(MD1·MD2, 프론트만) 묶음 만듦 · 회귀 통과 · master 태그 `supervisor-261215-unreg` push → `REF-home-deploy-updater-1219.md` "12-15 저녁"
- 12-18 저녁 `261218-wheel`(HP·WP·DZ·영역 맞춤·robots.txt, 프론트만) 묶음 만듦 · master 태그 `supervisor-261218-wheel` push → `REF-home-deploy-updater-1219.md` "12-18 저녁"
- 12-19 밤 `261219-basezoom` 빌드(linux·win) + 집 서버 묶음(176개, `updstore.Check` 0) · `261214-pushkey` 두 벌 지움 · 업로드 대기 → REF "12-19 밤"
- 12-19 밤 사용자 `261219-basezoom` 배포 끝 · Claude curl 확인(`index-B4St7bji.js` nexus·direct, 직전 js = text/html, API 401)

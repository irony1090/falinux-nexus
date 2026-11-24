# history — CURRENT에서 내려보낸 줄 원문 (2026-11-12~)

> → `CURRENT.md` · 앞 파일 `history/current-archive-7.md` · REF 없음(원문 보관용)

## 11-12 알림 찰떡 마감 때 내려보냄
- **(2026-11-12) 푸터 배지 잘림 — 수정·커밋·master `--no-ff` 머지**(사용자 "머지커밋") — `fix/footer-badge`. 원인 = 푸터 오른쪽 알약 `overflow: hidden`, `styles/global.scss` `.foot-badge`로 배지를 작게 해 아이콘에 겹침(알림 + 전송) → `history/board-chrome.md` "11-12"
- **(2026-11-11) 미니맵 진행도 — 마감**(`feat/peek-nudge` 커밋·master `--no-ff` 머지, 사용자 "맘에 들어") → `history/board-pager.md` · `REF-board-pager.md` "미니맵 진행도". test1·test2는 11-11 끔
- **(2026-11-11) 칼럼 흐름 빌드 — test3·집 서버 교체 끝**(사용자가 교체, Claude 확인): test3(8013) = `build/261111-column-flow`(14:49 켜짐) · 집 서버 = 묶음 `build/home-update/261111-column-flow` 배포, 공개 `index-DYuchPlR.js`(nexus·direct) → `REF-home-deploy-updater-1105.md` "11-11 칼럼 흐름 묶음"
- **(2026-11-11) 파트(칼럼 흐름) — 마감**(사용자 "문제 없어 마감해도돼"), `feat/column-flow` 커밋·master `--no-ff` 머지 → `REF-column-flow.md` · `history/column-flow.md`. 보드(흐름-1(채우기)~흐름-5(인디케이터)) + URL focus(포커스-1(스크롤 위치)~포커스-3(경로 합치기)) + 관리 페이지(관리-1(채우기)~관리-5(인디케이터)·포커스-4(관리 페이지))
  - 확인용 dev supervisor 5051·vite 8011 = 마감 때 Claude가 끔(다시 띄우는 법 `REF-test-env.md` "8012가 다른 작업공간에 잡혀 있을 때"). 개발 DB에 계정 `mflow-*` 2개 남음

## 2026-11-23 내려보냄(CURRENT 11-12 줄)
- **(2026-11-12 23:14) test3 worker 교체 — 끝**(사용자 확인): 옛 빌드 폴더 `261111-column-flow` 삭제로 새 process 실행 실패 -> Claude가 worker를 `build/261112-account/worker`로 다시 띄움(pid 514088, 로그 `261112-account/worker.log`) → `history/build.md` "11-12" · 재발 방지 `INDEX-deploy.md` "옛 빌드 폴더 정리"
- **(2026-11-12) 알림 찰떡 빌드 — web만**: test3(8013) = `build/261112-account/web`을 새 web(`index-DjIbCsCR.js`, 원본 `build/261112-notice/web`)으로 Claude가 교체(재시작 없음, 옛 것 = `web.bak-1714`) · 집 서버 = 묶음 `build/home-update/261112-notice`(web + web 전용 steps, 재시작 없음) **사용자 배포 끝**, 공개 `index-DjIbCsCR.js` 확인(nexus·direct) → `REF-home-deploy-updater.md` "11-12 알림 찰떡 묶음"
- **(2026-11-12) 알림 drawer·토스트·전송 찰떡화 — 마감**(사용자 "확인했어"), `feat/notice-chaltteok` 커밋·master `--no-ff` 머지 → `history/design-chaltteok.md` "11-12" · `REF-design-chaltteok.md` 표. 프론트만 바뀜(web만 교체). 확인용 5051·8011 = 마감 때 Claude가 끔. 개발 DB에 계정 `ntc-*` 4개 남음
- **(2026-11-12) 계정 빌드 — test3·집 서버 교체 끝**(사용자가 교체, Claude 확인): test3(8013) = `build/261112-account`(옛 되돌림 대상 `261111-column-flow`는 11-12 사용자가 지움 — 되돌릴 바이너리 없음, `nexus_build` `00021`) · 집 서버 = 묶음 `build/home-update/261112-account` 배포(배포 전 확인 SAFE), 공개 `index-Ca04n1MO.js`(nexus·direct) · 둘 다 전원 재로그인. rollback엔 DB 복원 필요 → `REF-home-deploy-updater.md` "11-12 계정 묶음"
- **(2026-11-12) 파트(계정) — 마감**(사용자 test1 화면 확인 "확인했어"), `feat/account` 커밋·master `--no-ff` 머지. 개발 DB `nexus` 마이그레이션 `00021`까지(11-12 test1 확인 때 적용). **test3·집 서버 배포 전**: 전원 재로그인 + 집 서버 아이디 빌 계정 먼저 조회 → `REF-account.md` "배포 때". test1·test2는 확인 뒤 끔

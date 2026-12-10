# history — RN(desk 이름 -> supervisor) (12-10)

> → `REF-test3-service.md`(운영 이름) · MEMORY "이름 규칙(12-10 RN)" · `history/test3-service.md` "12-10" / → `CURRENT.md`

## 12-10 오전 — 운영(O1~O3)
- `history/test3-service.md` "12-10" 참고(옛 supervisor 지움, test3 = `nexus-supervisor`·`supervisor.env`·`CURR/supervisor`·DB `nexus_build_supervisor`, `261209-push` 교체)

## 12-10 — 코드 파트(브랜치 `feat/rename-supervisor`)
- 사용자 결정: 서버 뜻 desk 전부 supervisor로, 탁자 화면 뜻(`feature/desk`·`deskMode`·`AdminDesk`·저장 키 `nexus.user.desk.*`)은 그대로 · 쿠키 `desk_sid` -> `supervisor_sid`(배포 때 전 기기 한 번 로그아웃) · 옛 복사 도구 지움 · 개발 worker = `local.env`·`worker-local.db`, 추적하던 `cmd/worker/dev.env`(8012) 지움
- C1·C2(Sonnet xhigh, herdr 칸 `w7:pE`): 내용 수정 143 · 이동 47 · 삭제 4(`cmd/deskmove/main.go`·`cmd/worker/dev.env`·`scripts/build/deskmove.sh`·`cutover.py`). go build·vet·test·typecheck·문법 통과. 마이그레이션 .sql 내용 그대로. 판단: `desk-dev`(장비 이름)·`f2desk` 임시 DB·`deskadmin` 계정 값은 그대로, env 이름만 `SUPERVISOR_ID/PW` · 덤: `zones.py`·`procs.py`가 없는 `./cmd/desk`를 빌드하던 것 -> `./cmd/supervisor`
- C4(직접): 개발 DB `nexus_desk` -> `nexus_supervisor` · `cmd/worker/desk.env` -> `local.env`(`SQLITE` 줄) · 로컬 embed `cmd/supervisor/env` `DB_NAME` -> `nexus_build_supervisor`(빌드본 옆 env 없을 때만 씀) · 8022(로그 `log/supervisor.log`)·개발 worker(`log/worker.log`)·test1 8011 다시 켬
- C3(직접): vault REF·INDEX 23개 파일 코드 경로 sed(`internal/supervisor`·`supervisordb`·`scripts/check/supervisor`·`supervisor_sid`·`SUPERVISOR_*`·`local.env`·`log/supervisor.log`). `history/`·current-archive는 그대로. 빌드별 옛 test3 교체 줄은 "그 전 이름" 표시만
- T1(Sonnet high): api-run 367/0 · cards·procs·zones·links·invites·push 통과 · f2-desk 234 · f3-term 222 · f7 account 46 통과 · **실패** f1-login · f4 viewer 4 + barat 1 · f13 send 1
- T2(Sonnet high, dev `4d1f73c` worktree 대조): f1·f4 = dev에서도 같은 항목 실패(낡은 시험 -> BACKLOG) · f13 send = dev 통과. 직접 RN 쪽 send만 2번 더: 1번 실패(같은 종 클릭 시간 초과)·1번 53/53 통과 -> 타이밍 흔들림(BACKLOG)
- 부작용: worktree에 `node_modules`를 링크해 돌리니 본 저장소 `.vite/deps`를 덮어씀 -> 8011을 `--force`로 다시 켬. **다음엔 worktree 시험에 node_modules 링크 대신 복사 또는 다른 캐시 폴더**
- 남은 흔적: `apps/core/desk`(12-06 옛 빌드 27MB, `.gitignore` `/desk` 줄 유지) — 지울지 사용자 미정

# REF — React 탁자 프론트: M-3b(집 서버 묶음) · M-4b(집 서버 갈아타기)

> → `REF-react-rework-m.md`(M 단계·옮김 규칙·도구·test3) · `REF-home-deploy-updater.md`(업데이트 app 묶음 규칙·옛 묶음) · `history/react-rework-m.md` · `CURRENT.md`

## 묶음 `build/home-update/261204-desk/` (12-04 낮, Fable 직접, git 제외)
- 집 서버 = `C:\Nexus`(`supervisor.exe`·`worker.exe`·`web\`·`supervisor.env`·`start.ps1` = 예약 작업 `Nexus`, 포트 8013, 옛 DB `nexus`). **새 서버(desk)를 `supervisor.exe`라는 이름으로 넣음** -> `start.ps1`·예약 작업·끄기 스크립트를 안 고침. 새 DB 이름 = `nexus_desk`(`nexus-steps/desk-common.ps1` `$NEW_DB`)
- 든 것: `supervisor.exe`(= `build/261204-desk_win/desk.exe`, 태그 `DESK-261204`) · `worker.exe`(`WORKER-DESK-261204`) · `deskmove.exe` · `steps.json` · `nexus-steps/` · `web/`(React 화면 `index-cI2d1HVk.js`, 테마·로고·`mail-logo.png` 포함, `build/261204-desk-b/web` 복사 — 12-04 낮 넣음)
- `steps.json`: `replace` = `nexus-steps`·`web` · **`autoRollback: true`**(이번에 처음 켬 — desk가 안 뜨면 회사에서 접근이 끊기므로 스스로 옛 것으로 돌아가야 함) · `updstore.Check` 오류 0
  | 목록 | 단계 id(순서) | 스크립트 | 하는 일 |
  |---|---|---|---|
  | deploy | precheck | `05-precheck.ps1`(새) | env `DB_NAME`이 이미 새 DB면 거절("이미 옮김") · `deskmove -check`(모르는 표·`ord` 소수·DB 만들 권한). 아무것도 안 바꿈 |
  | deploy | backup | 내장 | 파일 백업. **끄기 전에 함**(실패해도 서버는 그대로) |
  | deploy | stop | `00-stop.ps1`(승계) | supervisor·주 worker 끔 |
  | deploy | dbdump | `01-dbdump.ps1`(승계) | 옛 DB `pg_dump` |
  | deploy | move | `06-move.ps1`(새) | `deskmove -env supervisor.env -to nexus_desk -drop`. env가 이미 새 DB면 거절(살아 있는 desk DB를 지우지 않게) · supervisor가 떠 있으면 거절 |
  | deploy | copy | 내장 | 파일 교체 |
  | deploy | envdesk | `07-env-desk.ps1`(새) | `supervisor.env`의 `DB_NAME` 줄만 새 DB로(UTF-8 BOM 없이). 고치기 전 `supervisor.env.bak-desk-<DEPLOY_ID>` |
  | deploy | start | `03-start.ps1`(승계) | 예약 작업 `Nexus` 실행 · 새 프로세스가 답하는지 |
  | deploy | verify | `08-verify-desk.ps1`(새) | 답하는 서버가 desk인지: `GET /api/zones/1/invites` = 401(옛 서버는 404) · 화면 200 |
  | deploy | prune | `90-prune-old.ps1`(승계) | `*.old-*` 정리 |
  | rollback | guard | `r0-guard.ps1`(새) | 이 배포의 파일 백업이 없으면 **일부러 실패**해 rollback을 멈춤(= 아무것도 안 바뀐 서버를 끄지 않게) |
  | rollback | stop | `00-stop.ps1` | |
  | rollback | envback | `r1-env-back.ps1`(새) | `supervisor.env.bak-desk-<DEPLOY_ID>`가 있으면 되돌리고 지움, 없으면 넘어감 |
  | rollback | restore | 내장 | 파일 복원 |
  | rollback | start | `03-start.ps1` | 옛 서버 켜고 답 확인 |
- 왜 이 순서인가(틀리면 깨지는 것)
  - `precheck`·`backup`이 `stop`보다 앞: 여기서 실패하면 rollback의 `guard`가 멈춰 줌(백업 없음) 또는 같은 파일을 복원 -> 서버가 죽은 채 남지 않음. 옛 묶음처럼 `stop`이 먼저면, 백업 전 실패 때 rollback의 `restore`가 "백업 없음"으로 실패하고 `start`가 안 돌아 서버가 꺼진 채 남음
  - `move`의 `-drop`: 실패하거나 되돌린 뒤 다시 배포할 때 남은 새 DB를 지우고 옛 DB 기준으로 다시 복사. **이미 갈아탄 서버에 같은 묶음을 다시 배포하면 살아 있는 desk DB가 지워질 수 있으므로** `precheck`·`move` 둘 다 "env가 이미 새 DB"면 거절(`deskmove`도 원본 = 대상이면 거절)
  - 되돌리면(자동·손) 그 사이 desk에서 만든 것은 새 DB에 남지만 다시 배포하면 `-drop`으로 사라짐
- 배포 도중 이어짐(코드로 본 것, 리허설로 확인 중): 단계 기록은 서버가 미리 만들어 둠 -> `move` 때 복사본으로 넘어감 · 꺼진 동안의 단계 결과는 updater가 다시 붙은 뒤 보냄(`cmd/updater/deploy.go`) · updater 키·`KEY_SECRET` 그대로 · 단계 환경변수 `TARGET_DIR`·`DEPLOY_ID`·`BACKUP_DIR`은 P2·P3부터 있음(집 서버 updater `UPDATER-FILES-261104`에 있음)
- 집 서버에서 미리 볼 것: `irony` 계정에 DB 만들 권한이 있는지(`precheck`가 봄 — 없으면 superuser로 `ALTER ROLE irony CREATEDB` 또는 `CREATE DATABASE nexus_desk OWNER irony`). 미리 알고 싶으면 `deskmove.exe`만 올려 Nexus 터미널에서 `deskmove.exe -env C:\Nexus\supervisor.env -to nexus_desk -check`

## 시험
- **Linux 리허설(끝 12:07, 결과 = 아래 "리허설 결과")**: 칸 `cutover`(w7:p5, Sonnet xhigh, 지시문 scratchpad `m3b/rehearse.md`) — 새 스크립트 `scripts/check/supervisor/cutover.py`: 옛 서버(임시 DB `nexus_cut_old`, 5071) + updater + 같은 단계의 sh 판 묶음으로 리-1(성공)·리-2(확인 단계 실패 -> 자동 되돌리기)·리-3(옮기기 실패)·리-4(미리 보기 실패)·리-5(성공 뒤 다시 배포)·리-6(성공 뒤 손으로 되돌리기)
- **ps1 자체는 Windows에서 안 돌려 봄**(이 PC에 PowerShell 없음). VM `nexus-win`에서 스크립트별 실행 = 아직. 안 하면 집 서버 첫 실행이 곧 시험 -> `autoRollback`과 `guard`가 안전망

## 리허설 결과 (12-04 12:07, 칸 `cutover` Sonnet xhigh — `scripts/check/supervisor/cutover.py`)
- 마지막 전체 실행 300초 = **PASS 93 · FAIL 10 · SKIP 6**. 뒷정리 확인(5071~5079·`nexus_cut_*` DB·프로세스 0). 리-1(성공) 끊김 4.8초 · 추-7(새 서버가 안 뜸) 옛 서버 복귀 80.5초. **결론 = 묶음 그대로는 올리면 안 됨(찾음-A)**. 보고 원문 = `~/.claude/projects/-home-jh-bae-irony-nexus/9ec971e2-67d7-4925-8656-181bfe591dbf.jsonl` 마지막 글

| 시나리오 | 결과 |
|---|---|
| 리-1(성공) | 갈아타짐. 로그인 풀림(찾음-B) · 보관소 꺼짐(찾음-A) |
| 리-2(확인 단계 실패) · 리-3b(`move` 실패) · 추-7(새 서버가 안 뜸) | 자동 되돌리기로 옛 서버 복귀 |
| 리-3a(모르는 표) · 리-4(미리 보기 실패) | `precheck`에서 걸림, 서버 안 꺼짐 |
| 리-5(성공 뒤 재배포) · 리-6(성공 뒤 손으로 되돌리기) | 503(찾음-A) — 표시 파일을 지운 가정(진-5·진-6)에서는 되돌리기·재배포 됨 |

| 찾음 | 내용 | 고칠 곳 |
|---|---|---|
| 찾음-A(보관소 표시 파일) | `update-store`·`view-cache` 폴더의 `.nexus-db`에 주인 DB(`host:port/db이름`)가 적혀 있어, DB 이름이 바뀐 desk는 두 기능을 끔(`internal/supervisor/updstore/store.go` `Open`·`viewCache.go`) -> 갈아탄 뒤 업데이트 app 배포·되돌리기 503 · 이미지 사본 끔. **test3도 11:33부터 이 상태**(로그 경고 2줄, Claude 확인) | 묶음 `07-env-desk.ps1`·`r1-env-back.ps1`에서 두 폴더의 `.nexus-db` 삭제(위치 = env `UPDATE_STORE_DIR`·`VIEW_CACHE_DIR`, 없으면 `C:\Nexus\update-store`·`view-cache`) + `cutover.py` sh 단계. test3 = 두 파일 지우고 `nexus-desk` 재시작(옛 서버로 되돌릴 땐 다시 지움) |
| 찾음-B(쿠키 이름) | desk `supervisor_sid` / 옛 `sid` -> 갈아타면 다시 로그인. 회사에서 집 서버를 갈아타면 비밀번호를 알아야 함 | 받아들이기 또는 desk 쿠키 이름을 `sid`로(개발 desk 8022와 옛 서버를 같은 localhost에서 띄울 때 덮이지 않게 하려던 것) |
| 찾음-C(거절된 재배포 뒤 못 되돌림) | 성공 뒤 같은 묶음을 다시 배포하면 `precheck` 거절 -> `r0-guard`의 일부러 실패가 "되돌리기 실패"로 남아 첫 배포를 업데이트 app에서 못 되돌림 | 서버 코드(백업 없는 배포는 되돌리기 순서 판정에서 제외). 그 전엔 **성공 뒤 같은 묶음 재배포 금지** |
| 찾음-D(옛 서버의 단계 기록) | 새 서버가 떠 있는 동안의 단계 결과는 새 DB에만 -> 되돌린 뒤 옛 화면 기록이 실제와 다름(`skip`·"실행 중"). 서버 상태는 정상 | 안 고침(자세한 로그 = updater 폴더 `logs\<기록 id>.log`) |
| 찾음-E(로그 4KB 자르기) | 로그 끝 4KB를 바이트로 잘라 한글이 끊기면 PostgreSQL이 저장 거절 -> 단계 기록이 `running`으로 남음(`updaterRun.go` `finish`, 옛 서버·desk 같음) | desk 한 파일(이번 갈아타기의 `precheck`는 옛 서버가 기록 -> 이번엔 해당 없음) | **-> 12-04 밤 고침**(`dbTail`: 글자 경계에서 자르고 잘못된 UTF-8은 U+FFFD, NUL은 지움 — PostgreSQL text가 둘 다 거절. 시험 = `scripts/check/supervisor/updater-run.py` `long` 단계, `dbtail_test.go`)

- ps1을 눈으로 본 것(실행 안 함): `deskmove`가 성공 때도 표준 오류에 8줄 -> PowerShell 5.1이 오류로 다루면 `move` 실패 가능 · `08-verify`는 화면 200만 봄 · `07-env-desk`는 env를 UTF-8로 읽음(CP949 한글 주석이면 깨짐, 백업은 남음) · 문법 문제는 못 찾음

## 찾음-A 고침 (12-04 12:30, Fable 직접)
- `desk-common.ps1`에 `Clear-StoreMarks(<DB 이름들>)`: 후보 폴더(env `UPDATE_STORE_DIR`·`VIEW_CACHE_DIR` 값(상대면 `TARGET_DIR` 기준) + `TARGET_DIR\update-store`·`view-cache` + `TARGET_DIR` 옆의 같은 이름)에서 `.nexus-db`를 읽어 **적힌 DB 이름이 넘겨받은 이름 중 하나일 때만** 지움(다른 서버 것이면 `store mark kept` 찍고 둠). 후보를 셋 보는 이유 = 폴더 위치가 env 키·키 없음(기본)·빌드에 박힌 env 값(`../update-store`) 세 갈래로 정해짐(`cmd/supervisor/constants/env.go`)
- `07-env-desk.ps1`: env를 고친 뒤 `Clear-StoreMarks @(옛 DB, 새 DB)`(실패 = 단계 실패 -> 자동 되돌리기) · `r1-env-back.ps1`: env를 되돌린 뒤 같은 것(실패해도 **경고만** — 되돌리기는 서버를 다시 켜는 것이 먼저), 그 뒤 백업 env 삭제
- 안전한 점: `desk-common.ps1`은 첫 단계 `precheck`가 먼저 읽음 -> 문법 오류면 서버를 끄기 전에 실패
- `cutover.py`: sh 판 `clear_marks` 추가, 진단 변형(진-5·진-6) 없애고 리-5·리-6이 보관소 확인(`with_store`)까지. ps1 해시 표(`PORTED_FROM`) 갱신
- test3: 12:31 `build/update-store/.nexus-db`·`build/view-cache/.nexus-db` 지우고 `nexus-desk` 재시작 -> 로그 "보관소 …"·"이미지 사본 폴더 …"(옛 표시 사본 `build/marks-bak-261204/`)
- **다시 돌린 리허설(12:42, 칸 `cutover2` Sonnet high) = PASS 92 · FAIL 6 · SKIP 0, 새 실패 없음**: 리-1 보관소·리-5·리-6의 503이 통과로 바뀜 · 남은 실패 6 = 찾음-B 1(쿠키 401) · 찾음-D 3 · 찾음-E 1 · 찾음-C 1 · `KEEP=1 ONLY=2`로 직접 확인: `envdesk`가 옛 DB 표시 2개, `envback`이 새 DB 표시 2개를 `store mark removed:`로 지움 -> 되돌린 뒤 옛 서버 보관소·사본 켜짐(리-3b·추-7 뒤는 직접 안 봄) · 끊김 리-1 4.9초 · 추-7 82.8초 · 못 본 것 = ps1 실행, 표시 삭제 실패 경로(sh 판은 실패해도 성공으로 넘어감) · 로그 scratchpad `m3b/cutover2-full.log`
- 묶음 `web/` = `build/261204-desk-c/web`(안 1 표시 포함, `index-DSkuiTCg.js`)로 바꿈(12:45). `steps.json`은 11시대 그대로(검사 통과한 것)

## 집 서버 미리 보기 (12-04 낮, 사용자가 Nexus 터미널에서 `deskmove.exe -check`)
- 결과: `source=nexus target=nexus_desk` · 옛 DB goose 24 · 표 목록·`nodes.ord` 검사 통과(권한 검사까지 감) · **`role can create database = false` -> FAILED**(`irony`에 DB 만들 권한 없음). Windows에서 `deskmove.exe` 실행·DB 접속은 됨
- 할 일(사용자, superuser 한 번): `& 'C:\Program Files\PostgreSQL\15\bin\psql.exe' -U postgres -h localhost -d postgres -c "ALTER ROLE irony CREATEDB;"`(비밀번호 물음) -> `-check` 다시. 갈아탄 뒤 권한을 도로 빼려면 `ALTER ROLE irony NOCREATEDB;`
- 다른 길(안 고름): superuser가 `CREATE DATABASE nexus_desk OWNER irony`로 미리 만들기 — 첫 시도는 되지만 실패·되돌린 뒤 다시 배포할 때 `-drop`(DROP 뒤 CREATE)이 권한 없어 막힘
- **다시 돌린 결과(12-04 낮)**: 사용자가 `ALTER ROLE irony CREATEDB` 뒤 `-check` -> `role can create database = true` · `CHECK OK (nothing changed)`. 집 서버 쪽 준비 끝

## 집 서버 적용 기록 (12-04 밤)
- 배포 14(문법 오류로 `precheck` 실패) -> 고침 -> 배포 15 성공 → `REF-react-rework-m-apply.md`

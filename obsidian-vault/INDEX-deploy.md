# INDEX — 빌드·배포 (상황 색인)

> **상황 색인**: 마감 파트가 아니라 **빌드·배포할 때만 여는 문서 묶음**(2026-11-07 사용자, 전역 CLAUDE.md "색인 2단화" 상황 색인 규칙). 세션 시작 시 읽지 않는다. REF/history 파일은 옮기지 않았다. → `MEMORY.md` / `HISTORY.md` / `CURRENT.md`
> 새 빌드·배포 문서가 생기면 여기 표에 한 줄 추가(MEMORY·HISTORY에 따로 줄을 만들지 않음)

## 상황별로 열 문서
| 상황 | 열 문서 | 거기서 볼 것 |
|---|---|---|
| 빌드 만들기(어느 대상이든) | `REF-build-scripts.md` | `scripts/build.sh` 사용법·대상별 출력·**빌드 전에 `cmd/*/env` 첫 줄 태그 바꾸기**(env는 git 제외) |
| test3(8013) supervisor 교체 | `REF-build.md` · 직전 빌드 폴더의 `swap.sh` | 빌드본 구조·두 빌드 나란히·`CLAUDE*` 변수 상속 함정·웹만 교체. 교체 기록은 `CURRENT.md` 운영 상태 |
| 집 서버 배포 묶음(updater로 올림) | `REF-home-deploy-updater.md`(최근 묶음·규칙, 11-12~11-24 = `-1112`) | 최근 묶음 절 하나를 따라 만듦: Windows 빌드 + worker 항상 포함 + `steps.json`·`nexus-steps/` 승계 + **`"replace": ["nexus-steps", "web"]`(11-08~, "묶음 규칙: 갈아치우기")**, 배포 뒤 공개 해시 확인(nexus·direct). **web만 바뀌면** = web + web 전용 `steps.json`(재시작 없음, `REF-home-deploy-updater-1112.md` "11-12 알림 찰떡 묶음") |
| **옛 빌드 폴더 정리** | `REF-build.md` "정리할 때" | 남기는 한 벌 = linux + `home-update`(최신 3벌, `-win`은 묶음 만든 뒤 지움 = `REF-home-deploy-updater.md` "묶음 규칙") · 지우기 전에 `ls -l /proc/<worker pid>/exe`로 그 폴더 바이너리를 쓰는 worker가 없는지 확인. 있으면 worker를 새 빌드로 먼저 교체(안 하면 새 process 실행 = `fork/exec ... no such file`, 11-12 실제로 겪음) |
| **worker 재시작(test3·어디든)** | `REF-supervisor-move.md` "결정" | 재시작하면 env `WS_HOST`가 아니라 **worker sqlite `supervisors` 1순위**로 붙음(순서 로직은 의도, 유지). 재시작 전 순위를 확인하고, 뒤에 로그 `접속 시도 worker -> supervisor ...` 주소가 맞는지 본다(11-23 test3 worker가 집 서버로 가서 test3 process가 "종료 중"으로 남음, 11-24) |
| **test3 서비스(재부팅 자동 시작)·빌드 교체·로그** | `REF-test3-service.md` | systemd 사용자 서비스 2개 + `build/CURR/` 링크, 교체 = 링크 바꾸고 `systemctl --user restart`, 로그 = `journalctl --user`, worker `KillMode=process` 필수 |
| 보드(i.MX, arm64) worker 교체 | `REF-build.md` "보드 worker 교체" | IP가 자주 바뀜 -> 사용자에게 먼저 물음 |
| 집 서버 접속·인증서·PC 구성 | `REF-home-direct.md`(지금, iptime + Caddy) · `REF-home-server.md`(PC 구성·재부팅·옛 Cloudflare 터널) | |
| updater 도입·설치, updater 자체 교체(11-03~11-04) | `REF-home-deploy-updater-setup.md` | 첫 updater 배포·updater 수동 교체(`setup.ps1`) 절차 |
| 옛 수동 배포(update.ps1, 11-03 전) | `REF-home-deploy.md` | 참고용 |
| updater 자체 설계·규칙 | `INDEX-update-app.md` | 업데이트 app 파트(마감) |

## REF / history 목록
- `REF-build-scripts.md` / `history/build-scripts.md` · `REF-build.md` / `history/build.md`(빌드본 분리 파트 = `INDEX-build.md`)
- `REF-home-deploy-updater.md` / `history/home-deploy-updater.md`(지금 규칙·12-30 밤~ 묶음) · `REF-home-deploy-updater-1230.md` / `history/home-deploy-updater-1230.md`(묶음 12-27~12-30, 12-31 분할) · `REF-home-deploy-updater-1225.md` / `history/home-deploy-updater-1225.md`(묶음 12-22~12-25, 12-30 분할) · `REF-home-deploy-updater-1219.md` / `history/home-deploy-updater-1219.md`(묶음 12-15~12-19, 12-25 분할) · `REF-home-deploy-updater-1214.md` / `history/home-deploy-updater-1214.md`(묶음 12-12 밤~12-14, 12-19 분할) · `REF-home-deploy-updater-1211.md` / `history/home-deploy-updater-1211.md`(묶음 12-11~12-12 낮, 12-14 분할) · `REF-home-deploy-updater-1209.md` / `history/home-deploy-updater-1209.md`(묶음 12-09 밤~12-10, 12-12 분할) · `REF-home-deploy-updater-1207.md` / `history/home-deploy-updater-1207.md`(묶음 12-07~12-09 낮, 12-09 분할·12-11 두 절 더 옮김) · `REF-home-deploy-updater-1204.md` / `history/home-deploy-updater-1204.md`(묶음 12-04~12-06, 12-08 분할) · `REF-home-deploy-updater-1112.md` / `history/home-deploy-updater-1112.md`(묶음 11-12~11-24, 12-05 분할) · `REF-home-deploy-updater-1105.md` / `history/home-deploy-updater-1105.md`(옛 묶음 11-05~11-11, 11-24 분할) · `REF-home-deploy-updater-setup.md` / `history/home-deploy-updater-setup.md`(11-03~11-04 updater 도입·설치) · `REF-home-deploy.md` / `history/home-deploy.md`
- `REF-test3-service.md` / `history/test3-service.md`(11-30 신설)
- `REF-home-direct.md` / `history/home-direct.md` · `REF-home-server.md` / `history/home-server.md`

## MEMORY 줄 · HISTORY 행 (원문)
- MEMORY: - **빌드본 = 사용용**: `build/<이름>`(`scripts/build.sh`, 대상별 `scripts/build/*.sh` → `REF-build-scripts.md`) = **8013(test3) · DB `nexus_build`**. 사용자 Claude 세션이 그 위에서 돎 — **Claude는 8013을 끄지 않는다**(재기동 = 사용자). 개발 실행 = `go run ./cmd/supervisor -env dev.env` 필수 (→ `REF-build.md`)
- MEMORY: - **배포·업데이트**: 업데이트 app(마감) → `INDEX-update-app.md`(설계·규칙·P1~P4·Files 타일·시험 실행·갈아치우기·10-30 점검) · 집 서버 `REF-home-deploy-updater.md`(updater 설치·묶음 배포, 지금 방식) · `REF-home-deploy.md`(옛 수동 update.ps1) · `REF-build.md`(보드 worker 교체)
- HISTORY(빌드본 분리 아래): - 2026-11-04 `history/build-scripts.md` 신설(↔ `REF-build-scripts.md`) — 빌드 스크립트 대상별로 나눔 · 집 서버 빌드로 실사용 · 커밋·master 머지
- HISTORY: | `history/home-server.md` | 집 Windows 서버 PC 구성 + Cloudflare Tunnel(2026-10-25 신설) | 10-28 원인 = 엣지 LAX -> 직통 전환 계획·회사 준비 |
- HISTORY: | `history/home-direct.md` | 집 서버 직통 접속 iptime + Caddy(2026-10-28 home-server에서 분할) ↔ `REF-home-direct.md` | 10-28 밤 직통 전환 끝, cloudflared 정지 |
- HISTORY: | `history/home-deploy.md` | 집 서버 배포·업데이트(2026-10-28 home-server에서 분할) | 10-29 저녁 drag 묶음 배포 완료(worker 항상 포함 규칙) |
- HISTORY: | `history/home-deploy-updater.md` | 집 서버 배포: updater 이후(2026-11-03 신설) ↔ `REF-home-deploy-updater.md` | 11-04 최신 배포 #2 · 11-05 보드 닫기 묶음(11-06 사용자 배포) · 11-06 소켓 재연결 묶음(업로드 대기) · 11-08 test3 교체·설정 두 겹 묶음 배포 끝(갈아치우기 첫 사용) · 11-12 web 전용 묶음 배포 끝 · 11-13 로그인 자동완성 web 전용 묶음 배포 끝 · 11-23 이메일 묶음 배포 끝(키 넣는 단계 `mailenv`) · 11-24 내려 둠 묶음 배포 끝 · 11-24 인증번호(PIN) 묶음 배포 끝 |

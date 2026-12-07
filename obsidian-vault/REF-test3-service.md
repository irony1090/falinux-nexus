# REF — test3 서비스 실행 (systemd 사용자 서비스, 재부팅 자동 시작)

> → `history/test3-service.md` / 빌드본 구조·`CLAUDE*` 함정 → `REF-build.md` / 상황 색인 → `INDEX-deploy.md` / → `CURRENT.md`

## 구성 (2026-11-30)
| 항목 | 내용 |
|---|---|
| 서비스 | `~/.config/systemd/user/nexus-supervisor.service` · `nexus-worker.service`(**사용자 서비스**, sudo 없음). Linger=yes라 로그인 없이 부팅 때 켜짐. `enable` 끝 |
| 쓰는 빌드 지정 | `build/CURR/` 폴더 안 **파일별 심볼릭 링크** `supervisor -> ../261124-pin/supervisor`, `worker -> ../261124-pin/worker`(상대 경로는 **링크가 놓인 폴더 기준** — `261124-pin/...`로 쓰면 깨짐, 11-30 겪음) |
| 실행 | `WorkingDirectory=build`, `ExecStart=build/CURR/<bin> -env ../<bin>.env`. `os.Executable()`이 링크를 풀어 실제 폴더(`261124-pin`) 기준 -> `../*.env` = `build/*.env`, `web/`도 실제 폴더 것 |
| worker **`KillMode=process`** | 필수. 기본값(control-group)이면 `systemctl stop/restart` 때 그 뒤에 연 `-hold` 터미널(안의 Claude 세션 포함)이 전부 죽음. 보드 `nexus-worker.service`와 같음 |
| worker 환경 | `Environment=` PATH(지금 셸 PATH, `~/.local/bin` = claude 포함)·`LANG=ko_KR.UTF-8`·`SHELL`. worker가 여는 터미널이 물려받음. systemd 시작이라 `CLAUDE*` 변수 0개(상속 함정 사라짐) |
| 재시작 | 둘 다 `Restart=always`, `RestartSec=5` — 부팅 직후 DB가 늦어도 다시 시도(사용자 서비스는 docker 순서를 못 검) |
| DB | docker `postgres15` 재시작 정책 `unless-stopped`(11-30 사용자, 그전 `no`라 재부팅 때 안 켜졌음). docker 서비스 enabled |

## 쓰는 법
| 할 일 | 명령 |
|---|---|
| 새 빌드로 교체 | `cd build/CURR && ln -sfn ../<새 폴더>/supervisor supervisor && ln -sfn ../<새 폴더>/worker worker` -> `systemctl --user restart nexus-supervisor nexus-worker` |
| 새 빌드로 교체(12-04 desk 뒤 · 12-07 작업P 뒤) | 서비스 `nexus-desk` = `build/CURR/desk -env ../desk.env`. 작업P 뒤 빌드는 바이너리가 `supervisor`라 **`ln -sfn ../<새 폴더>/supervisor desk`**(링크 이름 desk 그대로) + `ln -sfn ../<새 폴더>/worker worker` -> `systemctl --user restart nexus-desk nexus-worker`. 옛 supervisor 되돌리기 = `systemctl --user disable --now nexus-desk && systemctl --user enable --now nexus-supervisor` |
| 상태 | `systemctl --user status nexus-supervisor nexus-worker` |
| 로그 | `journalctl --user -u nexus-worker -f` / `-n 100` / `-b` / `-g "다시 붙음"`(journal 영구 저장, `--user` 필수) |
| 끄기만 | `systemctl --user stop ...`(worker는 KillMode=process라 보관 프로세스 남음) |

- 옛 빌드 폴더 정리 규칙은 그대로: 보관 프로세스가 실제 경로(`261124-pin/worker`)로 돎 -> 링크를 바꿔도 옛 폴더는 그 터미널을 닫기 전엔 지우지 않는다(`REF-build.md` "정리할 때")
- 재부팅하면 보관 프로세스도 끝남(K4(기본 종료 동작)는 worker 재시작에만 해당)
- 재부팅·재시작 뒤 worker는 env `WS_HOST`가 아니라 **sqlite `supervisors` rank 0**으로 붙음 → `REF-supervisor-move.md` "결정". **11-30 현재 rank 0 = 집 서버, 이 PC worker는 집 서버에 붙여 쓰는 중(사용자 의도)** — test3(8013)에는 이 PC 장비가 안 붙어 있는 게 정상

## 남은 것
- `build/261124-pin/swap.sh`(setsid 방식)는 이 구성과 안 맞음 — 링크 + `systemctl --user restart` 방식으로 고칠지 사용자 미정
- 실제 재부팅 확인(12-02): PC가 09:57에 재부팅된 뒤 `nexus-supervisor`·`nexus-worker` 둘 다 active, 8013 LISTEN, `postgres15` 실행 중 — 손대지 않고 다시 뜸

# REF — shell 환경 변수 프리셋 (2026-12-06~, 작업C)

> → 이력 `history/user-env.md` · → `CURRENT.md` · 다음 단계 = 웹 푸시 알림(`BACKLOG.md` "웹 푸시 알림")

## 배경
사용자 큰 목표(12-06) = **웹 푸시 알림**: 받을 사람·내용을 자유롭게 보내는 API + shell을 실행할 때 그 API를 환경 변수로 알려 줌 → AI 모델(Claude Code Stop 훅 등)이 일을 끝내면 사용자에게 알림. 그 앞 단계로 **사용자가 미리 정한 환경 변수를 shell 실행 때 넣는 모듈**부터 만든다(토큰도 사용자가 만들어 여기 넣어 씀 — 터미널마다 토큰 자동 생성 안(N3)은 사용자가 "복잡해진다"며 버림).

## 웹 푸시 메모 (12-07 밤, 조율 전)
- 브라우저 지원(사용자 질문 "크롬에서만?"에 답한 것): 표준 Push API + 서비스 워커 + VAPID라 서버는 한 방식, 브라우저마다 자기 푸시 서버(FCM·Mozilla·APNs 등)로 전달. PC Chrome·Edge·Firefox·Opera = 브라우저가 (백그라운드로라도) 켜져 있어야, 꺼져 있으면 켤 때 받음 · Mac Safari = macOS 13+ · 안드로이드 = 닫아도 받음 · iOS·iPadOS = 16.4+ **홈 화면 앱으로 추가해야**(탭에서는 안 됨) · Brave = 기본 꺼짐(설정)
- 구독은 브라우저·기기마다 따로(각각 "알림 받기" 허용) -> 구독 테이블 = 사용자 1 : 구독 N, 서버는 그 사용자의 구독 모두에 보냄. 사이트 허용·OS 알림 설정(집중 모드 등)이 켜져 있어야 보임. HTTPS 필요(test1~3·집 서버 이미 HTTPS)
- 구독 = **기기 하나의 브라우저 프로필 하나**(계정 동기화된 Edge라도 기기가 다르면 endpoint가 다름, 같은 프로필의 탭 여러 개 = 1개). 받는 값 = `endpoint` + `p256dh`·`auth`(본문 암호화). 보낼 때 404·410 = 그 구독 지움. **VAPID 키 한 쌍은 한 번 만들면 바꾸지 않음**(바꾸면 모든 구독 무효) -> test3·집 서버 env에 두고 백업
- **N5(구독 주인) = ③ 로그인 세션에 묶음**(12-07 밤 사용자 "(3)이 좋을 것 같네"): 같은 브라우저 프로필은 누가 로그인해도 endpoint가 같음 -> `endpoint` 유일, 구독 행에 `user_sessions` 세션을 같이 저장. 세션이 끝나면(로그아웃·만료·다른 기기에서 끊기 = `SESSION:END`) 구독도 지움 + 같은 endpoint로 다른 사람이 등록하면 주인을 바꿈(A의 알림이 B에게 보이지 않게). 버린 안: ① 마지막 로그인만(창만 닫고 가면 남음)·② 로그아웃만·"다른 기기 로그인 = 나머지 끔"(PC와 폰 둘 다 받기를 막음)
- 원래 BACKLOG 줄·N1(명령 끝 판정)·N2(받는 사람 범위)·N4(눌렀을 때) → `CURRENT.md` "열린 질문"·"하던 일"

## 사용자 결정 (12-06)
| 번호(이름) | 결정 |
|---|---|
| E1(누구의 설정) | shell을 **실행한 사람**의 프리셋을 넣음(장비 주인 것 아님 — 방문자가 `env`로 주인 토큰을 보는 일 막기) |
| E2(설정 범위) | 사람마다. 이미 열린 shell에는 안 들어가고 새로 실행할 때 그때 값을 읽음 |
| E3(비밀 값) | 비밀 표시 **없음**. 탭에 값이 그대로 보임(터미널에서 `echo`로 어차피 보이므로 가릴 이유 없음, 사용자) |
| E4(덮어쓰기) | **(나) 추가만**: worker 환경에 이미 있는 이름은 그 장비에서 건너뜀. 탭에서 이름을 칠 때 **바로 확인**(접속 중인 내 장비들이 알려 준 env 이름 목록과 비교, 값은 안 받음) + 실행 때 worker가 한 번 더 거름(꺼진 장비 대비). `NEXUS_*`·`TERM`은 이름 자체를 막음. 사용자 걱정 = supervisor·worker 환경을 덮어씀 → 넣는 env는 새 shell 프로세스에만 들어가므로 서버 자신은 안 바뀜 |
| E5(프리셋) | 프리셋 = 이름 + 변수 여러 개(변수마다 켜고 끄기). 프리셋마다 **기본** 표시 → 그냥 실행할 때 기본 프리셋 전부 넣음. 실행 메뉴의 **프리셋 골라 실행**은 기본 설정 대신 고른 것만 |
| E6(이름 겹침) | 탭의 프리셋 목록에서 **위쪽이 이김**(순서 = 끌어서 바꿈). 진 쪽 줄에 `가려짐 · <이긴 프리셋>` |
| E7(메뉴 위치) | 폴더 카드 **스크립트 노드 ⋮**와 장비 디렉토리 카드 **파일 ⋮** 둘 다, `선택` 바로 아래 `프리셋 골라 실행…`. 지금 있는 `▸ 실행` = 기본 프리셋으로 실행 |
| E8(고르는 창) | 기본 프리셋을 **미리 체크**, 거기서 빼고 더함. `기본으로 되돌리기` 버튼 |
| E9(다시 실행) | 지금 앱에 "끝난 터미널 다시 실행" 기능이 없음 → 정할 것 없음. 생기면 다시 정함 |
| 관리 위치 | 모아 보기 카드(루트 카드)에 **`환경 변수` 탭**(설정 패널 아님). 이 카드는 구역 위에 있어도 주인만 보임 |
| 시안 | https://claude.ai/artifact/QNziEYSMwwoEp3b2xCApvj (Design 캔버스, 화면 ①탭 ②메뉴 ③고르는 창(눌러 볼 수 있음) ④터미널) — 사용자 "시안대로"(12-06). 시안에서 정한 것: 값 고치기 = 변수 ⋮ `값 수정`, 프리셋 ⋮ = `이름 변경`·`복제`·`삭제`, 탭 맨 아래 "그냥 실행할 때 들어가는 변수 N개" 요약. 시안의 `새` 표시는 실제 메뉴에 안 넣음 |

## 꼭 지킬 것 (코드 조사 12-06)
- **process 행에 사용자 env를 저장하지 않는다.** `processes.env`는 그 터미널을 볼 수 있는 모두(방문자 포함)에게 응답으로 나감(`cmd/supervisor/router/processDto.go:19` `Env`). 그래서 넣는 곳 = worker로 실행을 보내는 한 곳 `cmd/supervisor/router/process.go:85` `entry.Spec()` 바로 뒤
- worker는 이미 받은 env를 자기 환경 뒤에 붙임(`cmd/worker/router/process.go:123` `os.Environ() + body.Env + TERM`). Go `exec.Cmd`는 같은 이름이면 **뒤 값**을 씀 → 추가만(E4)은 worker가 `body.Env`에서 자기 환경에 있는 이름을 빼서 지킴(Windows = 대소문자 무시)
- 옛 worker(이름 목록을 안 알리는 worker)에는 desk가 사용자 env를 **보내지 않음**(안전한 쪽)

## 구현 (12-06, 빠른 진행안 — 서버 = 메인, 프론트 = Opus herdr 칸, 커밋 `68ca40e`·머지 `e35d7d8`)
| 쪽 | 파일 | 요점 |
|---|---|---|
| DB | `internal/supervisor/db/migrations/00008_env_presets.sql`, `query/envPresets.sql` | `env_presets`(user_id·name·is_default·sort, 이름 겹침 확인은 대소문자 무시 = T3) · `env_vars`(preset_id·name·value·enabled, `(preset_id, upper(name))` 유일, 이름 형식·값 4096바이트 CHECK) |
| API | `cmd/supervisor/router/envPreset.go` | `GET/POST /env-presets` · `PATCH/DELETE /env-presets/:id` · `POST /:id/copy`(원본 바로 아래, "… 복사") · `PUT /env-presets/order {ids}`(전부) · `POST /:id/vars` · `PATCH/DELETE /env-vars/:id` · `GET /env-presets/devices`(내 접속 instance의 env **이름**, null = 옛 worker). 남의 id = 404, 겹침 = 409, 프리셋 32·변수 64 |
| 실행 | `processApi.go`·`workerExec.go` `presetIds`(없음 = 기본, 배열 = 그것만, 남의 id = 400, **편집 제외**) -> `requireRunEnv`(EndTx 전) -> `Exec/ExecFile/launch(..., userEnv)` -> `ProcessSpec.UserEnv` | `runEnv` = 목록 순서로 앞이 이김, 이름 대소문자 무시, 꺼진 변수 뺌(`envPreset_test.go`) |
| worker | `cmd/worker/router/userEnv.go` | 접속 때 `RegisterRequest.EnvNames`(이름만) -> desk `workerEnv`. 실행 때 `addOnlyEnv`(worker 환경에 있는 이름 건너뜀, Windows 대소문자 무시, 로그 `[WORKER-EXEC] 환경 변수 프리셋 건너뜀`). 옛 worker는 `UserEnv`를 몰라 안 넣음 |
| 프론트 | `src/feature/env/`(api·queries·util+시험·`EnvTab`·`EnvTextDialog`·`PresetPick`), `RootCardBody`(탭 `env`), `cardActs`(`execScriptPreset`·`execFilePreset`), `process.api`(`presetIds`), `rules.ts`·`FolderCard`·`DeviceCard`·`EntryGrid`(⋮ `프리셋 골라 실행…`), `pages/Table.tsx`(PresetPick) | 시험용 data 속성 표 = scratchpad `user-env-front-report.md`(세션 한정) |

### 구현 중 정한 것
- 탭의 `가려짐` = **그냥 실행 기준**(기본 프리셋끼리 위쪽이 이김). 기본 아닌 프리셋 변수는 꺼짐·장비 경고만. 고르는 창은 체크한 것끼리 (메인 정리, 칸 첫 판은 목록 전체 기준이라 실제로 들어가는 변수가 가려짐으로 보였음)
- 탭 4개가 240px에 안 들어가 탭 줄 가로 스크롤 · 프리셋·변수 삭제 앞 확인 창(앱 창) · 옛 worker 장비 = "확인 불가(worker 업데이트 필요)" 한 줄 (칸이 넣음, 사용자에게 알림)
- T1(아래로 끌기) 재발 방지: 손잡이 `setPointerCapture`는 아래로 끌 때 React가 줄을 다시 끼우며 풀림 -> 끄는 동안 window pointer 이벤트(`EnvTab.tsx` 주석)
- T2(회색 원) = 버그 아님: 시험 스크린샷이 펼치기를 누른 직후(물결 효과 도중)였음, 1.5초 뒤 ripple 0개
- 확인 못 한 것(사용자 test1 확인 몫): 폰에서 끌기, 폰 폭 고르는 창, Windows worker

### 시험
- 새 시험 `scripts/check/f9-userenv.mjs`(묶음 tab·check·run·privacy·visitor·phone, `ONLY=tab,check`로 묶음 고름, 스크린샷 `out/f9/`). 결과: 첫 판 204/206 → 고침 뒤 tab 58/58·check 56/56. API smoke = scratchpad `envsmoke/smoke.py` 38/38(세션 한정)
- 배포 영향: **마이그레이션 00008 + worker 변경**(`RegisterRequest.EnvNames`·`ProcessSpec.UserEnv`) -> 집 서버 묶음에 worker.exe 꼭 같이

# history — shell 환경 변수 프리셋 (작업C)

> → REF `REF-user-env.md` · → `CURRENT.md`

## 2026-12-06
- 사용자 "웹 푸시(알림) 기능을 넣을 수 있나?" → 조사: 서비스 워커·manifest·알림 코드 없음, HTTPS는 있음, 아이폰은 홈 화면 설치(iOS 16.4+) 필요, VAPID 키(env)·구독 테이블(마이그레이션) 필요
- 사용자 방향: 주 목적 = 명령(AI 작업)이 끝났을 때 알림, 받을 사람·내용 자유 API + shell 실행 때 env로 API 알려 줌 + AI가 알릴 창구. 토큰은 터미널마다 자동 생성(N3) 대신 사용자가 만들어 관리, **shell에 넣을 env를 미리 설정**하는 기능 제안 → 이것부터
- 조율 E1~E9 → `REF-user-env.md` 결정 표. 코드 조사 중 `processes.env`가 방문자 응답에 나가는 것 발견 → process 행 저장 금지
- 시안 Design 캔버스 https://claude.ai/artifact/QNziEYSMwwoEp3b2xCApvj (화면 4장 + 메모 2장) → 사용자 "시안대로"
- 사용자 "빠른 진행안" -> 브랜치 `feat/user-env`. 프론트 = herdr 칸 w7:p6 Opus(`userenvfront`, 지시문 scratchpad `user-env-front.md` — API 계약 표 포함) / 서버 = 메인 직접
- 서버 구현(메인): 마이그레이션 `00008_env_presets.sql`(env_presets·env_vars, 변수 이름 대소문자 무시 유일), `query/envPresets.sql` + sqlc, `router/envPreset.go`(CRUD·복제·순서·`GET /env-presets/devices`·`runEnv`), `processApi.go`·`workerExec.go` `presetIds`(편집 제외) -> `launch(..., userEnv)` -> `ProcessSpec.UserEnv`(process 행에 저장 안 함), `RegisterRequest.EnvNames` -> desk `workerEnv`(workers와 같은 수명), worker `userEnv.go` `addOnlyEnv`(Windows 대소문자 무시, 건너뛴 이름 로그) + 접속 때 `envNames()`
- 확인: go build·vet, go test(desk·worker 전체, 새 `TestRunEnv`·`TestAddOnlyEnv`·`TestEnvNamesHasNoValues`), Windows worker 빌드, 개발 desk 8022 재시작(goose v8) + desk worker 재시작, API smoke(scratchpad `envsmoke/smoke.py`) 38/38 — 기본/고름/빈 배열/위쪽이 이김/꺼진 변수/HOME 건너뜀/process 응답에 값 없음/남의 id 404·400
- 프론트(Opus 칸, 9분): `src/feature/env/`(api·queries·util+시험·EnvTab·EnvTextDialog·PresetPick), RootCardBody 탭 넷(240px라 탭 줄 가로 스크롤), cardActs `execScriptPreset`·`execFilePreset`, process.api `presetIds`, 폴더·장비 ⋮ `프리셋 골라 실행…`, Table에 PresetPick. typecheck·vitest 292. 칸이 넣은 것 = 프리셋·변수 삭제 확인 창, 옛 worker는 "확인 불가" 한 줄
- 메인 정리: 탭 `가려짐` 기준 = 그냥 실행(기본 프리셋끼리, 위쪽이 이김), 기본 아닌 프리셋은 꺼짐·장비 경고만(`EnvTab.tsx` rows) — 칸 처음 판은 목록 전체로 따져서 기본 위에 기본 아닌 프리셋이 있으면 실제로 들어가는 변수가 `가려짐`으로 보였음
- 시험 = 같은 칸 w7:p6 Sonnet xhigh(`userenvtest`, 지시문 `user-env-test.md`, 새 `f9-userenv.mjs` + f8·f4·f5·f2 회귀)
- 시험(Sonnet xhigh): f9 206 중 204(tab 2 FAIL = 아래로 끌기), 회귀 f8·f4·f5·f2 = 알려진 낡은 실패만(시험 쪽 고침: 탭 셋 -> 넷, f4-shared 스크롤 칸 `.last()`, f4-folder 꺼진 메뉴에 `execPreset`). 메인이 스크린샷에서 회색 원 발견
- 고침(사용자 "진행", Opus 직접): T1(아래로 끌기) = 손잡이 `setPointerCapture` 대신 끄는 동안 window pointer 이벤트(아래로 끌면 React가 줄을 다시 끼워 캡처가 풀렸음) · T3(프리셋 이름 대소문자) = 겹침 확인 `lower(name)`(사용자 "막기") · T2(회색 원) = 펼치기 물결 효과 추정, 다시 시험에서 확인만. 다시 시험 = w7:p6 Sonnet high(`user-env-retest.md`)
- 다시 시험(Sonnet high, `ONLY=tab,check`): tab 58/58 · check 56/56 · 오류·정리 5/5, typecheck·vitest 292. T1(아래로 끌기) 두 칸·맨 아래·맨 위 모두 저장·새로고침 유지 · T2(회색 원) = 누르고 1.5초 뒤 ripple 0개, 원 없음(`out/f9/ripple-after.png`) → 앞 스크린샷이 누른 직후 물결 효과 도중이었을 뿐, 버그 아님 · T3 대소문자만 다른 이름 만들기·변경 409, 자기 이름 대소문자만 바꾸기 200. **작업C 시험 끝 → 사용자 test1 확인·커밋 물음**

## 2026-12-06 저녁 — 마감
- 사용자 test1 확인 뒤 "커밋 머지 배포까지" -> 커밋 `68ca40e`, master 머지 `e35d7d8` · test3 16:25 `261206-userenv`로 교체 · 집 서버 묶음 `build/home-update/261206-userenv`(배포 = 사용자) → `REF-home-deploy-updater-1204.md` "12-06 저녁 환경 변수 프리셋 묶음"

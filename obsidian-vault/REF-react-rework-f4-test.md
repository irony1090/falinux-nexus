# REF — React 탁자 프론트: F4-6(시험) 저장소 시험 스크립트·찾은 것

> → `REF-react-rework-f4-build.md`(구현·칸 셋 결과·공용 고침·F4-5(끌기)) · `REF-react-rework-f4.md`(약속) · `REF-react-rework-f3-build.md`(f3 시험 환경 짜임) / → `history/react-rework-cards.md` · `CURRENT.md`
> 2026-12-02 저녁. 지시문 = scratchpad `f4/brief-f4-6.md`(Claude), 작성 = herdr 칸 `f4-test`(Sonnet xhigh, 49분). 다시 돌리기 = 칸 `f4-rerun`(Sonnet high, `f4/brief-f4-6-rerun.md`)

## 스크립트 (`apps/frontend-react/scripts/check/`, 합 2,871줄)

| 파일 | 줄 | 담은 것 |
|---|---|---|
| `f4-cards.mjs` | 131 | 실행기, 콘솔 오류·정리 확인, 요약 |
| `f4-env.mjs` | 260 | 격리 환경: 임시 DB `nexus_f4cards_tmp` · desk 5051 · vite 5062(`--bypass-lock`) · 시험용 worker 장비 `f4-chk` · 장비가 볼 파일 생성(ffmpeg로 영상) |
| `f4-lib.mjs` | 228 | 공용 도우미(로그인·API·끌기·터치 CDP) |
| `f4-folder`·`-device`·`-viewer.mjs` | 481·463·464 | 카드 묶음(칸 셋 스크립트를 격리 환경으로 옮김) |
| `f4-shared`·`-drag`·`-edit.mjs` | 298·471·75 | 공용 고침 1~8, 끌기(F4-5), 미룬 9(편집 창) |

- 실행: `cd apps/frontend-react && node scripts/check/f4-cards.mjs`(약 335~355초). env = `ONLY=folder,device,viewer,shared,drag,edit` · `KEEP=1` · `SHOTS=1` · `SUPERVISOR_BIN`·`WORKER_BIN`(빌드 건너뜀)
- 개발 환경(8021·8022·`desk-dev`)을 안 씀 -> 개발 데이터에 기대지 않고 다시 돌릴 수 있음. 5051·5062를 쓰므로 `f2-desk`·`f3-term`·`*.py`와 동시에 돌리지 않음
- ffmpeg가 없으면 `viewer`·`drag`의 영상 항목 6건을 건너뜀으로 셈

## 결과 (12-02, 최종 코드로 두 번 돌려 같음)

| 묶음 | 통과 | 실패 | 건너뜀 |
|---|---|---|---|
| `folder` | 114 | 0 | 0 |
| `device` | 95 | 0 | 0 |
| `viewer` | 80 | 0 | 0 |
| `shared` | 42 | 0 | 1(누를 수 없는 `DgLbl`에 `title`·`data-*`를 쓰는 화면이 없음) |
| `drag` | 73 | 0 | 0 |
| `edit` | 10 | 0 | 0 |
| 오류·정리 확인 | 5 | 0 | 0 |

- 지시문보다 더 넣은 것: 끌기-Q2(스크립트를 빈 곳에)·Q3(섞인 놓기)·Q4(여러 칸 끌기), F4-Q3(같은 파일 카드), 단계 20·30
- 흉내로 본 것: 장비 끊김(worker를 끄지 않고 응답·신호를 바꿈), 방문자 단계(응답의 `level`을 바꿈)
- 안 본 것: 미등록 process 가져오기 성공, 인스턴스 둘 이상 고르기 창, 삭제·붙여넣기 부분 실패, 실기기 터치, Firefox, Windows 장비
- 판정을 바꾼 곳: 목록 자동 스크롤은 처음 "4초 안에 60px"이었으나 500칸 목록에서 실패 -> 약속에 속도 값이 없어 "계속 늘어나는지"로 바꾸고 속도는 매번 NOTE로 찍음

## 찾은 것 (시험은 실패로 세지 않음, 고치기 전 사용자 확인)

| 이름 | 무엇 | 원인 추정 |
|---|---|---|
| 시험-F4-1(끄는 동안 느림) | 끄는 동안 초당 프레임 = 40칸 15, 500칸 3(끌지 않을 때 62). 자동 스크롤 500칸 장비 14~18px/s, 40칸 폴더 143~199px/s(설계값 60fps면 약 540px/s). 개발 빌드·headless 실측 | 제품. `cellDrag.ts`가 포인터 이동·프레임마다 `dragView`를 새 객체로 바꾸고, `DeviceCard.tsx`·`useFolderDrag.ts`가 값 전체를 구독해 칸 전부를 다시 그림 |
| 시험-F4-2(스크립트 노드에 장비) | 스크립트 노드에 `deviceKey`를 PATCH하면 500(400이어야 함). 화면에서는 이 요청을 못 보냄 | 서버. DB 제약 `nodes_check1`(장비는 폴더만) 위반을 먼저 거르지 않음 |
| 시험-F4-3(내 루트의 스크립트) | 루트 카드 "내 루트" 탭에서 루트 바로 아래 스크립트를 누르면 늘 "장비가 지정된 폴더가 없습니다" | 설계 확인 필요. 루트 바로 아래 스크립트는 장비를 가질 수 없어 실행될 수 없음 |
| 시험-F4-4(취소된 요청 패닉) | 요청 중 화면을 옮기면 desk 로그에 `context canceled` 패닉 500(가끔) | 서버 로그·오류 처리 |

## 다시 돌리기 (12-02 저녁, 칸 `f4-rerun`, 로그 = scratchpad `f4/rerun3/`)

| 스크립트 | 결과 | 지난 결과와 차이 |
|---|---|---|
| `f2-desk.mjs` | 217 · 198 · **실패 19(재현)** | 지난 157/157 뒤 이름 묶음 +60 |
| `f3-term.mjs` | 185 · 184 · 건너뜀 1 | 같음 |
| `cards.py` | 543 · 540 · 건너뜀 3 | 이름 묶음만큼 늘어남 |
| `procs.py` | 182 · 178 · 건너뜀 4 | 같음 |
| `zones.py` | 1,422 · 1,420 · 건너뜀 2 | 이름 묶음만큼 늘어남 |
| typecheck · vitest | 통과 · 183/183 | 같음 |

- 시험-F4-5(`f2-desk`가 F4 화면을 못 따라감, 19건 전부 시험 쪽): name 14(폴더 카드 자동 제목이 이제 폴더 이름) · move 1(폴더 카드 몸통 = `data-board-ui`라 몸통 끌기가 카메라를 안 옮김, 의도) · cam 1(누르는 점 `headPoint` = 머리 띠 왼쪽 +56px가 길어진 제목 글자 위 -> 이름 고치기가 열림. 빈 자리 두 번 누름 항목은 통과해 제품은 정상, Claude 확인) · keys 2(루트 카드 새 버튼이 `button` 선택자에 잡힘) · error 1(F4 카드가 시험 장비 `f2chk-dev`의 worker를 불러 409)
- 남은 임시 DB `nexus_fv_tmp`·`nexus_vv_tmp`·`nexus_member_tmp`·`nexus_api_tmp`는 이번 스크립트들 것이 아님(옛 파트), 건드리지 않음

## 고친 것 (12-02 밤, 사용자 "1,2 추천대로" = 다섯 다 Opus 직접 · 시험-F4-3 = (가))

| 이름 | 고친 곳 | 결과 |
|---|---|---|
| 시험-F4-1(끄는 동안 느림) | `cellDrag.ts`: 칩 자리를 따로 둔 store `dragPos`(칩만 구독, 자리는 `style`로 — sx면 움직일 때마다 새 CSS 클래스), `judge`는 to·into·copy가 같으면 안 알림 · `useStore.ts` `useStoreSel(store, sel)`(원시값이 바뀔 때만 다시 그림) · `DeviceCard`·`useFolderDrag`가 자기 카드 몫만 구독 | 자동 스크롤 폴더 40칸 143~199 -> 554px/s, 장비 500칸 14~18 -> 538px/s(설계값 약 540) |
| 시험-F4-2(스크립트 노드에 장비) | `router/node.go` `patchNode`: DB CHECK 전에 종류 검사(장비 = 폴더만, 내용 = 스크립트만 -> 400) | go build·vet·test 통과 |
| 시험-F4-3(내 루트의 스크립트) | `RootCardBody.tsx` `RootList`: 루트 스크립트 = 흐림(`rowSx(true)`), 누르면 `openScriptEdit`(단계가 편집 미만이면 읽기 전용) · 시험 `f4-shared.mjs` 기대값 고침 | `shared` 44 · 건너뜀 1 |
| 시험-F4-4(취소된 요청 패닉) | `router/tx.go`: 요청 ctx가 끊겼으면(`canceled`) 롤백 실패를 로그에 안 남김. 원인 = pgx가 취소된 ctx의 연결을 닫아 롤백이 "conn closed"(PostgreSQL이 연결과 함께 트랜잭션을 버려 무해) | `f4-cards` desk 로그 NOTE 사라짐 |
| 시험-F4-5(`f2-desk` 따라가기) | `f2-desk.mjs`: 자동 제목 = 폴더 이름, 루트 카드 탭(`button:not([data-tab])`), 장비 줄 정규식, 몸통 끌기 = 카메라 그대로, 두 번 누름 = 제목 오른쪽 빈 자리, worker 없는 장비의 409 거름 | 아래 |

- 다시 돌림(규칙 = 전체 한 번 + 실패 묶음만 다시, 12-02 사용자): `f4-cards` 422 · 421 · 건너뜀 1 · 실패 0(275초) · `f2-desk` 217 · 216 · **실패 1**(157초) · vitest 183 · tsc 통과
- 시험-F4-6(방문자 폴더 카드 runs 404): `f2-desk` `error` — 방문자 C 화면의 카드 K1(노드 2)이 시험 중 구역 밖으로 옮겨진 순간, 아직 떠 있던 카드가 `GET /nodes/2/runs`를 한 번 더 불러 404. 처음엔 "방문자는 노드를 못 읽음"으로 보고해 사용자가 (가)(서버가 카드로 판정) 승인 -> Claude가 다시 보니 `node_permission`이 이미 구역 안 카드(`cards.root_node_id` 조상 + `zone_members`)로 판정함 -> 서버는 안 고치고 `f2-desk` 거름 줄(방문자 + `/nodes/:id/runs` + 404) 하나. `ONLY=visitor` 28/28. 전엔 409 줄에 가려 안 보였음
- 시험-F4-7(`f2-desk` 멈춤): 기계 부하 9일 때 `cam` 묶음에서 출력 없이 멈춰 5분 제한에 걸림(두 번, 멈춘 자리 = 축소 지도 확인 뒤). 부하 5에서 전체·`ONLY=cam` 네 번은 재현 안 됨, 원인 못 찾음 -> BACKLOG(사용자 "추천대로")
- dev desk(8022, `go run`)는 14:39 뒤 다시 안 띄움 -> 서버 고침(시험-F4-2·4)은 격리 환경 시험에만 들어감, 개발 desk엔 다시 띄울 때 들어감

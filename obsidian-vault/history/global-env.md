# history — GE(전역 환경 변수)

> → `REF-global-env.md` · → `CURRENT.md`

- 12-14: 조율(GE-1~4, 파트 1 진행 중) → 파트 1 마감 뒤 계획(빠른안, 시안 먼저) → 시안(켬/끔 추가, 서버 값엔 없음) "맘에 든다" → `feat/global-env`: 약속 파일 · 서버(`00013_global_env`·`globalEnv.go`·`shellEnv`, ge-smoke 32 통과) · [변수](GE-d) 내가, 화면 카드(GE-c) herdr 칸 `ge1`. REF-public-page가 10.1k라 GE 절을 이 파일 쌍으로 분할
- 12-14 저녁: 화면 칸 `ge1` 끝(vitest 554) → 합쳐 눈 확인(`ge-shot` 13 통과·`ge-zoom` 100%) → 편집 카드가 페이지 목록을 덮음 발견 → 사용자 "직접 고쳐줘" → `placeFree`(+시험 3) → 개발 서버 다시 켬(오전 재부팅으로 꺼져 있었음, 개발 DB v13) → 사용자 test1 직접 봄 → 요청 2건: AF(접으면 따라옴, (나) 확정)·AM(관리 탁자 이동·선택 모드, 위치 판 없음·알약 사용자 탁자처럼) → 계획 제시, Q14(빠른안?) 답 전 `/vault`
- 12-14 밤: Q14 = 빠른안 → AF(`pullBelow`)·AM(`AdminDesk`에 모드) 내가 + f7 스크립트 칸 `am1` 동시 → am-shot 통과 → f7 1차 mode 16 실패(AM-B1 간이 이동·AM-B2 폰 알약 겹침) + MB1(메뉴 click 샘, 전부터) 발견 → 사용자 "진행"·(가) → 고침 → f7 2차 칸 `am2` 모두 통과 → 같은 날 H2(터미널 WebGL) 마감·`INDEX-term-webgl.md`로 접음 → **GE 파트 마감**: 코드 `243fc0d`, dev에 `--no-ff` 머지(push 안 함)
- 12-30: 사용자 "supervisor에서 무조건 들어가는 환경변수들도 추가가 되야할것같아" -> "한곳에서 관리하도록 하면 좋을듯" -> `shellVars` 표(`2d6dd47`), 관리자 화면 4줄. f7 env 82/82·f15 api 35/35·vitest 643·빌드본 f21(86/87, 실패 1 = 시험이 화면 표시 순서를 엄격히 봄 -> 시험 고침)

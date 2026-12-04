# history — React 탁자 프론트: 관리 탁자(F7(관리·업데이트·계정 화면))

> → `REF-react-rework-f7.md`(약속·구현·시험) / ← `history/react-rework-cards.md`(F2~F6 카드 이력, 12-03 밤 F7부터 여기로 나눔) / → `CURRENT.md`

## 2026-12-03 밤 — F7 조율·F7-1(관리 탁자 틀)·카드 셋·시험 (Opus 직접 + 칸 `f7-member`·`f7-updater`·`f7-test`·`f7-rerun`)
- 사용자 "다음 단계도 탁자 + 카드 형태면 좋겠는데" -> F7-Q1(관리 카드 자리) = 관리 전용 탁자 · F7-Q2(배치 저장) = 주소 `?t=` · F7-Q3(카드 단위) = 옛 타일 하나 = 카드 하나 · F7-Q4(목록 카드)·Q5(계정 화면 = 창)·Q6(새 카드 자리 = 서버 탁자 자리 규칙) = 추천대로 · 진행 = 빠른 진행안
- F7-1(관리 탁자 틀, Opus 직접): `src/feature/admin/*`(spec·adminUrl·adminDesk·AdminDesk·AdminFrame·adminLinks) · `feature/desk/place.ts`(서버 place.go 옮김) · `CardFrame`에서 `FrameShell` 뗌 · 라우트 `/devices`·`/admin`·`/updater` + 권한 로더 · 계정 메뉴에 계정·관리 페이지 줄
- F7-2(내 장비·관리자 카드) + F7-4(계정 창) = 칸 `f7-member`, F7-3(업데이트 카드) = 칸 `f7-updater`(둘 다 Sonnet xhigh, 동시). 둘이 같이 찾은 틀 버그(맨 위가 아닌 카드 마우스 첫 클릭 사라짐) -> 합치며 고침(그리는 순서를 키 순서로 고정). 회원 카드 처음 높이 528(Claude)
- F7-5(시험) = 칸 `f7-test`: 새 `scripts/check/f7-admin.mjs` 447 중 445 · 실패 2(시험-F7-1(관리 탁자 크기 조절 안 됨)) · `f2-desk` 217/217 -> 사용자 "진행" -> `canResize` 한 줄 고침 -> 칸 `f7-rerun`(Sonnet high) `ONLY=frame` 104/104. 마지막 상태 448/448
- 커밋 전. F6은 같은 밤 `a4c0eef`로 브랜치에 커밋(사용자 "커밋"), `.gitignore`에 `__pycache__/` 더함
- F7-6(실기기) 부탁 직후 test1이 안 열림: 이 PC가 바깥과 TCP 연결을 못 맺음(유선·무선 둘 다, ping은 됨, SYN에 응답 없음, NetworkManager "limited"). 서버(8011·8013·8022)는 이 PC 안에서는 정상. 사용자에게 다른 기기 확인·`nft` 규칙 확인을 부탁함
- 12-03 밤 늦게 네트워크 돌아옴 -> F7-6(실기기) 1~8 통과(사용자 폰). 사용자: 계정 창에 옛 설정(경로 줄 아래로)이 없다 -> **F7-7(설정·계정 창 보강)** 조율 F7-Q8(설정 범위)·F7-Q9(여는 곳)·F7-Q10(두 겹) "모두 추천대로", 접속 기록 쪽 넘김 같이, 알림 버튼 = BACKLOG "탁자 알림"
- 12-03 밤 ~ 12-04 새벽 F7-7 구현(Opus 직접): 설정 두 겹 저장소·설정 탭·경로 줄 아래(`CardScroll` column-reverse)·접속 기록 5개씩. 시험 칸 `f7-77`(Sonnet xhigh) 새 묶음 settings 83·barat 52 -> 시험-F7-7-1(계정 묶음 눌림 표시)·2(낮은 카드의 후보 목록) 고침 -> 다시 돌리기(Sonnet high) 통과, 새로 시험-F7-7-3(오류 줄 뒤 ↑ 강조 가림)
- 12-04 시험-F7-7-3 고침(목록에 `position: relative`) + `f4-barat` 항목 2개 -> barat 54/54(고침 빼면 실패 확인). 실기기 확인 대기, 커밋 전 → `REF-react-rework-f7-7.md`
- 12-04 아침: 재부팅(09:55)으로 꺼진 desk 8022·desk worker·test1 vite 8011 다시 띄움(옛 scratchpad 사라짐) · Q1(전송 알약 겹침) = BACKLOG "폰 전송 알약 겹침"(사용자 "추천대로") · **F7-7 실기기 1~4 통과** -> F7 마감 커밋 여부 물음

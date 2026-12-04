# REF — React 탁자 프론트: F7-7(설정·계정 창 보강)

> → `REF-react-rework-f7.md`(F7 약속·F7-1~6) · `history/react-rework-admin.md` / → `CURRENT.md`

## 조율 (12-03 밤)
- 사용자: F7-6 1~8 통과 뒤 "계정창에서 설정이 없더라?(디렉토리 카드의 주소바를 하단으로)" -> 옛 Vue 설정 탭 항목 = **메뉴 줄 위치**(`tileBarAt` 위/아래) 하나, 두 겹(계정 = 서버 `/settings` + `SETTINGS:UPDATE` · 이 브라우저에서만 = 우선, 로그아웃 때 지움). desk 서버에 이미 있음 -> 프론트만
- 답(사용자 "모두 추천대로"): F7-Q8(설정 범위) = 메뉴 줄 위치만(앱 전체 단축키 끄기는 필요할 때) · F7-Q9(여는 곳) = 계정 알약 메뉴에 "설정" 줄, 같은 창 "설정 | 계정" 탭 · F7-Q10(두 겹) = 유지
- 계획: F7-7a(설정 저장소, 옛 `apps/frontend/src/feature/settings/store/settings.store.ts` 옮김) · F7-7b(설정 탭) · F7-7c(경로 줄 아래로 = `feature/desk/component/dir/CardBody.tsx` `CardScroll`, 폴더·장비 카드) = Opus 직접 · 시험 = `f7-admin` 계정 묶음·`f4-cards` 폴더 묶음에 항목 추가, Sonnet xhigh herdr 칸
- 같이 나온 것(조율 중): ① 계정 창 "로그인한 기기"가 많으면 쪽 넘김 — 목록 = 살아 있는 세션 전부(서버 `ListUserSessions`, 30일 지나면 사라짐), 개발 DB엔 headless 로그인으로 수십 개 ② 알림 버튼 없음(사용자 "탁자형태가 달라졌으니 그건 나중에 조율" -> BACKLOG "탁자 알림") — 옛 것 = 푸터 종 "위치 알림"(`tileNotice.store.ts`, 서버 `TILES:NOTICE` BIND·ATTACH·NO_PLACE·PIN_MOVED = 타일 자리 이벤트, 탭 메모리). desk 서버엔 이 알림이 없음(탁자 모델에선 뜻이 달라짐 -> 새 설계)
- **구현(12-03 밤, Opus 직접, 사용자 "정해진것들 진행")**: `src/feature/settings/`(`settings.util.ts` 항목 표·두 겹 합치기 · `settings.store.ts` 저장소·`bindSettings`(bootstrap) · `settings.api.ts` · `SettingsPanel.tsx`) · `accountUi.store.ts` 열림 = 탭(`openAccount(tab)`·`openSettings`) · `DeskFooter` 메뉴 "설정" 줄 · `AccountDialog` 탭 + `LoginPager`(지금 기기 맨 위, 나머지 5개씩) · 줄 부품 `user/component/dialogParts.tsx`로 뺌 · `CardScroll` `data-bar-at`(bottom = column-reverse, 경계선·진행 막대 반대편) · `dir/barAt.ts` 컨텍스트 -> `PathInput` 후보가 위로
  - 시험 칸이 짚어 고침: 로그아웃은 auth를 먼저 바꾸고 userPrefs를 지움 -> `onAuth` 다시 읽기를 `queueMicrotask`로 미룸(안 그러면 지우기 전 값이 메모리에 남음)
  - 직접 확인 scratchpad `f7/settings.mjs` 10/10 · tsc 0 · vitest 238. 시험 = herdr 칸 `f7-77`(w7:p3, Sonnet xhigh, 지시문 scratchpad `f7-agents/f7-77.md`)
- **시험(12-04 새벽, 칸 `f7-77`)**: 새 묶음 `settings`(`scripts/check/f7-settings.mjs`, f7-admin 등록, 83) · `barat`(`f4-barat.mjs`, f4-cards 등록, 52). 결과 395 중 통과 393 · 실패 1 · 건너뜀 1(손님 메뉴 = f7-lib에 손님 준비 없음). 기존 account 41·folder 114·device 95 통과. 로그아웃 순서 고침 확인됨
  | 번호(이름) | 내용 | 원인(칸 추정, Claude 확인) | 고칠 곳 |
  |---|---|---|---|
  | 시험-F7-7-1(계정 묶음 눌림 표시) | 계정 값 없음 + 이 브라우저 = 아래 -> 계정 묶음도 "아래"가 눌림(다른 기기는 위) | `account.tileBarAt ?? value.tileBarAt`(value = 브라우저까지 합친 값). 옛 = 계정 ?? 기본 | `SettingsPanel.tsx` 한 줄 |
  | 시험-F7-7-2(낮은 카드의 후보 목록) | 카드 높이 약 302 미만: 아래 모드 = 후보 목록이 머리 띠에 62px 잘림 · 위 모드 = ↓로 내려가면 카드 속이 61px 밀려 입력칸이 안 보임(F7-7 전부터) | 후보 목록 `maxHeight: 240` 고정 + 강조 후보 `scrollIntoView`가 카드 스크롤까지 움직임 | `PathInput.tsx` |
  - 참고(안 셈): 저장 거절 때 안내 없이 되돌아감(옛과 같음) · 폰 390폭에서 전송 알약("실패 1")이 확대·축소 묶음 오른쪽을 가림(F7-7 무관, 12-04 사용자 "추천대로" -> BACKLOG "폰 전송 알약 겹침") · 실기기 키보드 안 봄(-> 아래 실기기에서 봄)
  - **고침(12-04 새벽, Opus 직접, 사용자 "두가지모두 진행")**: 시험-F7-7-1 = 계정 묶음 `layered(account)` · 시험-F7-7-2 = 후보 목록 높이를 카드 몸통 안 남은 자리로(최대 240·최소 56·배율 반영), ↓↑ 스크롤은 목록 안에서만. 다시 돌리기 = 새 칸 `f7-77`(Sonnet high, 지시문 `f7-agents/f7-77-rerun.md`, 앞 칸 free 66%라 새로 켬)
- **다시 돌리기(12-04 새벽, 칸 `f7-77` Sonnet high)**: settings 83 · 82 · 건너뜀 1(손님) · folder 114/114 · barat 52/52. 시험-F7-7-1 통과. 낮은 카드 추가 확인(높이 200·240·280, 배율 0.6·1·1.5, 위·아래) = 목록이 몸통 안 · 입력칸 안 밀림 · 강조 후보 보임 모두 통과(목록 높이 132/172/212)
  - **새로 찾음 시험-F7-7-3(오류 줄 뒤 ↑ 강조 가림)**: 오류 줄(`'m' 폴더가 없습니다`)이 뜬 채 후보 14개에서 ↓ 끝까지 -> ↑ = 강조 후보가 26px(오류 줄 높이) 어긋나 가려짐. 원인 = 시험-F7-7-2 고침의 `el.offsetTop`이 목록이 아니라 바깥 후보 상자 기준(목록 Box에 `position` 없음) -> 목록에 `position: 'relative'`(칸 제안, Claude 확인 = 맞음). 고치기 전 사용자에게 물음
  - **고침(12-04, Opus 직접, 사용자 "진행")**: 목록 Box에 `position: 'relative'`. `f4-barat.mjs` "아래: 후보가 많을 때"에 항목 2개 추가(없는 폴더 Enter = 오류 줄 + 후보 유지 · 오류 줄 있을 때 ↓ 끝 -> ↑ 처음 강조 보임) -> barat 54/54. 고침을 빼면 새 항목이 실패(↑ 6번 가림)함을 확인 = 시험이 이 문제를 잡음
  - 시험 스크립트 함정: 같은 글자를 `fill`로 다시 채우면 change가 안 일어나 강조가 남고, Enter가 후보를 고름 -> 다른 글자를 먼저 채움
- **실기기(12-04, 사용자 폰, test1)**: 설정 탭 -> 메뉴 줄 위치 "아래" -> 폴더 카드 경로 줄 아래 · 직접 입력 후보가 위로 · 가상 키보드와 겹침 없음 = 1~4 통과. F7-7 끝

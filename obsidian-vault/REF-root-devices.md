# REF — 모아 보기 카드 `내 장비` 탭 + 탁자의 내 장비 카드 (2026-12-05~06, 작업B, 마감)

> → 이력 `history/root-devices.md` · → `CURRENT.md` · 바탕 = `REF-member-ui.md`(내 장비 페이지) · `REF-device-move.md`(주소 일괄 변경) · `REF-react-rework-s1.md`(카드 종류 표)

## 사용자 결정 (12-05)
| 번호(이름) | 결정 |
|---|---|
| B-Q1(탭 내용) | 내 장비 페이지 목록 카드 그대로: 목록 + 검색(필터·줄 수·쪽 포함) + 주소 변경 + `장비 등록` |
| B-Q2(주소 변경 대상) | (다) 탁자에 열린 `장비 디렉토리` 카드의 instance만 |
| B-Q3(줄 누르면) | 내 장비 페이지처럼 장비 상세 카드 |
| B-Q4(상세 카드 자리) | (나) 탁자에 새 카드(서버 카드 종류 추가). 버린 안: 루트 카드 안 화면 바꾸기·창 |
| B-Q5(등록) | `장비 등록` 넣음 |
| 추천대로 정함 | 같은 장비 다시 누르면 있는 카드로 · 등록 뒤 같은 카드가 상세로(제자리) · 두 종류 모두 방문자에게 안 보임 |
| B-Q6(버튼 묶음) | test1 확인 뒤(12-05 밤): 아이콘만 있던 주소 변경 버튼이 버튼으로 안 보임 -> `[주소 변경][+ 장비 등록]` 한 묶음(찰떡, 오른쪽 벽). 내 장비 페이지·관리자 목록도 같이(틀 머리에서 몸통 맨 위 줄로 옮김) |
| B-Q2′(주소 변경 대상 고침) | 탁자에서는 **열린 장비 상세 카드의 장비(접속 중 instance 전부) + 열린 장비 디렉토리 카드의 instance**. B-Q2 (다)만으로는 상세 카드를 열어도 버튼이 안 켜져 헷갈림 |
| B-Q7(줄에서 장비 디렉토리) | `내 장비` 탭 줄 끝에 장비 디렉토리 열기. **(다) 폴더 없는 주인 전용 장비 디렉토리**(사용자 "폴더 지정이 필요없어, 내 장비에 등록돼 있잖아"). 버린 안: (가) 그 장비가 지정된 폴더를 찾아 매달기(미지정 장비 못 엶) · (나) 폴더 없는 공유까지 재설계 |

## 서버 (apps/core)
| 항목 | 내용 |
|---|---|
| 종류 `devinfo` 장비 상세 | `instance` 열 = 메인키(`#` 없음), 다른 참조 nil. `OwnerOnly`, 기본 480x432 · 최소 368x288 |
| 종류 `devnew` 장비 등록 | 참조 없음, `OwnerOnly`, 크기 같음 |
| 열기 | 기존 `POST /boards/:hash/cards`. OwnerOnly 종류 + 방문자 = 403(ServerOnly 검사 뒤). devinfo = `requireOwnDevice`(탁자 주인 장비만, 관리자도 남의 것 404) |
| 교체 | `POST /cards/:id/registered {mainKey}` -> 같은 행 `kind='devinfo'`, `instance=mainKey`, `state={}`(쿼리 `SetCardDevInfo`). 탁자 행 -> 카드 행 잠금, 잠근 뒤 종류 재확인. 404 주인 아님 / 400 devnew 아님 / 400 형식 / 404 남의 장비 |
| 방문자 새는 길 | `visibleToVisitor`가 OwnerOnly를 거름. **`workers.sql` 장비 상태 알림 받을 계정 쿼리가 `#` 없는 instance도 메인키로 맞춰 방문자에게 DEVICE:CHANGE가 갈 뻔함 -> `c.instance LIKE '%#%'`** |
| 남는 것 | 장비를 지워도 카드 행은 남음(DB 연결 없음) -> 프론트가 404면 닫음. 최소 크기 368x288 > 최소 구역 200x200 -> 작은 구역에 칸 맞춤 = 400 "구역이 좁아" 가능(`TestFitZone`은 OwnerOnly 제외로 고침) |

## 프론트 (apps/frontend-react)
- **재사용 방식**: 내 장비 페이지 카드(`feature/member/component/{DeviceCard,NewDeviceCard}`)는 관리 탁자 동작 `AdminDeskApi`(useAdminDesk: spec·cards·has·open·close·reveal·replace)만 부름 -> 서버 탁자에서 같은 인터페이스를 채워 주는 `feature/desk/component/MemberCards.tsx` `useMemberHost(self)`:
  - 키 = 내 장비 페이지 키(`d<메인키>` = devinfo / `new` = devnew), `open` = 있으면 `revealCard`, 없으면 `openFrom(부모)`(부모 = self가 canParent면 self, 아니면 모아 보기 카드), `close` = `closeCard`, `replace(new -> d<m>)` = `registeredCard` 응답 `applyCard`
  - `deskSpec` = `mineSpec` + 틀 아이콘·색을 탁자 종류 것으로, `AdminSpec.frameKind`(새 선택 항목) -> `AdminFrame`의 `data-card-kind`
  - `DeskMemberCard` = Table `BODY`의 devinfo·devnew 줄 / `MemberHost` = 모아 보기 탭용
- `ListCard.tsx`: `ListCard`(틀 + 열린 장비 카드 대상) · `MemberListBody({copy, onPick, lead, move, onDir})`(목록 몸통, 목록 상태는 내 장비 페이지와 같은 사용자 설정 `member.list.mine`을 같이 씀). 처음 만든 `MoveButton`은 B-Q6(버튼 묶음)에서 없앰 -> 아래 "폴더 없는" 절
- `RootCardBody.tsx`: 탭 `devices`(`내 장비`), `DeviceTab` = 목록 몸통 + 왼쪽 `N / 상한`(`[data-device-count]`) + 주소 변경 대상(B-Q2′) + 줄 끝 디렉토리(`openOwnDeviceDir`). 카드 목록 탭 순서 `ORDER`에 devinfo·devnew 추가(Ctrl+Alt+숫자 번호에도 들어감). Table이 `copy` 넘김
- `kinds.ts` KINDS 두 줄(`장비 상세` mdiServer / `장비 등록` mdiPlus) + 자동 제목, `tokens.ts` KIND_COLOR devinfo = info · devnew = success, `desk.api.ts` CardKind·`registeredCard`

## 폴더 없는 주인 전용 장비 디렉토리 (B-Q7, 12-05 밤)
| 항목 | 약속 |
|---|---|
| 카드 | `device`·`image`·`video` 카드의 `nodeId` 없음 = 폴더 없는 주인 전용. 탁자 주인만 열고(방문자 403) 탁자 주인의 장비여야 함(404). 구역 위에 놓여도 방문자에게 안 감 |
| 장비 API | `folderId` **0 또는 없음 = 요청자가 장비 주인일 때만 통과**, 아니면 404(관리자 예외 없음). 0이 아닌 `folderId`(폴더 기준 방문자 공유)는 그대로. 판정은 `requireDeviceAccess`·`requireDeviceFolder` 한 곳 |
| 프론트 | `desk.api.ts` `folderIdOf(card)` = `nodeId ?? 0` — 장비·이미지·영상 카드, 실행, 미등록 process가 이 값을 보냄. 자식 카드를 열 때 `nodeId: card.nodeId ?? undefined`(폴더 없는 카드의 자식도 폴더 없음) |
| 여는 곳 | `cardActs.ts` `openOwnDeviceDir(card, device)`: 접속 중 instance 1개 = 바로, 여럿 = instance 고르기 창(`pickStore`) |
| 미등록 process(12-15 MD2) | 줄 끝 묶음 `[상태][디렉토리][미등록]`. `pickOwnInstance`(📁와 같은 고르기) → 모아 보기 카드 사본(`instance` = 고른 것, `nodeId null`)으로 `UnregisteredDialog` = `folderId 0`. 가져온 터미널은 모아 보기 카드 옆. 줄이 좁으면(`parts.tsx` `END_WRAP_AT` 170px) 묶음이 이름 아래 줄 오른쪽 벽으로 |
| 목록 | `MemberListBody({move, onDir, lead})`: `move: MoveTarget`(대상·이름표·꺼짐 안내) = 맨 위 줄 오른쪽 묶음의 첫 칸, `onDir` = 줄 끝 묶음 `[상태][디렉토리]`(`parts.tsx` `Row`의 `end` — 줄 버튼의 형제, 버튼 안에 버튼 금지). 꺼진 칸에도 title이 뜨게 `.Mui-disabled`의 pointer-events를 되살림 |
| 터미널 | 폴더 없는 카드에서 연 터미널 카드는 **따로 숨기지 않음**(사용자 결정 (나), 12-05): 기존 터미널 규칙 그대로 — 카드가 놓인 구역의 사람에게 보이고, 입력·크기·종료는 조작 단계 이상만(`router/input.go:29`). 버린 안: 숨김(DB 함수 `process_permission` 변경 필요) |
| 구역 띠·다시 누름 | `CardFrame.tsx`: 폴더 없는 카드(`kinds.ts` `folderless`)가 구역 위면 주인에게 "구역 사람에게 보이지 않는 카드입니다" 띠 · `openOwnDeviceDir`: ~~같은 모아 보기 카드에서 같은 instance로 연 카드가 있으면 그 카드로~~ → **12-15 MD1(내 장비 탭 늘 새로)**: 누를 때마다 새 카드(사용자 안 1, 폴더 카드 메뉴·끌어 놓기와 같게, 두 번 누르면 둘 생기는 것은 감수) |

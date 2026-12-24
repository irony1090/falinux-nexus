# REF — 하단 알약 포커스 · 이동 모드 기본 키 Shift (2026-12-24 신설, 파트(알약 포커스))

> → 이력 `history/pill-focus.md` · 진행 `CURRENT.md` · 앞 문서 `REF-shortcuts.md`(모드 키 등록 규칙·구현) · `REF-move-mode.md` "순서 의존"
> 상태: **마감 12-25**(사용자 test2에서 써 보고 "매우맘에든다"). 색인 = `INDEX-desk-1225.md`

## 작업 (이 순서로, 병렬 안 함 = 같은 키 처리 코드)
| 번호(이름) | 내용 | 난이도 | 모델 |
|---|---|---|---|
| FK1(Shift 기본값) | 이동 모드 키 기본값 AltLeft -> ShiftLeft, 안내 글 | 중: 모드 키 순서 의존 | Opus (직접) |
| FK2(알약 포커스) | Alt 길게·두 번 = 하단 알약 포커스, 탁자·아이디 메뉴 화살표, 설정 한 줄 | 상: 포커스 되돌리기, 메뉴 키 새로 처리 | Opus (직접) |
| FK3(종 패널 화살표) | 종 패널 안을 보이는 방향으로 이동 | 상: 탭·버튼·스위치가 섞임, 방향 계산 | Opus (직접) |
| 화면 시험 | 새 시험 + 기본 키가 Alt인 기존 시험 고침 | 중 | Sonnet xhigh (herdr 칸) |

## 결정 (사용자 확인)
- **이동 모드 키 기본값 = 왼쪽 Shift, 모든 계정**(사용자가 써 보니 편함). 기본값이라 키를 저장하지 않은 계정에만 적용. Alt를 등록했거나 [기본값]을 눌러 `AltLeft`가 저장된 계정은 이동 모드 = Alt로 남고 알약 포커스는 꺼짐
- **입력칸 Shift 예외 없음**(사용자 지적): 0.2초 안에 화살표를 누르면 `keyHold.ts` `drop`으로 그 누름은 뗄 때까지 입력칸·터미널 것. 0.2초 넘게 누른 뒤 첫 화살표일 때만 카드가 움직임
- **알약 포커스 = 왼쪽 Alt**: 들어가기 = 길게(0.8초, 같은 게이지)·두 번 / 나오기 = Alt 한 번 · Esc · 알약에서 ↓. 다른 키와 같이(Alt+Tab·Alt+B) = 안 켜짐
- 이 키도 설정 창 "단축키"에 한 줄(직접 눌러 바꾸기·사용 안 함)
- 들어가면 알약에 뚜렷한 테두리, 나오면 원래 쓰던 터미널·카드에 포커스를 돌려줌

| 상태 | ←/→ | ↑ | ↓ | Enter |
|---|---|---|---|---|
| 알약에 포커스 | 탁자 ↔ 종 ↔ 아이디 | 열기(맨 아래 항목부터) | 탁자로 돌아가기 | 열기 |
| 탁자·아이디 메뉴 | 닫고 옆 알약으로 | 위 항목 | 아래 항목, **맨 아래에서 한 번 더 = 닫고 알약으로** | 고르기 |
| 종 패널 | 그 방향의 버튼·탭 | 위쪽 버튼 | 아래쪽 버튼, 맨 아래면 닫기 | 누르기 |

- 메뉴가 열린 채 Alt 한 번 = 다 닫고 탁자로. Esc = 한 단계씩
- 아무 데서나 ↓ = 닫기로 하지 않은 이유: 목록에서 아래로 내려갈 수 없음

## 사용자에게 알린 겹침 (받아들임)
- 터미널에서 Shift+끌기(마우스를 쓰는 프로그램의 글자 선택)가 화면 이동이 됨 · Shift를 0.8초 넘게 눌렀다 그냥 떼면 이동 모드가 켜짐. 옛 경위 = `REF-move-mode.md` CM8(12-09에 Shift를 버린 이유: 위치 판 Shift+글자, 한글 쌍자음)

## 볼 코드 (구현 전 12-24에 읽은 것, 지금 구조 = 아래 "구현")
| 곳 | 내용 |
|---|---|
| `feature/desk/modeKeys.ts` | `ModeRole` = `move`·`sel` -> 역할 하나 추가(예: `foot`). `MODE_KEYS_INIT`, `assignKey`·`keysClash`는 두 역할만 가정 = 셋으로 고쳐야 함. `firesOnUp` = Ctrl·Shift는 뗄 때 |
| `feature/desk/keyHold.ts` | `roleOf`의 역할 목록, `use`(move만 간이 이동), `up`의 `AltLeft` `preventDefault`(Windows 메뉴 포커스 막기 = 유지). 한 번 누름으로 나오기는 `short` 갈래에 새로 넣어야 함 |
| `feature/settings/settings.util.ts` `SPECS` · `SettingsPanel.tsx` `KeyRows` | 항목 추가. 맞바꿈 저장은 `settings.store.ts` `queue`가 차례로 보냄(되돌리지 말 것) |
| `feature/desk/component/CameraTools.tsx` `watchModeKeys` | `fire`(move/sel) · `chord` · 단추 안내 글의 키 이름. effect 의존을 늘리지 않음 |
| `feature/desk/component/DeskFooter.tsx` | `CornerPill`(왼쪽 `BoardPill`, 오른쪽 `AccountPill` + `lead={<PushBell />}`), 메뉴 = MUI `Menu`(위로 열림). MUI 기본은 끝에서 처음으로 돌아가고 첫 항목에 포커스 -> 맨 아래부터·↓ 닫기는 직접 처리. 손님은 왼쪽 알약이 누를 수 없는 라벨(버튼 없음) |
| `feature/push/PushBell.tsx` · `PushPanel.tsx` | 패널 = MUI `Popover` + 탭(`role=tablist`), 버튼 `CtSeg`, 스위치 `role=switch`, 받은 알림 줄 `role=button`. 패널 안 keydown은 `stopPropagation` |
| `pages/Table.tsx` | 하단 줄 `[data-desk-foot]`(전송 알약 `TransferPill`은 이동 대상에 안 넣음 = 사용자가 말한 셋만, 필요하면 물을 것) · 터미널 키보드가 열리면 줄이 숨음 |
| `feature/desk/component/dir/dirKeys.ts` `dirKeysOn` | 알약에 포커스가 있는 동안 고른 디렉토리 카드가 화살표를 받지 않게 해야 함(창 버블에서 받음) |
| `feature/desk/nav.ts` | `nearestInDir` = 방향으로 가장 가까운 것 찾기, FK3에 다시 쓸 수 있을지 볼 것 |
| 관리 탁자 `feature/admin/AdminDesk.tsx` | 같은 `watchModeKeys`를 씀 -> 하단 알약이 있는지 보고 같이 되게 |

- 시험: `lib.mjs`의 `altKey`·`keyTwice`를 쓰는 `f7-mode`·`f10`·`f11`·`f6`·`f17`이 기본 키 Alt를 가정

## 구현 (12-24)
- `feature/desk/footFocus.ts` = 알약 포커스 전부(들어가기·나오기·키). 켜질 때만 창 capture에 키를 등록 = `keyHold` 뒤, MUI 메뉴·탁자 단축키 앞(순서 의존). 켜짐 = 키로 들어온 때만, 마우스로 누른 알약은 아님(그 뒤 화살표는 전처럼 디렉토리 카드 것 = `dirKeysOn`이 `footOn()`을 봄)
- 새 알약·메뉴를 더하면: 단추에 `data-foot-stop`, 메뉴·패널에 `data-foot-layer` + `useFootLayer(열림, 닫기)`
- 메뉴 항목을 고르면 알약 포커스가 끝나고, 메뉴(와 거기서 연 창)가 닫히며 알약으로 돌아온 포커스를 원래 자리로 넘김(`sendBack`)
- `keyHold.ts` `tap` = 짧게 한 번(나오기). 참이면 두 번 누름의 첫 번째로 안 셈
- `modeKeys.ts` `ROLES` 순서(move·sel·foot) = 같은 키일 때 먼저 받는 쪽. `blockedBy` = 꺼진 이유(설정 창 붉은 안내), `assignKey` = 넘겨받을 키를 먼저 쓰는 역할이 또 있으면 사용 안 함
- `footNav.ts` `stepBox` = 패널 안 방향 계산(변 사이 거리, 같은 열 먼저, 줄 안 [열기]는 ↓로 들어감). `nearestInDir`은 가운데끼리 재서 넓은 줄에 안 맞아 안 씀
- 이동·선택 모드에서 들어오면 그 모드를 끔. 창·메뉴가 열려 있으면 안 들어감

## 화면 시험 결과 (12-24, 새 시험 `scripts/check/f18-foot.mjs`, Sonnet xhigh)
아래 다섯 개 모두 고침(사용자 "진행", Opus 직접). 옛 시험 묶음은 `f6-gesture` GB3(전부터 있던 것)만 실패. 첫 실행의 `f18` 실패 9개 = 아래 FB1~FB4. FB5는 관찰에서 올림
| 번호(이름) | 고치기 전 | 원인 | 고침 |
|---|---|---|---|
| FB1(바탕 메뉴 열린 채 들어감) | 바탕 오른쪽 클릭 메뉴가 열려 있어도 알약 포커스가 켜짐 | `footFocus.ts` `enterFoot`이 MUI 창만 봄, `[data-press-menu]`도 봐야 함(`dirKeys.ts` `OPENED`) | `OPENED`를 `footFocus.ts`로 옮겨 같이 봄 |
| FB2(나올 때 카메라 밀림) | 잘려 보이던 터미널로 돌아가면 카드가 다 보이게 카메라가 움직임 | `giveBack`의 focus를 보드 `onFocus`가 받음(탁자의 기존 규칙) | `deskFocus.ts` `focusStill` = focus 뒤 보드 `dropFocusReveal`로 당기기 예약을 취소 -> 카메라 그대로 |
| FB3(스위치 누르면 포커스 잃음) | 알림 설정 스위치를 Enter로 바꾸면 포커스가 패널 몸통으로 | `PushSettings.tsx` 저장 중 `disabled={busy}` | 스위치는 저장 중에도 disabled로 안 만듦, 겹친 누름은 `run`이 버림 |
| FB4(송신 키 메뉴에서 Alt) | 보내기 탭 송신 키 메뉴에서 Alt = 다 닫히지만 터미널로 안 돌아옴 | `leaveFoot`이 패널만 닫음, 메뉴의 포커스 가두기가 남음(추정) | 열린 층을 `layers` 배열로(송신 키 메뉴도 `useFootLayer`), 나갈 때 위에서부터 모두 닫음 |
| FB5(옛 Alt 계정의 맞바꿈) | 이동 = Alt로 저장한 계정이 이동 키를 Ctrl로 바꾸면 선택 키가 Alt가 안 되고 사용 안 함 | `assignKey`가 이미 꺼져 있던 알약 키와의 겹침까지 봄 | `assignKey`가 `blockedBy`(먼저 받는 역할)일 때만 사용 안 함 -> 전처럼 맞바꿈 |
- 옛 시험은 시험 계정에 `moveKey=AltLeft`를 저장해 뜻을 그대로 둠(새 시험에서 이동 모드를 Alt로 켜려면 같은 방법). `f2-desk`·`f3-term`은 고치고 문법 검사만, 안 돌림
- 고친 뒤 재시험: `f18` 427/428 · `f13` 224/224 · `f17`(dir,key) 259/259. 남은 1 = 폰 오른쪽 알약 픽셀 비교: 읽지 않은 알림이 있어 종 칸이 파랄 때만, `footRing`의 둥근 모서리 가장자리 색이 전과 최대 8/255 다름(104픽셀, 2배 화면) = 눈에 안 보임. 흔들림이 아니라 종 색에 따라 갈림 -> 비교 기준을 색 차이 12 이하로 고침(`pixelGap`)
- 못 본 것(사용자에게 따로 확인받지 않음): 실제 Alt+Tab(창 blur 흉내만) · Windows Alt 메뉴 · 실제 한글 입력기 · 실제 폰
- 알고 그대로 둔 것: 패널에서 연 확인 창·이름 창 안에서는 Alt가 안 먹음(Esc로 닫은 뒤 됨) · 고른 디렉토리 카드의 Ctrl+L은 알약 포커스 중에도 받음(기존 동작) · 카드 메뉴가 열린 채 Alt를 누르면 게이지는 보이지만 안 켜짐

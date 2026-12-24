# REF — 단축키·설정 창 배치 (2026-12-24 신설, 파트(단축키·설정))

> → 이력 `history/shortcuts.md` · 진행 `CURRENT.md` · 앞 문서 `REF-move-mode.md`(모드 키 규칙·순서 의존) · `REF-settings-account.md`(설정 두 겹) · `REF-settings-footer.md` · 찰떡 `REF-design-chaltteok.md`
> 시안(확정 12-24): https://claude.ai/artifact/1g1WVgPHEgunmSi7ZRqT4K — ▷로 눌러 볼 수 있음. 원본 = `~/.cache/nexus-claude/ct/settings-mock/gen.py`(지워져도 아티팩트에 있음)

## 작업 (이 순서로)
| 번호(이름) | 내용 | 난이도 | 모델 |
|---|---|---|---|
| B(디렉토리 카드 단축키) | 화살표·Ctrl+화살표·Enter | 중: 새 파일 1 + 파일 3개쯤, 터미널·모드 키와 충돌 주의 | Opus (직접) |
| C(설정 창 배치) | [모든 기기 / 이 브라우저만] 전환 + 주제별 묶음 | 중: 설정 창 + 기존 설정 시험 | Opus (직접) |
| A(모드 키 바꾸기) | 이동·선택 모드 키를 직접 눌러 등록 | 상: `keyHold.ts` 순서 의존, `gesture.ts`도 닿음 | Opus (직접) |
| 시험 | B = 새 화면 시험 + `f4-device`·`f4-folder` / C = `f7-settings`·`f4-barat` / A = 단위 시험 + `f6-gesture`·`f10-selmode`·`f11-spots` | 중 | Sonnet xhigh (herdr 칸) |

- 병렬 진행은 안 함: B 안에서는 카드 연결이 공용 키 처리에 의존, A의 등록 칸은 C 화면에 들어감

## B(디렉토리 카드 단축키) — 결정
대상 = 장비 카드·폴더 카드가 **고른 카드(푸른 테두리)** 일 때

| 키 | 동작 | 정한 사람 |
|---|---|---|
| 화살표 | 파일 포커스(칸 테두리) 이동. 격자라 위·아래 = 윗줄·아랫줄, 화면 밖이면 스크롤, 포커스가 없으면 첫 항목 | 사용자 |
| Ctrl+왼쪽·오른쪽 | **방문 기록** 뒤로·앞으로(경로 줄 버튼과 같음) | 사용자 확인 |
| Ctrl+위 | 상위 폴더. 최상위·공유받은 뿌리에서는 아무 일 없음 | 사용자 |
| Ctrl+아래 | 경로 입력칸 열기. Ctrl+L과 같은 동작, Ctrl+L도 유지 | 사용자 제안 |
| Enter | 포커스된 항목 열기 = 두 번 누르기와 같음 | Claude 제안, 계획에 넣어 진행 |

- **안 받을 때**: 터미널·입력칸에 입력 중 · 이동·선택 모드(간이 포함) · 창·메뉴가 열림 · Alt·Shift·Meta가 같이 눌림 · 한글 조합 중
- 조작 권한(`LEVEL.operate`)이 없는 방문자 = 파일 포커스 이동만
- 이 Ctrl은 A의 설정과 상관없이 고정. 옛 Vue의 Ctrl+Shift+왼쪽·오른쪽(`REF-worker-dir-list.md` Q19)은 되살리지 않음
- macOS는 Ctrl+왼쪽·오른쪽을 데스크톱 전환으로 쓰는 경우가 많아 안 될 수 있음(사용자에게 알림)
- **구현 때 정한 것(12-24)**: 항목 체크 중 Enter = 그 항목 체크 켜고 끄기 · 장비 카드는 내려가며 스크롤되면 다음 쪽을 읽음(마지막 칸에서 아래 = 다음 쪽 읽기만) · 왼쪽·오른쪽은 줄을 넘어감, 아래 줄이 짧으면 마지막 칸 · 화살표를 누르면 단추에 남은 포커스를 풂(뒤로 단추를 누른 뒤 Enter가 다시 뒤로 가지 않게)
- 코드(12-24): 순수 함수 = `component/dir/dirKeys.ts`, 창 keydown(버블 단계 = keyHold·위치 판이 가져간 키는 안 옴) = `useDirKeys.ts`, Ctrl+아래 = `CardBody.tsx` `PathBar`

### 볼 코드 (`apps/frontend-react/src`, 12-24 확인)
| 곳 | 내용 |
|---|---|
| `feature/desk/component/dir/useItemPress.ts` | `focused`·`setFocused`, 여는 동작 = 옵션 `open(t)` |
| `feature/desk/component/dir/CardBody.tsx` | `CardNav`(뒤로·앞으로 = `goIn(card, {step:'back'\|'fwd'})`, 켜짐 조건 `card.state.back·fwd`) · `PathBar`의 Ctrl+L(창 capture keydown -> `setEditing(true)`, `edit` 없으면 못 엶) |
| `feature/device/DeviceCard.tsx` | `press`(open = enter·run·view·probe) · `parent`(null = 최상위) · `go(path)` · `canNav` · `scroll` ref · 칸 = `EntryGrid`(focused = `e.path`) |
| `feature/folder/FolderCard.tsx` | `press`(폴더 = 들어감, 스크립트 = 실행) · 상위 = `path`·`rootIdx`(방문자는 공유 뿌리 위 금지, `crumbs` 조건과 같게)·`{root:true}` · `canGo` · 보이는 순서 = `drag.shown` |
| `feature/desk/component/dir/DirGrid.tsx` | `[data-dir-grid]` > `[data-dir-cell]`, `data-focused`. 열 수는 `auto-fill`이라 실제 배치에서 재야 함 |
| `feature/desk/component/CameraTools.tsx` | `skipKey`·`TYPING`·`chordAt` = 입력칸·창 안 판정 참고. 모드 = `deskMode()` |
| `feature/desk/keyHold.ts` | Ctrl을 누른 채 화살표 = 선택 모드 길게 누름이 그 순간 취소됨(`drop`) = 안 겹침. 0.2초 넘게 누르면 게이지가 잠깐 보일 수 있음 |

## C(설정 창 배치) — 결정 (시안 확정)
- 맨 위 **적용할 곳 [모든 기기 | 이 브라우저만]** 전환(처음 = 모든 기기). 항목은 한 번씩만. 옛 Q24(창 모양, 묶음 두 개)를 대신함
- 저장 방식·값·서버는 그대로(`setAccountSetting`·`setBrowserSetting`), 화면만 바뀜. `SettingsPanel.tsx`

| 묶음 | 항목 |
|---|---|
| 화면 | 테마 · 메뉴 줄 위치 |
| 탁자 | PC 기준 배율 · 터치 기준 배율(이 브라우저만 = 그 기기 것 하나) |
| 단축키 | 이동 모드 키 · 선택 모드 키 · 고정 단축키 [보기/접기] |
| 터미널 · 늘 이 브라우저에만 적용 | 터미널 그리기(계정 겹 없음, 전환과 상관없이 같음) |

| 상태 | 줄의 모습 |
|---|---|
| 모든 기기 + 이 브라우저 값 있음 | 안내 글 = "이 브라우저는 따로 정한 값(어둡게)을 쓰는 중"(파란색). 칸은 계정 값만(브라우저 값을 섞지 않음) |
| 이 브라우저만 + 따로 안 정함 | 계정 값 칸을 연한 파란색으로 |
| 이 브라우저만 + 따로 정함 | 묶음 맨 앞에 [계정 따름] 칸 + "이 브라우저에서 따로 정함 · 계정 값은 시스템" |

- 안내 글 = 단추 옆이 아니라 **줄 아래 한 줄**(폰에서 단추와 안 부딪침) · 오른쪽 묶음은 창 벽에 붙임(찰떡)
- 폰: 고정 단축키 줄 없음, 모드 키는 보기만("키보드가 있는 기기에서 바꿉니다"). 태블릿 + 블루투스 키보드에서도 바꿔야 하는지 물었고 따로 답 없이 확정
- B가 먼저 들어가므로 고정 단축키 목록에 B의 키를 적음. 모드 키 두 줄은 A에서 넣음
- 시험이 보는 속성 유지: `data-setting`·`data-scope`·`data-value`(`f7-settings`·`f4-barat` 등이 씀, 옛 배치 기대는 고쳐야 함)

## A(모드 키 바꾸기) — 결정
- 바꾸는 것 = **이동 모드 키**(기본 왼쪽 Alt -> 12-24 알약 포커스 파트에서 왼쪽 Shift) · **선택 모드 키**(지금 Ctrl, 좌우 모두). 길게·두 번 누르기가 고른 키를 같이 따라감
- **간이 이동 모드**(누른 채 끌기·휠·화살표)도 이동 모드 키를 따라감
- 계정별 저장 + 이 브라우저만 다르게(설정 두 겹 `SPECS`에 항목 2개). 서버는 안 고침
- **목록에서 고르기가 아니라 직접 눌러 등록**(사용자): 칸 누름 -> "키를 누르세요…" -> 키 하나. Esc = 취소, [사용 안 함], [기본값]

| 누른 키 | 처리 |
|---|---|
| 왼쪽 Alt · 왼쪽·오른쪽 Ctrl | 등록(좌우 구분) |
| F1~F10 · Insert · Pause · ScrollLock | 등록 + "터미널에서 쓸 수 없습니다" 안내(탁자가 먼저 가져가야 함) |
| Shift | 등록 + 경고(한글 쌍자음·위치 판 Shift+글자와 겹침, 12-09에 버린 키) |
| 글자·숫자·Space·Enter·Tab·Backspace·화살표 | 거절 |
| Win(⌘)·CapsLock·한/영·한자·오른쪽 Alt·F11·F12 | 거절 |
| 다른 모드가 쓰는 키 | 두 키를 맞바꿈 |

- **고정(설정과 무관)**: Ctrl+휠 확대(브라우저가 터치패드 핀치를 Ctrl+휠로 알려 줌 — 빼면 핀치가 깨짐) · Ctrl+누름 여러 개·Ctrl+끌기 복사 · Ctrl+S·L · B의 Ctrl+화살표
- 이동 모드 키를 Ctrl로 바꾸면 겹치는 곳: Ctrl+휠 = 확대 우선, 디렉토리 카드를 고른 때 Ctrl+화살표 = B 우선

### 구현(12-24)
- 규칙 = `feature/desk/modeKeys.ts`(등록 판정 `judgeKey`·맞바꿈 `assignKey`·겹침 `keysClash`), 설정 항목 `moveKey`·`selKey`(값 = `e.code`, `Control` = 좌우 모두, `none` = 사용 안 함)
- `keyHold.ts`의 이름 = 역할 `move`·`sel`(옛 `alt`·`ctrl`). 키는 누를 때마다 `opt.keys()`로 읽음 = effect 의존 안 늘림
- **전환 때는 역할이 아니라 키를 따름**: Ctrl·Shift = 뗄 때, 나머지 = 0.8초에 바로
- F키·Insert 등은 keyHold가 창 capture에서 끊음(자동 반복 포함). 단축키를 끈 터미널에는 그대로 감
- 보드의 `altKey` 끌기·휠 = `panKey` prop(없으면 Alt). 탁자는 `CameraTools` `panKeyHeld`
- 이동 모드 키 = Ctrl일 때: 디렉토리 칸의 Ctrl+누름은 간이 이동이 아님(`plainPress`), 고른 폴더·장비 카드의 Ctrl+화살표는 카드 것(`Table.tsx`)
- 두 겹이 엇갈려 두 역할이 같은 키가 되면 이동 모드가 먼저, 설정 창에 빨간 안내

### 볼 코드 (구현 전 상태)
| 곳 | 고정된 것 |
|---|---|
| `keyHold.ts` | `HoldKey` `alt`·`ctrl`이 키와 모드를 겸함 → 역할(이동·선택)과 키(`e.code`)를 나눠야 함. `isKey`·`keyOf`·`up`의 `AltLeft` · Ctrl은 뗄 때 전환(Ctrl+누름을 겨누다 켜지지 않게) — 바꾼 키에서 어느 쪽 규칙을 쓸지 정할 것 |
| `board/core/gesture.ts` | 394행 근처 `altKey` + 왼쪽 끌기 = 화면 이동, 716·726·740행 근처 `altKey` 휠 — F키는 포인터 이벤트에 표시가 없어 "누르는 중" 상태를 따로 넘겨야 함 |
| `Table.tsx` `camAlt` · `CameraTools.tsx` `altHeld`·`fire`·`blockAltBack` · `keysOff.ts` `isDeskKey`(Alt+화살표) · `camSpots.ts` `MOD_KEYS` | 이동 모드 키 = Alt로 봄 |
| 글자 | `CameraTools.tsx` 단추 title "Alt 길게 · Alt 두 번" 등 키 이름이 든 안내 |

- 지킬 것: `watchModeKeys` effect 의존을 늘리지 않음(다시 등록되면 위치 판보다 뒤로 감, `REF-move-mode.md` "순서 의존") → 설정값은 ref나 store에서 그때 읽기

## 곁들인 확인 (12-24, 사용자 질문)
- 워커가 supervisor에 못 붙어도 process를 종료하지 않음(시간 제한도 없음, 최대 60초 간격 재시도). 근거·예외 = `REF-process-keep.md`·`REF-process-kill.md` "내려 둠". 결정 그대로, 바꾸지 않음

## 시험에서 나와 고친 것 (12-24)
| 번호(이름) | 원인 | 고침 |
|---|---|---|
| SK1(메뉴 열린 채 카드 키) | `dirKeysOn`이 MUI 창만 봄. 보드 메뉴는 MUI가 아님 | `Press.tsx` 열린 메뉴에 `data-press-menu`, `dirKeysOn`이 같이 봄 |
| SK2(맞바꿈 뒤 옛 값) | 계정 저장 둘을 동시에 보내면 각 응답(전체 값)에 다른 저장이 빠짐 -> 늦은 rev가 옛 값을 되살림 | `settings.store.ts` `queue`: 저장을 한 번에 하나씩. **동시에 보내게 되돌리지 말 것**. 시험 `settings.store.test.ts` |
| SK3(뒤로 단추 뒤 Enter) | 단추 포커스를 화살표만일 때만 풂 | `useDirKeys.ts`: Ctrl+화살표도 풂 |
- 그대로 둔 것: SK4(빠른 F8+화살표) · SK5(600칸 화살표 지연, 개발 빌드 값) · SK6(고정 목록 빠진 키)

> 뒤 파트(알약 포커스 · Shift 기본값 · 역할 셋째 `footKey`, 12-24 구현) → `REF-pill-focus.md`

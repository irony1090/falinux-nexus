# REF — 이동 모드(카메라 모드 + 위치 판 합치기, 12-09)

> 이력 → `history/move-mode.md` / 현재 진행 → `CURRENT.md` / 앞 문서 = `REF-camera-mode.md`(카메라 모드) · `REF-cam-spots.md` "작업Q"(위치 판) · `REF-select-mode.md` "키 토글"(Alt·Shift 길게) · `REF-desk-1208.md` "MF2"(포커스 규칙) / 브랜치 `feat/move-mode`
> 이 문서가 위 문서들의 다음 결정을 대신함: 카메라 모드 Q3(나가기)의 단추·메뉴 외 · 작업Q MQ1(버튼 자리)·MQ4(이동 뒤 판)의 "판 밖 탭 = 닫힘"·PQ1·PQ3(PC 여는 방법 = Ctrl+Alt 길게) · F3 결정-E(Ctrl+Alt+화살표·숫자 카드 고르기)

## 사용자 요청 (12-09)
"카메라 모드와 이동(위치) 모드를 하나로 합쳐도 되지 않을까" -> 조율(대화 5번 오감) 끝, 빠른 진행안으로 진행

## 용어 (이후 이 이름으로만 부름)
| 이름 | 뜻 |
|---|---|
| **이동 모드** | 카메라 모드와 위치 판을 합친 **유지되는** 모드. 화면 표시 이름도 "이동 모드"(옛 "카메라 모드" 글자 대신). 코드 이름은 그대로 `cam`(`camModeStore`·`data-cam-*`) |
| **간이 이동 모드** | 이동 모드 키(12-24부터 기본 = 왼쪽 Shift, 이 문서의 Alt = 옛 기본 키)를 누른 채 마우스(끌기·휠)를 쓰는 동안만의 일시 모드. 떼면 끝. 지도(위치 판) 없음 = 옛 "Alt 누르는 동안 카메라 모드" |
| 카드 고르기 키 | 가까운 카드나 n번째 카드를 고르는(푸른 테두리·포커스, 카메라는 따라감) 키. 옛 Ctrl+Alt+화살표·숫자 |

## 결정
| 번호(이름) | 정한 것 |
|---|---|
| CM1(하나로) | 이동 모드를 켜면 위치 판이 같이 열림(사용자 탁자). 관리 탁자는 위치 판이 없으니 이동 모드 = 옛 카메라 모드 그대로 |
| CM2(여는 키) | 이동 모드 켜기·끄기 = **Alt 길게(0.8초 게이지)** 또는 **Alt 빠르게 두 번**. Ctrl+Alt 길게는 없앰. 단추·메뉴도 그대로 |
| CM2a(두 번 누름 판정, Alt·Ctrl 공통) | 탭 = 다른 키·마우스 없이 그 키만 **0.2초 안에**(게이지 전) 눌렀다 뗀 것. 첫 탭을 뗀 뒤 **0.35초 안**에 누른 둘째 탭을 **뗄 때** 전환(누르는 순간이 아님 — 탭 뒤 Alt+B가 전환이 되지 않게, 구현 때 정함). 사이에 다른 키·마우스·글자 입력이 끼면 버림. 그래서 Alt+B·Alt+F를 연달아 쳐도 안 켜짐 |
| CM3(판 밖 탭) | 판 밖을 탭해도 **안 닫힘**(이동 모드 규칙 — 카드는 반응 없음). 닫기 = Esc · 판 × · 알약 [이동 모드 X] · Alt 길게·두 번 · 메뉴 |
| CM4(간이 이동 모드) | 판 없음. 키 = **Alt+화살표만**: 그 방향 가장 가까운 카드를 고름(배율 그대로 — 지금 `pick`이 이미 화면 밖일 때만 옮기고 배율 안 바꿈). 숫자·글자는 없음 |
| CM4a(간이에서 키를 받는 조건) | 이번 Alt 누름에서 **Alt만 0.2초 넘게 눌렀거나**(화면 표시가 뜬 뒤) **마우스를 쓴 뒤**에만 탁자가 Alt+화살표를 받음. 그 전 빠른 Alt+←/→ = 탁자는 안 받고 터미널이면 터미널이 받음(셸 단어 이동). **브라우저 뒤로·앞으로 가기는 어디서든 막음**(창 capture에서 기본 동작만 `preventDefault` — xterm은 `defaultPrevented`를 안 봐서 그대로 받음, 구현 때 입력칸 안도 막는 쪽으로 넓힘). 단축키 끈 터미널은 늘 터미널로. 탁자가 받은 뒤 그 Alt 누름은 간이 이동 모드로 이어짐(화살표를 이어 누를 수 있음, 0.8초가 지나도 이동 모드로 안 바뀜) · 이동·선택 모드 안에서는 Alt+화살표 = 아무 일 없음 · **입력칸(터미널 빼고) 안에서는 탁자가 안 받음 — updater 편집 칸·로그 상자도 예외 없음(UP1(updater 편집 칸 Alt+화살표) = B, 12-09, 넘김 코드 지움)** |
| CM4b(입력도 옮김, 12-09) | **PC에서 Alt+화살표로 카드를 고르면 키보드 입력도 옮김**: 터미널이면 그 터미널(`focusTerm`), 아니면 카드 안 입력을 풂(blur). 터치 기기는 그대로(가상 키보드·키보드 카메라와 엮이지 않게). 다른 고르기(탭·숫자·판)는 안 바꿈 · 이유 = 안 옮기면 글자는 옛 터미널로 가고, 다른 탭에서 돌아올 때 브라우저가 옛 터미널에 포커스를 되돌려 보드 focusin이 카메라를 그리로 옮김(사용자 신고, A안) · `Table.tsx` `moveInput` · 시험 `f11-spots` Q20 |
| CM5(이동 모드 키) | 화살표 = 그 방향의 등록 위치로(AQ2 그대로, 배율도 등록값) · 글자 = 등록 위치로 / 없으면 지금 화면 등록 · Shift+글자 = 덮어쓰기(PQ2) · **숫자 1~9 = 모아 보기 목록 n번째 카드로 카메라만**(고르지 않음, 모드 유지, 배율 그대로 카드 가운데로) |
| CM6(옛 카드 고르기 키) | **Ctrl+Alt+화살표·숫자 없앰**(리눅스 데스크톱 전환과 겹침, 사용자). 탁자가 안 가져가고 터미널로 감 |
| CM8(선택 모드 키, 사용자 제안) | **Shift 길게 없앰 -> Ctrl 길게 = 선택 모드**(Shift는 판의 덮어쓰기 키로만 = 이동 모드 안 Shift 충돌이 사라짐, 옛 OQ8(입력 중 길게 누르기)·찾음-O1(한글 Shift) 예외도 필요 없어짐). Ctrl은 **다 찬 뒤 뗄 때** 전환(Ctrl+클릭(폴더 항목 여러 개)·Ctrl+끌기(복사)·Ctrl+휠을 겨누다 켜지지 않게, 누르는 동안 클릭·휠·다른 키 = 취소). Ctrl 두 번도 됨(12-09 사용자 확인 "그대로 두자"). 이동 모드 안 Ctrl 길게 = 선택 모드로(K3(서로 바꾸기) 유지) |
| CM9(관리 탁자) | ~~카드 고르기 = Alt(0.2초)+화살표(`watchAltChord`), Ctrl+Alt+화살표 없앰. 모드·게이지 없음~~ **12-14 AM(관리 탁자 모드)으로 바뀜**: 사용자 탁자와 같은 이동·선택·간이 이동 모드(`watchModeKeys`), 위치 판 없음 → `REF-global-env.md` "AF·AM" |
| CM10(이동 모드 크기 조절, 12-09 사용자) | 이동 모드·간이 이동 모드(Alt 누른 채)에서 **카드 꼭짓점 크기 조절·구역 크기 손잡이·구역 이름표 끌기(옮기기) 막음**. 구역 이름표 두 번 누르기(맞춤)는 됨. 그전엔 카메라 모드에서도 꼭짓점 크기 조절이 살아 있었음(`Board.tsx` 꼭짓점 zone 조건에 `!p.selecting`만) |
| CM7(알약 단추) | 사용자 탁자 아래 알약 = [전체 화면] [배율 칸] [이동 모드]. **[위치]·[전체 보기] 단추 없앰**, 판 안 [전체]는 유지. 관리 탁자 알약은 [전체] 그대로(가정, 판이 없어서) |

## 시험이 볼 약속 (`data-` 속성·동작)
- 사용자 탁자 알약: `[data-spot-btn]` 없음. `[data-cam-toggle]`(알약 끝 단추) = 이동 모드 켜기
- 이동 모드 켜짐 = `[data-cam-pill]` + `[data-cam-frame]` + `[data-spot-panel]`가 같이 있음(사용자 탁자). 꺼짐 = 셋 다 없음. 관리 탁자는 판 없이 pill·frame만
- `[data-spot-close]`(판 ×) = 이동 모드 끝(pill·frame도 사라짐)
- 간이 이동 모드(Alt 누른 채 끌기) = `[data-cam-pill]` + `[data-cam-frame][data-cam-alt]`, `[data-spot-panel]` **없음**
- 게이지: `[data-hold-gauge="alt"]` `data-hold-to` = `cam`(켜기)·`normal`(끄기). `ctrlalt` 게이지 없음
- 화면 글자: 알약 끝 단추 = 카메라 아이콘 + "이동"(sm 이상, `aria-label="이동 모드"`), 메뉴 "이동 모드"/"이동 모드 끝내기", 게이지 "이동 모드 켜기…/끄기…", 켤 때 안내 "이동 모드 · …"
- updater 카드(`UpdStepsCard`·`UpdTextCard`)가 넘기는 탁자 키(`isDeskKey`) = Alt+화살표

## 구현 (12-09 진행 중)
| 작업 | 내용 | 모델 |
|---|---|---|
| ② 상태 합치기 + 알약 | **끝(12-09)**: `camSpots.ts`가 `camModeStore`를 구독(`syncPanel`) — 켜짐 + hash = `showPanel`, 꺼짐 = `hidePanel`. `closeSpotPanel` = 이동 모드 끝(`setDeskMode('normal')`). `openSpotPanel`·`toggleSpotPanel` 지움, 판 밖 탭 닫기 지움, 판 안 Ctrl+Alt 카드 키 처리 지움 · `CameraTools` 알약 [위치]·[전체] 지움, [이동] 단추, 글자 "이동 모드" · keyHold skip = 판 열린 동안 Alt만, ctrlalt fire = 없음(③에서 ctrlalt 자체를 지움) · `deskFocus.test` 3개 고침·더함 · tsc·vitest 349 | Opus 직접 |
| ③ 키 처리 | **끝(12-09)**: `keyHold.ts` 다시 씀 = `HoldKey` `alt·ctrl`, 탭 기억(`tap`·`second`, 시각 = `e.timeStamp`), `chord` 옵션, Ctrl은 늘 뗄 때(옛 `onRelease` 옵션·`leftAlt` 지움) · `CameraTools` `watchModeKeys(chord)`(사용자 탁자)·`watchAltChord(chord)`(관리 탁자)·`blockAltBack`·`GaugePill`에서 위치 판 색 지움 · `Table.tsx` Ctrl+Alt 처리 지우고 chord로, `bindSpotDesk`에 `card(n)` · `camSpots.ts` 판 키에 숫자 · `keysOff.ts` `isDeskKey` = Alt+화살표, `passDeskKey`·clipboard `passKey` 지움 · `AdminDesk.tsx` · 단위 시험 `keyHold.test` 22개로 다시 씀·`seam.test` · tsc·vitest 358 | Fable 직접 |
| ⑤ 시험 스크립트 | f11-spots·f6-gesture·f10-selmode·f2·f3·f7·f12 기대 고침 | Sonnet xhigh herdr 칸 |

## 순서 의존 (③ 키 처리 — 바꾸면 깨짐)
- 창 capture keydown 순서 = `blockAltBack` -> keyHold(`watchModeKeys`, Table 마운트 때) -> 위치 판(이동 모드를 켤 때 등록). `watchModeKeys` effect의 의존은 `pick`(안 바뀜)뿐 — 다시 등록되면 판보다 뒤로 가므로 의존을 늘리지 말 것
- 탁자가 가져가는 Alt+화살표는 keyHold가 창 capture에서 `preventDefault` + `stopImmediatePropagation` — 터미널(xterm, 자기 textarea에서 받음)·카드보다 먼저 끊어야 터미널에 안 들어감. 그래서 xterm에 "탁자 키는 넘겨라"(`passDeskKey`)가 필요 없어짐. 안 가져간 키는 아무것도 안 건드림(터미널이 그대로 받음)
- 이동·선택 모드 안의 Alt+화살표: chord가 false -> keyHold 취소 -> 판 키 처리가 `plain` 아님으로 막기만 함
- 게이지가 뜨기 전(0.2초 전)에는 chord를 묻지 않음 = 빠른 Alt+B·Alt+←는 keyHold가 손대지 않고 취소만

## 알려진 것
- Ctrl을 0.2초 넘게 누르면 게이지가 보임(Ctrl+클릭을 겨누는 동안에도). 클릭하면 사라짐 — 사용자에게 알리고 그대로 가기로 함
- headless로 못 보는 것: OS가 먼저 가져가는 키(GNOME Alt 관련, Windows Alt 메뉴), 리눅스 Chrome Alt+숫자(탁자는 이제 안 씀), 실제 두 번 누름 손 빠르기(0.35초·0.2초가 맞는지 사용자 확인)

## 다음 묶음 (12-09 같은 브랜치, ⑥ 시험 뒤 · 빠른 진행안)
| 번호(이름) | 정한 것 |
|---|---|
| HD1(머리 띠 두 번 = 100% 가운데) | 카드 머리 띠 두 번(옛 초점-1(가로 맞춤) 대신): 100%로 다 들어가면 100% + 화면 가운데(작은 카드도 100%), 안 들어가면 배율을 줄여 카드 전체가 들어가게 가운데. 여백 = 아래 알약 띠 32px만(옆·위 0). 관리 탁자 같게. 제목 글자 두 번(이름 고치기)·폰 키보드 열린 채(작업J) 그대로 |
| HD2(구역 맞춤) | 구역 이름표의 🎯 단추(`data-zone-focus`) 없앰 -> **이름표 두 번 누르기 = 구역 맞춤**(HD1과 같은 규칙, 이름표까지 화면 안). 옛 작업L(구역이 화면 가로를 채우고 이름표는 화면 위 밖)을 대신함. 맞춤 뒤 이름표 = 평소 자리 |
| ZL1(이름표 따라오기) | 구역 이름표 평소 자리(구역 왼쪽 위 바깥)가 화면 밖이면 **구역의 보이는 부분 모서리**로 옮겨 붙임(구역이 오른쪽 위에 조금 보이면 그 구역의 왼쪽 아래). **모서리 = 보이는 변 우선(ZL1a, 12-09 사용자 A안)**: 위 변이 보이면 위, 위가 잘리고 아래 변만 보이면 아래, 가로도 왼쪽 우선 — 처음 규칙(화면 가운데에 가장 가까운 모서리)은 구역 가운데가 화면 가운데를 지날 때마다 위아래로 뒤집혀 튐(배포 뒤 사용자 신고). **모양(ZL1b, 12-09)**: 옮겨 붙으면 위·아래는 변에 딱 붙음(간격 0), 위 변에 매달리면(`in`·`view`·`tl`·`tr` = `LABEL_HANG`) 위 평평·아래 둥긂, 올라앉으면(평소·`bl`·`br`) 위 둥긂·아래 평평 · 가로 여백 = 구역 변이면 14(inset), 화면 끝이면 8 구역이 화면을 다 덮으면 화면 왼쪽 위. 끌기 = 구역 옮기기 그대로 |
| ZL2(이름표 바깥 우선, 12-09 저녁) | **ZL1의 '구역 안쪽 자리'를 없앰**(사용자: 안쪽에 들어오면 카드를 가려 불편). 세로 = ① 위 변 위에 자리가 있으면 위 변 바깥(`home`·가로만 옮기면 `top`, 위 둥긂·아래 평평) ② 없고 아래 변 밑에 자리가 있으면 아래 변 바깥(`under`, 위 평평·아래 둥긂) ③ 둘 다 없으면 **숨김**(`none`, `visibility: hidden` — 사용자 "바깥 자리가 없을 땐 안쪽에 표현하지 말자"). 가로는 ZL1a 그대로(왼쪽 변 보이면 inset · 왼쪽 잘리고 오른쪽 변 보이면 오른쪽 끝 · 둘 다 잘리면 화면 왼쪽 끝 pad). 위아래는 '자리가 있는지'로만 정함(화면 가운데 기준 금지 = ZL1a). 따라오는 것: 구역이 화면을 꽉 채우면(네 변 두 번 눌러 늘린 직후 등) 이름표가 안 보여 끌기·단추를 못 씀 — 줄이거나 옮기면 나옴. ②(아래 바깥)는 사용자 답 없이 추천대로 넣음(빼려면 `labelSpot`의 `down`만 지움) |

### 구현(12-09, Opus 직접)
| 곳 | 내용 |
|---|---|
| ⑥ 앱 문제 고침 | `keyHold.ts` `pressed`(누르고 있는 포인터) — 끄는 도중 새로 누른 Alt·Ctrl은 길게·두 번 안 셈(K10). 순서: `e.repeat \|\| s.key` 검사 **뒤에** 봄(Alt 누른 채 끄는 중 자동 반복이 간이 이동 모드를 끝내지 않게) · `CameraTools` `chordAt` = 터미널이 아닌 입력칸 안이면 Alt+화살표 안 받음 |
| CM10 | `Board.tsx` 꼭짓점 zone·arranging 손잡이 조건에 `!p.camMode`(Table이 `camMode.on \|\| camAlt`를 넘김) · `ZoneLayer` `ZoneOver` `moving` = 손잡이·경계선 안 그림, 이름표 `movable` |
| HD1 | `zoneCam.ts` `fitCam(r, vw, vh, label)`(옛 `focusCam` 대신) · `CameraTools` `fitCardOn`(옛 `fitWidthOn` 대신) · `Table`·`AdminDesk` |
| HD2 | `ZoneLayer` 🎯 단추 지움, 이름표 `down`·`up`에서 두 번 판정(6px·`DBL_MS`·단추 위 아님) -> `focusZone` = `fitCam(..., ZONE_LABEL_H)`. 이름표는 배율 0.5 아래에서만 같이 줄어들어 그 경우 식이 다름 |
| ZL1·ZL2 | `zoneCam.ts` `labelSpot` 순수 함수(`home`·`top`·`under`·`none`, 12-09 저녁 전 = `home`·`in`·`view`·모서리) · `LABEL_HANG` = `under` · `ZoneLabel`이 `useStoreSel(camStore, …)`로 자리 문자열만 구독(자리가 바뀔 때만 다시 그림), 크기는 `ResizeObserver`(숨겨도 붙어 있어 크기 유지) · `data-zone-label-at` |
| 시험 | vitest 366(새: keyHold 끄는 도중 3 · zoneCam fitCam 4 · labelSpot 6) · tsc |

## 다음 문서
- 간이 이동 단추(12-09 밤, [이동] 길게 누름 + 십자키) → `REF-quick-move.md`

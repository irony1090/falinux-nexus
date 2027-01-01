# REF — KL(부모·자식 라벨 · 포커스 기록 · 카드별 카메라) (2026-12-31 신설, 같은 날 구현·시험·폰 확인·마감)

> → 파트 색인 `INDEX-card-nav.md` · 이력 `history/card-nav.md` · → 진행 `CURRENT.md` · 시안 https://claude.ai/artifact/7qcZgRffzryKw4qfKB9CTc

## 결정 (12-31 사용자와 조율)
| 번호(이름) | 결정 |
|---|---|
| KL1(누르면 고르기까지) | 라벨을 누르면 포커스 + 카메라 이동(카메라 규칙은 KL5) |
| KL2(화면 밖만) | 화면 밖 부모·자식에만. 관계 = `Card.parentId`(연결선과 같음) |
| KL3(기록 기준) | 포커스가 바뀔 때마다 카드 순서를 남김(탭·화살표·라벨·카드 열기). 카메라는 기록이 아니라 KL5 기억에서 |
| KL4(키) | Shift(이동 모드 키)를 누른 채 PgUp = 이전 · PgDn = 앞으로 · Home = 루트 카드(기록에 안 남김) · End = 가장 최근 포커스 카드(기록 맨 끝). 이동 모드 안 = 수식키 없이, 카메라만. Shift 0.2초 안에 누르면 터미널 스크롤 그대로 |
| KL5(카드별 카메라 기억) | 포커스가 떠날 때(카드가 보일 때만) 배율·카드 기준 위치 저장, 이 브라우저·화면 폭마다. 화살표·라벨·이전/앞으로·Home·End 도착 = 복원, 없거나 카드 크기가 바뀌었으면 기준 배율(BZ) + 최소 이동. **직접 탭·클릭 = 지금 그대로** |
| KL6(라벨 묶기) | 겹치면 "자식 5" 하나, 누르면 목록 |
| KL7(폰) | 라벨 같음, 이전/앞으로 단추 = 십자키 아래 |
| KL8(관리 탁자) | 이번엔 뺌 |
| KL9(카드 맞춤 걸림) | 포커스 카드 안에서 확대·축소하면 카드가 화면에 딱 맞는 배율에서 DZ처럼 걸리고 가운데로(폰은 손을 뗄 때). 기준 배율과 거의 같으면 카드 맞춤 하나만 |
| KL10(걸림 상한) | 125% 그대로(답이 없으면 이대로 한다고 알림). PC 기본 크기 카드는 안 걸림 |
| KL12(라벨이 보이는 때) | 포커스 직후 · 포커스 카드 머리 띠 누름 = **1.5초** / 이동 모드 · Shift 누르는 동안 · 폰 십자키 켜진 동안 = 항상. 카메라 움직임으로는 안 띄움(보려고 움직이면 기억 위치가 바뀜). 마우스 올리면 유지, 글자 치면 바로 숨김. 이동 모드 = 마지막 포커스 카드 기준 |

KL11(라벨이 카드를 가림)은 KL12로 필요 없어짐.

## 구현 때 조심할 것
- 기억 저장은 카메라를 옮기기 **전에**(순서 의존). 이동·선택 모드로 들어가며 포커스가 풀릴 때(`deskFocus` `dropPick`)도 떠남 = 저장
- 폰 키보드가 열린 동안의 카메라는 저장하지 않음(키보드 맞춤 카메라, `kbCamMemo`가 따로 맡음). 키보드가 열려 있으면 라벨도 숨김
- `Table.tsx` `pick`은 화살표 말고 새 카드 열기·모아 보기 목록·실행 목록(`revealCard`)도 씀 -> 복원하는 길과 나눔(카드 열기·목록 = 지금처럼 배율 유지, 기록에는 남김)
- `keyHold` `chord`·위치 판 키(`camSpots.ts` `showPanel`)의 창 capture 순서 의존, `stepDir`가 `watchModeKeys` effect 의존인 것 그대로
- 걸림은 `Board.tsx` `detent`가 지점 하나만 봄 -> 지점 여러 개로. `Board`는 관리 탁자도 씀 = prop 없으면 지금과 같게
- 라벨은 카메라가 움직일 때마다 자리가 바뀜 -> `camStore`를 라벨 컴포넌트만 구독(Table 전체 렌더 금지)

## 구현 계획 (12-31 승인, KW1~KW6 구현)
프론트만(서버·DB 변경 없음). 브랜치 `feat/card-nav`(dev에서). 순서 = KW1 -> KW2·KW4 -> KW3·KW6 -> KW7, KW5는 독립.

| 작업 | 난이도 | 모델 · 누가 | 닿는 코드 |
|---|---|---|---|
| KW1(계산 함수) 카드별 기억·포커스 기록·라벨 자리와 묶기 + 단위 시험 | 중 | Opus 직접 | 새 파일(`feature/desk/`), `kbCamMemo.ts`의 `toMemo`·`memoCam`·`seen` 재사용, 저장 키는 `desk.kbCam`과 따로 |
| KW2(기록·기억 연결) | 상(순서 의존) | Opus 직접 | `pages/Table.tsx` `setSel` 네 곳(`dropPick`·카드 사라짐·`pick`·`onSelect`)·`stepDir`·`revealCardCam`(`tapFocus.ts`) |
| KW3(키) PgUp·PgDn·Home·End | 상(키 순서) | Opus 직접 | `modeKeys.ts` `isMoveArrow`·`deskKeysText`, `CameraTools.tsx` `isMoveChord`·`watchModeKeys`, `camSpots.ts` `showPanel`, `Table.tsx` chord |
| KW4(라벨) 모양·1.5초·목록 | 중(시안 있음) | Opus 직접 | 새 컴포넌트, `Table.tsx` `data-desk-tools` 상자 안 |
| KW5(카드 맞춤 걸림) | 상(관리 탁자 공용) | Opus 직접 | `board/view/Board.tsx` `detent`·`zoom`·`release`, 맞춤 = `zoneCam.ts` `fitCam`(상한 없이) |
| KW6(폰 이전·앞으로 단추) | 하 | Opus 직접 | `QuickPad.tsx` |
| KW7(시험) typecheck·vitest·새 headless + 기존 `f19-tapfocus`·`f14-quick`·`f17-shortcuts`·`f11-spots`·`f6-gesture`(DZ)·`f6-memo` | 중 | Sonnet xhigh, nexus 터미널 새로 엶 | `scripts/check/`(지시문에 "웹 푸시 보내지 말 것", vault·git 금지) |

- 빠른 진행안(추천 안 함): KW5만 Opus nexus 터미널에 동시에. 나머지는 `Table.tsx`에서 만나 못 나눔
- 시험에서 나온 문제는 바로 고치지 않고 모아서 보고 + 고칠 모델을 물음
- 라벨 자리(시안 방식): 화면 가운데에서 카드 가운데로 그은 선이 가장자리와 만나는 곳. 왼쪽·오른쪽 벽에 닿는 끝은 곧게(찰떡), 아래쪽은 배율 알약 띠를 피해 띄움. 부모 = 진한 바탕 + "부모", 자식 = 흰 바탕, 앞에 방향 화살표 + 종류 아이콘. 부모는 묶지 않음. "화면 밖" = 보이는 부분이 24px 미만
- 시안과 실제가 다를 수 있는 것: 시안의 두 손가락 확대는 폰에서 확인 못 함 · 시안의 포커스 기록 줄은 설명용(실제로는 안 만듦)

## 구현 결과 (12-31)
| 무엇 | 어디 |
|---|---|
| 기록·라벨 자리 계산, 상태 | `feature/desk/cardNav.ts` `pushNav`·`navAt`·`placeLabels`, `navStore`(`peek`이 바뀌면 라벨 1.5초) |
| 카드별 카메라 | `kbCamMemo.ts`를 `camMemo(저장 키, 상한)`로 묶음 -> `cardCam` = `desk.cardCam`(200개) |
| 고른 카드 바꾸기 한 곳 | `Table.tsx` `focusCard`(떠나는 카드 저장 -> 기록). `setSel`을 직접 부르지 않는다. 카메라가 애니메이션 중(`BoardHandle.still()` false)이거나 키보드가 열렸으면 저장 안 함 |
| 도착 | `Table.tsx` `go` -> `tapFocus.ts` `arriveCardCam`. 새 카드 열기·목록은 옛 `pick` 그대로(배율 유지, 기록만) |
| 키 | `modeKeys.ts` `moveNavKey`, `CameraTools` `navChord`, 이동 모드 안 = `camSpots.ts` `hooks.nav` |
| 라벨 | `component/NavLabels.tsx`(위치 판·십자키·포커스 카드 머리 띠를 피함, EB → `REF-edge-snap.md`) |
| 걸림 | `board/core/detent.ts`(지점 여럿), 보드 prop `fitStop`(없으면 예전과 같음) |
| 폰 단추 | `QuickPad.tsx` `nav`(관리 탁자는 안 줌), `PAD_NAV` 52 |

- 어기면 안 되는 것: 카메라를 옮기기 전에 `focusCard` · `go`·`navTo`·`stepDir`는 의존이 안 바뀌게(키 감시가 다시 등록되면 위치 판보다 뒤로 감) · 라벨을 카메라 움직임으로 띄우지 않음 · `fitStop`을 안 준 보드(관리 탁자)는 예전과 같아야 함
- KLF1(라벨이 이전·앞으로 줄에 가려짐): `NavLabels` `useBlocks`는 십자 칸 + [이전|앞으로] 줄을 **한 사각형**으로 피함(따로 두면 줄 위로 올린 라벨이 십자 칸과 다시 겹침)
- KLF2(지금 카드로 End·Home): `go`에서 고른 카드가 화면에 보이면 카메라 그대로, 화면 밖이면 기억으로 복원. 이동 모드 안은 예외 없음
- 시험 = `scripts/check/f22-cardnav.mjs`(`ONLY=label,keys,memo,fit,phone,admin`) · 사용자 폰 확인 12-31 14:40 끝

## 버린 방법
| 방법 | 이유 |
|---|---|
| 라벨을 늘 띄움 · 카메라가 움직인 직후 띄움 | 작업 방해 · 보려고 움직이면 기억 위치가 바뀜 |
| 키 Alt+[ ] · Shift+[ ] | 사용자가 Shift로 모으자고 함 · 터미널 `{` `}` 입력과 겹침 |
| 라벨을 누르면 배율 유지 + 가운데 | KL5(카드별 기억) 규칙으로 통일 |
| 카메라 움직임을 모두 기록 | 이전을 여러 번 눌러야 함 |
| 걸릴 때 배율만 맞춤 | 카드가 치우쳐 잘릴 수 있음 |

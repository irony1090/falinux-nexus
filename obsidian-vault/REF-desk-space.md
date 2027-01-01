# REF — SP(여백 한곳으로) (2027-01-01 구현·폰 확인·마감)

> → 이력 `history/desk-space.md` · → 진행 `CURRENT.md` · 가장자리 맞춤 = `REF-edge-snap.md` · 끝 걸림 = `REF-edge-detent.md` · 구역 칸 = `REF-fling.md`

사용자(01-01): 자동 배치에 좌·상·우 패딩이 들어감 → "여백부분도 한곳에서 관리해야할것같은데? … 전부 다 따로 관리하는것같은데"

## 값
모은 곳 = `apps/frontend-react/src/feature/desk/deskSpace.ts`(보드 안 값만 `Board.tsx`). 옆·위 0은 식에 안 나와서 상수가 없음

| 기능 | 옆·위 | 아래 | 값 이름 | 01-01에 바꾼 것 |
|---|---|---|---|---|
| 카드 맞춤 · 끝 걸림 · 탭하면 보이게 · 위치(A~Z) 등록 · 구역 이름표 | 0 | 32 | `CAM_PAD_BOTTOM` | 기준(값 그대로) |
| 자동 배치(ES) | 0 | 32 | `CAM_PAD_BOTTOM`, 칸 사이 `SNAP_GAP`(탁자 px) | 전 8/48·칸 사이 화면 8 |
| 던지기(화면 끝) | 0 | 32 | `CAM_PAD_BOTTOM` `Table.tsx` `flingDrop` | 전 8/48(조사표의 0/40은 틀림: `fling.ts` `FLING_EDGE_GAP` 8을 놓침, 지움). 16px 격자 안쪽 내림(FL-Q18)은 그대로 = 끝에서 탁자 0~15px 뜰 수 있음 |
| 이동 모드 영역 맞춤 | 0 | 12 | `FIT_BOTTOM` | 유지(12-18 사용자가 정함) |
| 전체 보기 | 16(폭 600 미만)·48 + 카드 둘레 12 | 같음 | `board/core/camera.ts` `fit` · `FOCUS_PAD` `Board.tsx` | 유지 |
| 입력칸 포커스 당기기 | 24 | 24 | `REVEAL_MARGIN` `Board.tsx` | 유지(사용자에게 보인 표에는 없음) |
| 키보드 맞춤·걸림 | 0 | 0(키 줄 바로 위) | 상수 없음(`Table.tsx` `kbArea`) | 전 8(KE에서 바꿈) |
| 구역·위치 영역의 벽·칸 사이 | 8 | 8 | `SNAP_GAP` = **탁자 px**(배율 따라 변함) | 유지 |
| 크기 라벨·간이 이동·AI가 보는 화면 | - | 40 | `PILL_BAND`(배율 알약의 실제 높이) | 유지 |

## 어기면 안 되는 것
- `SNAP_GAP` 8은 서버 `internal/supervisor/board/snap.go` `SnapGap`과 같아야 함. 바꾸면 이미 맞춘 카드가 칸과 어긋남(위치 영역은 자리가 같은지로 그 영역 카드를 셈)
- 보드(`src/board`)는 탁자 밖을 import하지 못함(boundary 시험) → 보드 안 값(전체 보기·입력칸)은 보드에 두거나 prop으로 줌

## 작업 (01-01 승인, 구현 끝)
| 작업 | 난이도 | 누가 |
|---|---|---|
| SP1(여백 파일로 모으기) 새 `feature/desk/deskSpace.ts`에 화면 여백·칸 간격·예외를 이유와 함께. 값은 그대로 | 중 | Opus 직접 |
| SP2(자동 배치·던지기 0/32, 자동 배치 칸 사이 = 탁자 기준 8) | 하 | Opus 직접 |
| SP3(시험) 단위 시험·f24(`cellOf`의 `BAND`·`GAP` 기대값도 고침), 나머지는 ES5에 합침 | 하 | Opus 직접 |
- 빠른 진행안 = 병렬 불가(같은 파일들을 이어서 고침)

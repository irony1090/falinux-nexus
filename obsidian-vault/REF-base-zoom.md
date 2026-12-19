# REF-base-zoom — BZ(기준 배율) (마감 12-19 → `INDEX-desk-1219.md`)
> → history/base-zoom.md · → CURRENT.md · 관련 REF-wheel-pan.md "DZ(100% 걸림)"(걸림 규칙 원본) · REF-move-mode.md(HD1·HD2) · REF-settings-footer.md "설정 두 겹" · REF-gesture-rules.md

## 배경 (12-19)
- 사용자: "100%에 걸리는 거 PC·모바일 전부 50%로 잡자. 디바이스별로 걸리는 배율과 초기 화면 배율을 설정할 수 있도록. 둘을 따로 두지 말고 한 가지로 관리"
- 그전: DZ 걸림 = 100% 고정 · 처음 화면 = 전체 맞춤(상한 `FIT_MAX = 1`) · [전체]·알약 두 번·HD1·HD2 = 100%

## 결정
| 번호(이름) | 정한 것 |
|---|---|
| BZ1(처음 화면) | 전체 맞춤은 그대로, **상한만 BZ**(항상 BZ로 여는 것 아님) |
| BZ2(기기 구분) | `(pointer: coarse)` 하나로 PC(마우스) / 터치 두 가지 |
| BZ3(설정) | 설정 키 `baseZoomPc`·`baseZoomTouch` = 퍼센트 정수, **5% 슬라이더**, 20~125(탁자 배율 범위), 기본 50. 설정 두 겹: 계정 = 두 줄, 이 브라우저 = 이 기기 종류 한 줄 + `계정 따름` |
| BZ4(같은 기준 자리) | "모두 같은 기준": DZ 걸림 · 처음 맞춤 · focusId 맞춤 · [전체](알약·위치 판·메뉴·관리 탁자) · 배율 알약 두 번·Home/0 · HD1 · HD2 |
| BZ5(N7 제외) | 폰 키보드 입력칸 맞춤(최소 100%)은 **100% 그대로**(글자 읽기 배율, 12-19 사용자) |

## 구현 (12-19, 브랜치 `feat/base-zoom`)
| 파일 | 한 것 |
|---|---|
| `src/feature/settings/settings.util.ts` | SPECS 두 키 + `ZOOM_PCT` |
| `src/feature/desk/baseZoom.ts`(새) | `isTouchDevice`·`getBaseZoom`·`useBaseZoom`. `deskZoom.ts`에 안 둔 이유 = settings.util이 `DESK_ZOOM`을 읽어 순환 import |
| `src/board/view/Board.tsx` | prop `baseZoom`(기본 1). `FIT_MAX` 지움 -> 렌더 = `base`, 제스처·handle = `baseNow()`(S.current.p에서, 설정을 바꾸면 바로). `detent(s0, f, b)` = log(s/b) 기준. `show(r, maxS = baseNow())` |
| `Table.tsx`·`AdminDesk.tsx` | `baseZoom={useBaseZoom()}`, `show(b, 1)` -> `show(b)` |
| `CameraTools.tsx` | 알약 두 번·Home/0 = `useBaseZoom()`, 툴팁 `두 번 = 50%`, `fitAllOn` 상한 없앰(Board 기본), HD1 `fitCam(…, 0, getBaseZoom())` |
| `zone/zoneCam.ts`·`ZoneLayer.tsx` | `fitCam` 인자 `max`(기본 1), 0.5 아래 다시 계산하는 줄에도 상한. HD2가 `getBaseZoom()` |
| `SettingsPanel.tsx` | `ZoomRow` 슬라이더: 끄는 동안 화면 값만, 놓을 때 저장(계정 = PUT 한 번) |
- 서버는 고칠 것 없음(`settings.go`가 키 이름 형식·개수만 검사)
- 그대로 둔 1: 펼친 항목 `expandCam`(배율 1 = 배치), N7, 영역 끌기 맞춤(상한 = 탁자 최대), 이름표 50% 경계(Q9, 다른 뜻)

## 시험에서 나온 것 (12-19) — 사용자 "고쳐줘" -> 셋 다 고침(Opus 직접)
| 번호(이름) | 내용 | 원인 · 고침 |
|---|---|---|
| BZP1(50% 이름표 판정) | 50%에 걸렸는데(알약 "50%") 이름표가 뜸 | 걸림 곱 `s0 x (b/s0)` = 0.49999999999999994 < `FAR` 0.5(`CameraTools` 이름표 경계). 고침: `Board.tsx` `zoom` 처리기에서 결과가 b와 1e-9 안이면 s = b |
| BZP2(핀치 중 정지 = 움직임 끝) | 핀치로 50%에 250ms 넘게 걸려 있으면 손가락을 댄 채인데 `MOVING_IDLE_MS` 끝 처리(배경 점·이름표 갱신) | 100% 걸림 때도 같은 구조, 지금은 걸림 = 이름표 경계라 보임(Q9 "핀치 중 이름표 안 켬"과 부딪힘). 고침: `markMoving` 타이머가 끝날 때 `pressed && zoomed`(확대 중 손가락 댐)면 다시 걸어 둠 = 놓은 뒤 0~250ms에 풂 |
| BZP3(폰 50% 길게 누르기) | 폰에서 처음 화면 50%일 때 폴더 칸 이름 길게 누름 = 선택 안 됨(100% 상한이면 됨) | 원인: 작게 볼 때 Chrome 터치 보정이 pointerdown 대상을 이름 옆 장비 라벨 단추(`[data-dg-lbl]`)로 옮김 -> `cellDrag.down`이 단추 위 누름으로 보고 무시, 뒤따르는 click이 장비 지정 창을 엶(짧게 눌러도 같음). 보드는 이미 `gesture.ts` `touchTarget`으로 되돌리던 것(찾음-F5-3). 고침: 새 `dir/pressTarget.ts` — `DirCell` capture pointerdown에서 **기록만**, `useItemPress.onClick`·`cellDrag.down` = `pressTarget(e)`로 판정, `DgBtn`·`DgLbl` = 옮겨진 click 무시, ⋮ 묶음 `Contain` = 그 누름은 안 멈춤. 폴더·장비 카드 칸 공통. **재발 방지: 첫 수정은 capture에서 `stopPropagation` -> React capture 처리기는 root에서 돌아 네이티브 사건 자체가 멈춤 = 보드 제스처(el 네이티브 리스너)가 터치를 못 받아 칸 위 핀치가 안 됨(`f3-tagfix` C1·C2 재현, 끄면 통과)** |
| (시험 낡음) | `f3-tagfix` C4 휠 한 칸 변화 기대 0.01(PC 감도 0.25라 0.007) · `f3-tagfix` C5 미니맵(peek = 움직일 때만 보임, 멈춘 뒤 읽어 null — 변경 전 코드도 같음) · `f0-board` 가짜 서버 30초 대기 · `f5-overlap` 없는 "100%로" 단추 | 시험 쪽, 안 고침 |
- 시험: `f4-folder` 터치 길게 누르기 = BZ 100 고정을 풀고 기본 50%로 + 새 검사 2개(길게 누른 뒤 장비 창 안 열림 · 선택 모드 짧게 누름 = 체크 풂) 122/122
- 시험 칸 포트: 5051을 atcha 세션 서버가 써서 칸은 5151·5062로 돌림

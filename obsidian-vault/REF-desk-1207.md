# REF — 탁자 손질 12-07 (작업K·L·M·N)

> 이력 → `history/desk-1207.md` / 현재 진행 → `CURRENT.md` / 앞 묶음 = `INDEX-desk-1205.md` · 카메라 모드 = `REF-camera-mode.md` · 구역 맞춤 약속 = `REF-react-rework-f5.md`
> 12-07 사용자 확인 끝, **마감**: 커밋 `36e1588`·머지 `a39042b`(브랜치 `feat/desk-1207`, push 안 함). 다음 = 작업J(키보드 카메라 카드별 기억, `CURRENT.md`)

## 번호-이름
| 번호(이름) | 한 줄 |
|---|---|
| 작업K(모드 들어가면 포커스 해제) | 카메라·선택 모드에 들어가면 포커스를 풀고, 나오면 되돌림 — **12-08 MF1로 바뀜: 고른 카드도 같이 풀고, 되돌림은 폰 키보드 열린 채일 때만** → `REF-desk-1208.md` "MF1" |
| 작업L(구역 포커스 버튼 여백) | 구역 "이 구역으로 카메라 이동" = 옆·위 0, 아래 32px |
| 작업M(구역 크기 라벨) | 크기 라벨을 맨 위 층·화면 px로, 구역 크기 조절에도 |
| 작업N(구역 칸 맞춘 카드끼리 자리 바꾸기) | 맞춘 카드를 다른 맞춘 카드 위에 0.6초 -> 칸 맞바꿈 |

## 작업K(모드 들어가면 포커스 해제)
- 문제: 터미널 포커스인 채 카메라 모드에 들어가면 Esc가 터미널로 가서 못 나옴(`Table.tsx` Esc는 입력칸 포커스면 일부러 안 끔)
- 결정: KQ1 = 유지되는 모드(알약·메뉴·길게 누르기·Alt/Shift 게이지 다 참·두 번 탭 옆 끌기)로 바뀔 때만, Alt 누르는 동안 일시 모드는 그대로 · KQ2 = 나오면 원래 포커스로 · KQ2b = 폰은 키보드 열린 채 들어갔을 때만 되돌림 · 조율 1 = 키보드 연 채 들어가 키보드가 닫혀도 카메라 그 자리 · 조율 4 = 게이지 다 참 = 유지 모드
- 구현: `deskMode.ts` `setDeskMode(m, lost?)` 한 곳 — 기본 -> 모드 = `parkFocus`(지금 포커스 또는 메뉴가 뺏은 `lost`를 기억, blur), 모드 -> 기본 = `unparkFocus`(모드 안에서 다른 칸에 포커스를 줬으면 그대로). 카메라<->선택 바꿈 = 기억 유지. `bindModeFocus({kbOpen, keepCam})` = Table이 연결(키보드 열림 = `kbStore.open`, `keepCam` = Board 핸들 `keepKeyboardCam`)
  - **순서 의존**: `keepCam`은 blur보다 먼저(blur로 키보드가 닫히면 N7이 열기 전 카메라로 돌아감)
  - `CameraTools.tsx`: 메뉴로 켤 때 되돌려 주던 `giveBack` 없앰 -> `takeLost`(마우스로 5초 안에 빠진 카드 안 포커스)를 원래 포커스로 넘김. 단추 `keepFocus`는 그대로(되돌릴 자리를 body로 비워 둠)
- 폰 실제: **폰+터미널은 키보드 연 채 모드에 들어갈 길이 없음**(알약 = 키보드+터미널 포커스 동안 숨김, 길게 누르기 메뉴가 뜨면 실제 폰은 키보드가 먼저 내려감 — headless는 포커스가 안 빠져 재현 안 됨, 원인 미확정). 사용자 "아예 못 바꾸면 괜찮다" = 그대로. 키보드 연 채 들어가는 경우 = 터미널 아닌 입력칸 + 알약뿐
- 시험: `f6-gesture.mjs` G8 다시 씀 + 새 묶음 K(K1~K6) · `f6-cam.mjs` 폰 3단계

## 작업L(구역 포커스 버튼 여백)
- `zoneCam.ts`: `CAM_PAD`·`CAM_PAD_TOP` 없앰, `CAM_PAD_BOTTOM` = 32(배율 알약에 살짝 가려도 됨). 카메라-1(포커스 버튼) = 구역이 화면 가로를 채움, 세로가 다 들어가면 아래 여백 뺀 곳 가운데, 넘치면 구역 위 변이 화면 맨 위(이름표는 화면 밖). 카메라-2(변 두 번 누르기) `viewBox`도 같은 여백(카메라-3 약속 유지)

## 작업M(구역 크기 라벨)
- 문제: 카드 크기 라벨이 카드 요소 안에 있어 z가 높은 카드에 가려짐, 늘 오른쪽 아래라 화면 밖으로 나감, 구역 크기 조절엔 라벨 없음
- 결정: MQ1 = 라벨을 카드 밖 맨 위 층 · MQ2 = 구역도 카드와 같은 알약, 구역 색(새로 그리기 라벨 `DrawSize`는 그대로) · MQ3 = 손잡이 끄는 동안만(이름표 옮기기·변 두 번 누르기 X) · MQ4 = 잡은 꼭짓점·변 쪽 바깥 8px, 화면 밖이면 안쪽으로(아래 배율 알약 띠 40px도 피함)
- 구현: `board/core/sizeTag.ts` `tagAt`·`dirOf`(n·s·e·w와 t·b·l·r 둘 다) + 단위 시험 · `Board.tsx` `SizeTag`(over 층 뒤 화면 px, `[data-board-size-tag]`, 글자 폭은 그린 뒤 잼) · 속성 `sizeTag`(사용처 라벨, 카드 크기 조절 중이면 그쪽 먼저)·`tagInset` · `ResizeMark`는 꺾쇠만 · `zone.store.ts` `resizing`/`setResizing`(`cancelDraft`가 같이 지움) · `ZoneHandle` 시작·끝 · `Table.tsx` `zoneTag`, `tagInset={{ bottom: PILL_BAND }}`(`zoneCam.ts` `PILL_BAND` 40)
- 알려진 것: 순수 카메라 이동(상태 안 바꾸는 `applyCam`) 동안엔 라벨 자리가 다음 렌더까지 늦을 수 있음. 화면 오른쪽 아래 끝에선 미니맵·푸터가 se/br 손잡이 가운데를 덮음(NQ6, 잡을 수는 있어 그대로)
- 시험: 새 `f5-size.mjs`(M1~M5) · `f2-desk` `ONLY=move` 라벨 읽는 곳

## 작업N(구역 칸 맞춘 카드끼리 자리 바꾸기)
- 결정: NQ1 = 맞춘 카드 A를 같은 구역 다른 칸의 맞춘 카드 B 위에 0.6초 -> 미리보기, 놓으면 맞바꿈(0.6초 안에 놓으면 지금처럼 맞춤 풀림) · NQ2 = 1/2<->1/4도, 최소 안 들어가면 경계선 옮김, 그래도 안 되면 빨강 "좁아서 못 바꿈" · NQ3 = 끄는 카드도 맞춘 카드일 때만, 같은 구역만 · NQ4 = 겹친 칸은 맨 위(z, 같으면 id 큰 쪽) · NQ5 = 못 바꾸는 채 놓으면 A는 원래 칸 그대로(맞춤 유지)
- API: `POST /api/cards/:id/swap {with}` -> `{cards:[A,B]}`. 400(맞추지 않음·다른 구역·같은 칸·자기 자신·with 없음·좁음) · 409(B가 그 칸 맨 위 아님) · 권한 검사가 모양 검사보다 먼저(안 보이는 B = 404). A만 맨 앞, 맞추기 전 크기는 각자 그대로
  - **순서 의존**: 탁자 행 -> 카드 행 둘을 id 오름차순(`moveCards`와 같음, 다르면 교착)
  - 서버 코드 = `card.go` `swapCards`·`topSnapped`·`putInSlot`, 라우트 `board.go`
- 화면: `zone.store.ts` `hoverSwap`(포인터 아래 맨 위 맞춘 카드, `clampSplit` 실패 = bad·armed 없음)·`swapCard`(먼저 반영 -> 응답 두 카드)·`dropSnap`(bad = 제자리) · `SnapMark`(채움 = A가 갈 칸 "바꾸기", 점선 `[data-zone-swap-to]` = B가 갈 칸) · `desk.api.ts` `swapCards`
- 시험: `scripts/check/supervisor/zones.py ONLY=swap` 51 · 새 `f5-swap.mjs`(N1~N7, 폰 터치 포함) 52

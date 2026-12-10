# REF-fling-area — FL-6(위치 영역을 구역처럼)

→ 앞 단계(던지기 규칙·구역) `REF-fling.md` · 이력 `history/fling-area.md` · 지금 상태 `CURRENT.md` · 위치 저장 `REF-cam-spots.md`

12-10 오후, test1에서 FL-5(위치 영역 던지기)를 써 본 사용자 요청: 위치 영역("이동 구역")에 맞춘 카드를 떼도 원래 크기로 안 감 · 영역 안에서 끌어 벽에 머물러도 안 맞춰짐 -> "공유구역과 똑같은 취급". 브랜치 `feat/fling`.

## 정한 것 (사용자)
| 번호(이름) | 정한 것 |
|---|---|
| Q-FL4(영역 맞춤 기억 위치) | **서버 저장**(다른 기기에서 끌어도 원래 크기로) |
| Q-FL6(원래 위치의 쓰임) | 원래 위치는 저장 안 함(크기만) |
| Q-FL5(똑같은 취급의 범위) | 머물러 맞추기(1/2·1/4·위 더 머물면 꽉) · 떼면 원래 크기 · **경계선 끌기도 넣음** · 자리 바꾸기(내 추천 = 넣음, 사용자가 따로 답하진 않음) |
| 영역을 바꾸면 | 맞춘 카드가 새 자리·크기로 따라감 |
| Q-FL7(영역을 어디에 둘지) | **안 B = 카드 기억만 서버**, 영역 자리·비율은 이 브라우저(`camSpots`). 버린 안 A(서버 개인 구역) = 구역끼리 못 겹침(`ZonesClash`)·카드 `zone_id` 하나·공유 판정을 다 고쳐야 해서 |
| Q-FL8("변경"의 뜻) | 같은 글자에 다시 등록 = 맞춘 카드가 새 자리·크기로 따라감 · **브라우저 창 크기만 바뀔 때 = 안 따라감**(영역 크기 = 등록 순간 화면으로 고정) · 위치 삭제 = 제자리에서 원래 크기로 풀림 |
| Q-FL9(진행안) | 빠른 진행안(FL-6d만 Opus 칸) — 실제로는 FL-6d가 작아(띠 컴포넌트에 받는 쪽만 일반화) 내가 직접 함(FL-E9) |

## 구조
- **영역은 이 브라우저에만**(`camSpots.ts`, localStorage `nexus.user.desk.camSpots`): `CamSpot`에 `id`(열쇠, 다시 등록해도 같음) · `sw`·`sh`(등록한 순간의 화면 px -> 영역 크기 고정) · `split`(경계선 비율, 구역 `Split`과 같은 모양). 옛 저장값은 처음 그릴 때 지금 화면 크기로 채움(`fillSpots`)
- **서버는 카드별 기억만**(마이그레이션 `00011_card_area.sql`): `cards.area_key`·`area_slot`·`area_pre_w`·`area_pre_h`(넷이 같이 차고 같이 빔, `snap_slot`과 같이 못 참). 자리·크기는 카드 x·y·w·h 그대로 = 서버가 칸 자리를 계산하지 않음
- **그 영역의 카드** = `card.area.key`가 영역 열쇠와 같고 **자리가 그 칸과 같은(1px)** 카드(`spotSnap.ts` `inSpot`). 서버·다른 기기가 옮긴 카드는 자리가 달라 영역에서 빠진 것으로 봄(기억은 남아 끌면 원래 크기로)
- 칸 식·던지기·머물러 맞추기 규칙은 구역 것을 그대로(`zone/snap.ts` `slotRect`·`clampSplit`, `zone/fling.ts` `fling`·`dwell`). 영역 칸 = `spotSlots.ts` `spotSlotRect`(4000을 넘으면 칸 가운데)

## API (FL-6a)
| 길 | 동작 |
|---|---|
| `POST /boards/:hash/cards/area {key, items: [{id, x, y, w, h, slot}], free: [{id, x?, y?}], front?}` | 주인만(아니면 403). items = 그 자리·크기로 놓고 기억(놓기 전 크기는 처음 것 유지, 구역 맞춤이 있었으면 그 `pre`) / free = 기억을 지우고 놓기 전 크기로(x·y 없으면 제자리, 기억 없는 카드는 그대로) / front = 목록 중 하나를 맨 앞으로. 한 트랜잭션, CARDS:CHANGE 사람마다 한 번. 잠금 = 탁자 행 -> 카드 행 id 오름차순(`moveCards`와 같음). 1~64장, 응답 `{cards}`(id 오름차순) |
| `PATCH /cards/:id {x, y}`·`POST /cards/move` (영역 표시 없이 자리만) | 기억이 있으면 **놓기 전 크기로 되돌리고 기억 지움**(`placeAt`) = 옛 프론트·다른 기기에서 끌어도 풀림 |
| `PATCH /cards/:id {w, h…}` | 준 크기로, 기억 지움 |
| 구역에 맞춤·던짐 | 놓기 전 크기를 구역 맞춤 `pre`로 넘기고 기억 지움(`arrangeZone`) |
| 다른 탁자로 옮김(`MoveCardToBoard`) | 놓기 전 크기로, 기억 지움 |
| 카드 응답 | `area: {key, slot, preW, preH} | null` |
- 구역을 옮길 때 그 위 카드가 같이 밀리는 길(`ShiftZoneCards`)은 기억을 안 건드림(자리가 달라져 영역에서만 빠짐, FL-E5)

## 프론트 (FL-6b~6e)
| 번호(이름) | 한 일 | 파일 |
|---|---|---|
| FL-6b(위치 저장 확장) | `id`·`sw`·`sh`·`split`, `fillSpots`·`setSpotSplit`·`watchSpots`(다시 등록·지움 알림) | `camSpots.ts` |
| FL-6c(머물러 맞추기·떼기·자리 바꾸기) | `zone.store.ts`의 맞춤 흐름을 "맞출 곳"(`SnapTarget` = 구역 또는 영역)으로 일반화: `hoverSnap`이 구역이 없을 때 영역을 봄(주인만, 구역 우선 FL-Q16), `dropSnap`이 영역이면 `spotSnap`의 `drop`. `SnapPreview.spot` = 영역 열쇠. 떼기 = `heldSize(card)`(snap 또는 area)로 Table·`unsnapCard`가 같이 다룸 | `zone/zone.store.ts` · `spotSnap.ts`(새, `flingSpot.ts`를 대신함) · `pages/Table.tsx` · `api/desk.api.ts`(`CardArea`·`heldSize`·`areaCards`) |
| FL-6d(경계선 끌기) | 구역 띠(`ZoneSplits`·`SplitBar`)가 받는 쪽을 `SplitHost`로 일반화, 영역 띠 = `[data-spot-split="<글자>-<축>"]`. 끄는 동안 = `zoneLiveStore.spotDraft`(Table이 카드 자리에 덮어씀), 놓으면 비율 저장 + 카드 다시 놓기 | `zone/ZoneLayer.tsx` · `spotSnap.ts` `draftSpotSplit`·`commitSpotDraft` |
| FL-6e(다시 등록·지움) | 같은 글자에 다시 등록 = 열쇠·비율 그대로 새 자리·크기 -> 그 영역 카드를 새 칸으로 / 지움 = 그 열쇠의 카드 전부를 제자리에서 놓기 전 크기로 | `camSpots.ts` `saveSpot`·`dropSpot` · `spotSnap.ts` `watchSpots` |
- zone.store가 spotSnap을 import하면 순환이라 **spotSnap이 `bindSpotSnap`으로 등록**한다(Table이 spotSnap을 import해 로드됨)

### 구현하며 정한 것 (사용자 규칙에 없던 곳)
| 번호(이름) | 정한 것 | 이유 |
|---|---|---|
| FL-E1(영역이 좁을 때) | 구역처럼 경계선을 옮겨 맞추고, 그래도 종류 최소가 안 들어가면 "영역이 좁아 여기에 맞출 수 없습니다" + 그냥 놓임. FL-5의 "최소 크기로 칸 가운데(칸을 넘침)"는 버림 | 구역과 같은 취급. 넘치게 놓으면 자리로 칸을 판정할 수 없음 |
| FL-E2(영역의 카드 판정) | 열쇠 + 자리 일치 | 서버가 영역을 몰라, 구역 이동·다른 기기가 옮긴 카드를 가려낼 방법이 자리뿐 |
| FL-E3(영역 카드의 변 끌기) | 됨(준 크기로 바뀌고 영역에서 빠짐). 구역 맞춤 카드는 지금처럼 못 함 | 다른 기기에서 본 영역 카드(그 기기엔 영역이 없음)를 못 고치면 안 됨 |
| FL-E4(밀려난 카드) | 던진 카드가 있던 자리로 **놓기 전 크기**로. 그 자리가 공유 구역 위거나 던진 카드가 구역 맞춤이었으면 칸에 겹쳐 둠 | FL-D7을 기억이 생긴 데 맞춤. 던지기 한 번으로 카드가 공유되면 안 됨 |
| FL-E5(구역이 영역 카드를 밀 때) | 기억은 남고 영역에서만 빠짐 | 서버 길을 늘리지 않음 |
| FL-E6(주인만) | API 403, 프론트도 주인만(방문자에게 영역은 그려지기만 함) | FL-D6 그대로 |
| FL-E7(다시 등록한 영역이 좁으면) | 그 영역 카드의 맞춤을 풂(제자리, 놓기 전 크기) + 알림 | 안 들어가는 칸에 둘 수 없음 |
| FL-E8(다른 영역 칸에서 던진 카드와 맞바꿈) | 밀려난 카드는 그 칸이 아니라 던진 카드가 있던 자리로(FL-E4) | 구역의 FL-D4(다른 구역 칸으로)를 영역에는 안 넣음 — 단순하게 |

## 지킬 것
- 영역의 칸에 놓인 카드는 늘 그 영역 방향(`split.dir`)의 칸 — `place`·`drop`·`commitSpotDraft`가 구역과 같은 규칙으로 지킴
- 영역 카드의 자리는 `spotSlotRect(영역, 비율, 칸)`와 같아야 "그 영역의 카드" — 비율(`setSpotSplit`)과 카드 자리(`areaCards`)를 **같이** 바꿀 것(`commit` 하나로만)
- 서버 `UpdateCardPlace`는 맞춤·영역 기억을 통째로 덮어씀(안 주면 지워짐) — 새로 부르는 곳은 남길 값을 꼭 넘길 것

## 확인 (12-10)
- Go build·vet·`go test ./internal/supervisor/... ./cmd/supervisor/...` · typecheck · vitest 500 통과
- 개발 서버(8011+8022, 임시 탁자 `fl6-smoke`를 만들어 쓰고 지움): 옛 저장값 채움 · 던짐 = 위 1/2 + `area` 기억 · 가로 경계선 끌기(비율 0.5465 저장, 카드 높이 418 -> 458) · 천천히 끌어냄 = 480x432로 되돌아감 · 왼쪽 벽에 머묾 = `l`(영역 방향 row -> col, 다른 카드 `b` -> `r`)
- 못 본 것: 자리 바꾸기 · 다시 등록 · 지움 · 다른 기기 → FL-6f(시험)

## 시험(FL-6f)에서 나온 것
| 번호(이름) | 내용 | 상태 |
|---|---|---|
| FL-C1(영역 API의 int32 넘침) | `areaCards`가 `int32()`로 줄인 뒤 범위를 봐서 x = 2^32+100이 100에 놓임 | 고침(12-10): 검증 고리에서 int로 `ValidPos`(items·free), 크기는 int로 `Fit` 뒤 int32 |
| FL-C2(구역 크기를 줄일 때 영역 기억이 지워짐) | `zone.go` `moveCard`(구역이 맞추지 않은 카드를 밀어 넣는 길)가 `UpdateCardPlace`에 영역 기억을 안 넘김 = "지킬 것" 셋째 줄을 내가 어김 | 고침(12-10): area 네 칸을 `card.*`로 넘김. `UpdateCardPlaceParams{`를 쓰는 곳 9군데를 다시 봄(나머지는 구역 맞춤 카드라 영역 기억이 없음) |
| FL-C3(영역 카드의 변을 끌면 원래 크기로 돌아감) | 영역 카드의 변을 끌면 크기가 안 늘고 놓기 전 크기로 줄며 영역에서 빠짐. 보드는 크기 조절도 x·y·w·h를 다 보내는데 `Table.tsx` `onItemsChange`가 x·y만 보고 끌어냄(`unsnapCard`)으로 보냄 = FL-E3(영역 카드의 변 끌기)이 처음부터 안 됐음 | 고침(12-10 저녁): w·h가 없을 때만 끌어냄, 있으면 `moveCard`(서버 `placeAt`이 준 크기로 놓고 기억을 지움) |
| FL-C4(다시 등록 알림 덮임) | 좁은 영역에 다시 등록하면 "새 영역이 좁아 맞춤을 풀었습니다"가 곧바로 "A에 덮어써서 등록"에 덮임(알림 자리는 하나, `saveSpotBy`가 `saveSpot` 뒤에 알림) | 고침(12-10 저녁): 지켜보는 쪽(`watchSpots`)이 덧붙일 말을 돌려주고 `saveSpotBy`가 한 알림으로 합침 |

# INDEX — 탁자 12-10~11 묶음: FL(던져 맞추기) · CT(카드 터치 손질) (마감 12-12, 배포 `261210-fling`·`261211-nametag`)

> 세션 시작 시 읽지 않는다. 이 파트의 REF가 필요할 때 여기서 고른다. → `MEMORY.md` · `HISTORY.md` · `CURRENT.md`

## 파트 요약
FL(던져 맞추기) = 카드를 던져 카메라 끝·공유 구역·위치 영역에 자석 배치 + FL-6(위치 영역을 구역처럼). master `a271ab6`(태그 `supervisor-261210-fling`), test3·집 서버 배포 12-10 밤.
CT(카드 터치 손질) = NL1(이름표로 끌기)·TR1(두 손가락 크기 조절)·TD1(터치 머리 띠 끌기)·NL3(이름표 오른쪽 위)·TR2(잡은 쪽 고정)·NL4(보이는 부분 오른쪽 위) + 같은 배포의 ZM1(최대 배율 125%)·GT1(손님 터미널). 태그 `supervisor-261211-nametag`, test3·집 서버 배포 12-11 낮. 사용자 마감 확인 12-12("마감하고 색인까지해줘").

## REF / history
| 묶음 | REF | history |
|---|---|---|
| FL(던져 맞추기) | `REF-fling.md` | `history/fling.md` |
| FL-6(위치 영역을 구역처럼) | `REF-fling-area.md` | `history/fling-area.md` |
| CT(카드 터치 손질) NL1·TR1 | `REF-card-touch.md` | `history/card-touch.md` |
| CT 이름표 손질 NL3·TR2·NL4 + ZM1·GT1 | `REF-card-touch-nametag.md` | `history/card-touch-nametag.md` |
| CT TD1(터치 머리 띠 끌기) | `REF-card-touch-td1.md` | `history/card-touch-td1.md` |
| 배포 기록 | `REF-home-deploy-updater-1209.md` "12-10 저녁" · `REF-home-deploy-updater-1211.md` "12-11 이름표" | — |

## 이 파트에만 해당하는 결정
- 없음 — 코드를 다시 건드릴 때 지킬 것(아래 "CURRENT 어기면 안 되는 것" 원문)은 다른 파트에서도 해당해 MEMORY에 한 줄 포인터("불변(FL·CT)")로 남김

## 마감 때 열려 있던 질문 = 지금대로 둠 (사용자가 꺼내면 다시)
| 번호(이름) | 원문 |
|---|---|
| Q-FL1(구현하며 정한 것) | "규칙에 없던 곳은 제가 정해서 넣었습니다. 생각과 다른 것이 있으면 알려 주세요"(FL-1~5의 FL-D1~D9, 12-10 낮) + FL-6에서 정한 FL-E1~E8(17시쯤 "영역이 좁으면 알림만 띄우고 그냥 놓임 · 영역 카드도 변을 끌어 크기를 바꿀 수 있고 그러면 영역에서 빠짐"만 말로 알림) | 사용자 규칙에 없던 곳을 내가 정함 — 다르면 서버 규칙·시험 값·프론트를 같이 고쳐야 해서 dev 머지 전에 확인 | 지금대로 두기 추천. 답이 없으면 한 번 더 묻고, 그래도 없으면 지금대로 머지 | `REF-fling.md` "구현하며 정한 것" · `REF-fling-area.md` "구현하며 정한 것" |
| Q-FL2(폰 확인) | "test1은 새 코드로 떠 있어 바로 써 보실 수 있습니다" + "위치 영역은 일부러 아주 흐리게 그렸습니다. 너무 안 보이면 진하게 하겠습니다" + (17시) "FL-B3(던지기 속도를 처리 시각으로 잼) 수정은 실제 기기에서 아직 확인 못 함" | 던지는 느낌·흐림 정도·FL-6 동작(머물러 맞추기·떼기·경계선·다시 등록)은 사용자 손으로만 확인됨. 12-10 오후 한 번 써 보고 FL-6을 요청함(그 뒤 고친 것은 아직 안 써 봄) | 지금 값으로 두고 사용자 말에 따라 `SpotAreas.tsx`·`feature/desk/fling.ts` 상수 조정 | `REF-fling-area.md` "확인" |
| Q-FL10(위치 화면에서 화면 끝 끌기) | "위치를 등록한 바로 그 화면에서는 영역 벽이 화면 끝과 같아, 카드를 화면 끝으로 끌면 카메라가 밀리지 않고 영역 맞춤이 걸립니다 … 화면 끝 동작은 지금대로 둘까요?"(12-10 18:20) | 사용자가 요청한 "엣지에서 자석 배치"의 결과지만 그 화면에서는 끌어서 카메라를 못 밈(시험 칸 실측: 1.5초 끌기, 위치 없음 tx 0 -> -539 / 있음 0 -> 0). 바꾸면 `zone.store.ts` `hoverSnap`의 영역 대상 판정과 시험이 같이 바뀜 | 지금대로(영역 맞춤 우선) 추천 / 화면 끝과 겹친 벽에서는 카메라 밀기 우선 | `REF-fling-area.md` "시험에서 나온 것" |
| Q-FLc(FL·CT 파트 마감) | (12-11 14:5x에 CT와 같이 다시 물음, 12-11 밤까지 답 없음) "FL 파트를 마감으로 볼지 정해 주시면 vault의 FL 줄을 색인으로 접겠습니다"(12-10 18:4x, 답 없음) | 마감이면 MEMORY·HISTORY의 FL 줄을 INDEX로 접음(MEMORY 9.8k자, 한도 근처) | 사용자가 써 본 뒤 마감 추천 — CT 마감 때 같이 물어도 됨 | `REF-fling.md` · `REF-fling-area.md` |

## 옮긴 줄 원문 (12-12)
### MEMORY "진행 중 파트"(FL·CT 부분이 들어 있던 줄 전체)
- **진행 중 파트**: CT(카드 터치 손질, 12-10 밤~, 12-11 배포 `261211-nametag`) → `REF-card-touch.md` ↔ `history/card-touch.md` · 이름표 손질(NL3·TR2·NL4) `REF-card-touch-nametag.md` ↔ `history/card-touch-nametag.md` · TD1 `REF-card-touch-td1.md` ↔ `history/card-touch-td1.md` · FL(던져 맞추기, 12-10 dev 머지 `f18951a`, 폰 확인·마감 대기) → `REF-fling.md` ↔ `history/fling.md` · FL-6(위치 영역을 구역처럼) `REF-fling-area.md` ↔ `history/fling-area.md` / LT(터미널 지연, 12-11~) `REF-term-latency.md` ↔ `history/term-latency.md` · 2차 측정(사용자 기록·WebGL 실험) `REF-term-latency-trace.md` ↔ `history/term-latency-trace.md` · H2(WebGL 그리기) 설계 `REF-term-webgl.md` ↔ `history/term-webgl.md` · 구현·시험 `REF-term-webgl-build.md` ↔ `history/term-webgl-build.md` / 폰 정지 깜빡임(고침·배포 끝, 실사용 확인 대기)·발열 조사 → `REF-rest-flicker.md` / 마감 파트(세션 시작 시 안 읽음, REF가 필요하면 INDEX부터) 목록·최근 순서 = `HISTORY.md` "마감 파트"

### HISTORY "진행 중"
- CT(카드 터치 손질, 12-10 밤~): 이름표로 끌기·두 손가락 크기 조절·이름표 오른쪽 위·잡은 쪽 고정 → `history/card-touch.md` ↔ `REF-card-touch.md` · 이름표 오른쪽 위·잡은 쪽 고정·보이는 부분 오른쪽 위(NL3·TR2·NL4) → `history/card-touch-nametag.md` ↔ `REF-card-touch-nametag.md` · 터치 머리 띠 끌기(TD1) → `history/card-touch-td1.md` ↔ `REF-card-touch-td1.md`
- FL(던져 맞추기, 12-10~ 조율·구현·시험): 카드를 던져 카메라 끝·구역·위치 영역에 자석 배치 → `history/fling.md` ↔ `REF-fling.md` · FL-6(위치 영역을 구역처럼, 12-10) → `history/fling-area.md` ↔ `REF-fling-area.md`

### CURRENT "하던 일"
| RN·웹 푸시·간이 이동·배포(12-10까지) | 끝 — 원문 `history/current-archive-15.md`, 파트 = `INDEX-desk-1209.md` | 끝(배포 `261210-fling`에 포함) | `INDEX-desk-1209.md` |
| FL(던져 맞추기) | 카드를 던져 카메라 끝·공유 구역·위치 영역에 자석 배치 + FL-6(위치 영역을 구역처럼) | **끝: dev `f18951a` -> master `a271ab6`(태그 `supervisor-261210-fling`) push, test3·집 서버 배포(12-10 밤)**. 남은 것 = 사용자 폰 확인(Q-FL1·Q-FL2·Q-FL10)·파트 마감(Q-FLc) | `REF-fling.md` · `REF-fling-area.md` · `REF-home-deploy-updater-1209.md` "12-10 저녁" |
| CT(카드 터치 손질) | NL1·TR1·TD1·NL3·TR2·NL4 + 같은 배포의 ZM1(최대 배율 125%)·GT1(손님 터미널) | **끝: dev `2734a43` -> master 태그 `supervisor-261211-nametag`, test3(14:25)·집 서버(14:4x) 배포**. 남은 것 = 파트 마감(Q-FLc와 같이) | `REF-card-touch.md` · `REF-card-touch-nametag.md`(NL3·TR2·NL4·ZM1·GT1) · `REF-card-touch-td1.md` |

### CURRENT "어기면 안 되는 것"
  - FL(던져 맞추기)·FL-6(위치 영역): 구역 맞춘 카드 칸 규칙 · 칸 식은 Go와 프론트 같이(`testdata/fling.json`) · `spotSnap.ts` `commit` 하나로 · 서버 `UpdateCardPlace`는 통째로 덮어씀 · 던지기 시각 = `evT` 하나 → `REF-fling.md` "지킬 것" · `REF-fling-area.md` "지킬 것"
  - CT(카드 터치): 이름표 누름은 `gripTarget`으로 머리 띠 누름으로 바꿈(이름표에 `data-board-item`을 붙이지 않음 — `Edges.tsx` 등이 그 속성으로 카드를 찾음) · TR1은 `sizeStart`가 `'size'`를 준 뒤에만 `resizeMove`·`resizeEnd` · 끄는 중엔 끄는 손가락(`dragPid`) 움직임만 카드를 옮김 · 크기 조절 중 첫 손가락 움직임을 `dragMove`로 보내지 않음(하나씩만) · TD1의 터치 리스너는 보드가 아니라 창에, touchstart는 막지 않음 · TR2: 크기 조절 고정점 = 잡은 쪽(오른쪽 위 이름표 = 오른쪽 위 고정) · 이름표 닫기 단추는 `data-board-grip` 상자 밖에, X 보일지 `tagClose` = renderItem 닫기 규칙과 같게(이동·선택 모드는 X 숨김) · NL4: 이름표 자리는 over 층 `--board-vl`·`vt`·`vr`로만(크기는 묶인 배율 `s`), 보드 좌표 층에 will-change 추가 금지 → `REF-card-touch.md` · `REF-card-touch-nametag.md`
  - ZM1: 탁자 배율 한도는 `feature/desk/deskZoom.ts` `DESK_ZOOM` 한 곳(판 엔진 `DEFAULT_ZOOM`은 그대로) · 위치 영역 크기는 `spotAreaRect`(저장된 배율) · GT1: 손님에게 여는 API는 `requireVisitor`로 일부러만(기본 거절), 손님은 언제나 보기(10) → `REF-card-touch-nametag.md` "ZM1·GT1"

# REF — 웹 푸시 약속 (WP2(약속 확정), 2026-12-09)

> → 결정·조사 `REF-web-push.md` · → 이력 `history/web-push.md` · → `CURRENT.md`
> 서버(WP3)·프론트(WP4·WP5)·시험(WP6)이 **이 문서만 보고** 따로 작업한다. 바꾸면 여기부터 고치고 세 쪽에 알린다

## 키 모양
| 키 | 모양 | 보관 |
|---|---|---|
| 송신 키 | `nxs_` + base64url(32바이트) | `push_send_keys.key_hash`(sha256 hex)만. 만들 때 응답에 한 번 |
| 수신 공개키 | `nxp_` + 32자 hex | `users.push_key`(유일, DB 기본값이 만들어 넣음) |
| VAPID | base64url 공개·비밀 한 쌍 | 서버 env `VAPID_PUBLIC`·`VAPID_PRIVATE`·`VAPID_SUBJECT`(https 주소 또는 mailto). 빈 값 = 푸시 전송 끔(받은 알림 목록은 동작) |

## API (`/api/push` 아래)
### 세션 쿠키로 부르는 것
| 메서드·경로 | 누구 | 요청 -> 응답 |
|---|---|---|
| `GET /push/config` | 회원·손님 | -> `{vapidPublicKey, pushKey, pushOn, mutedZones: number[], zones: [{id, name, board, boardDefault, owner, own, members, muted}], unread}` (`vapidPublicKey` "" = 서버 푸시 끔, `zones` = 내가 닿는 구역·내 탁자 먼저, 12-09 시안 뒤 추가) |
| `PUT /push/subscription` | 회원·손님 | `{endpoint, keys:{p256dh, auth}}` -> `{}`. 같은 endpoint가 있으면 주인·세션을 지금 로그인으로 바꿈(N5) |
| `DELETE /push/subscription` | 회원·손님 | `{endpoint}` -> `{}`(내 것만 지움, 없어도 200) |
| `PUT /push/on` | 회원·손님 | `{on: bool}` -> config 모양 |
| `PUT /push/zones/:id/mute` | 회원·손님 | `{muted: bool}` -> config 모양. 내가 주인이거나 든 구역만(아니면 404) |
| `GET /push/send-keys` | 회원 | -> `[{id, name, createdAt, lastUsedAt}]`(초, 안 썼으면 null) |
| `POST /push/send-keys` | 회원 | `{name}` -> `{id, name, createdAt, lastUsedAt, key}`(key는 이때만). 이름 1~40자, 사람마다 16개 |
| `PATCH /push/send-keys/:id` | 회원 | `{name}` -> 목록 항목 모양 |
| `DELETE /push/send-keys/:id` | 회원 | -> `{}`(남의 id = 404) |
| `GET /push/inbox?before=<id>&size=<n>` | 회원·손님 | -> `{items: [{id, senderName, title, body, link, readAt, createdAt}], unread}` 최신순, size 기본 30·최대 100 |
| `POST /push/inbox/read` | 회원·손님 | `{ids?: number[]}`(없음 = 전부) -> `{unread}` |
| `DELETE /push/inbox/:id` · `DELETE /push/inbox` | 회원·손님 | -> `{unread}` |

### 송신 키로 부르는 것 (`Authorization: Bearer nxs_…`, 세션 없음)
| 메서드·경로 | 요청 -> 응답 |
|---|---|
| `POST /push/send` | `{to?: string[], title, body?, link?}` -> `{sent: string[], rejected: string[]}`(둘 다 수신 공개키) |
| `GET /push/targets` | -> `[{pushKey, nickname, self, zones: string[]}]` 내가 보낼 수 있는 사람(본인 포함). **세션 쿠키로도** 부를 수 있음(화면의 "보낼 수 있는 사람") |

- `to` 없음·빈 배열 = 본인. 최대 20개, 겹친 키는 한 번. **빈 항목(`""`·공백·`null`)이 있으면 400**(12-09 시험에서 정함 — 버리면 본인에게 조용히 감)
- `title` 1~80자 · `body` 0~2000자 · `link` = `/`로 시작하는 앱 안 경로만(512자, `//` 금지 — 바깥 주소로 보내는 알림 막기)
- `rejected` = 없는 키·관계 없음·받는 사람이 꺼 둠을 **구분 없이** 한 목록(수신 설정·키 존재 여부를 알려 주지 않음)
- 오류: 키 없음·틀림·정지된 회원 = 401 · 모양 틀림 = 400 · 횟수 제한 = 429(보내는 사람마다 분당 30·시간당 600)
- 응답은 기록(받은 알림 목록)까지 끝난 뒤 나감. 브라우저 푸시 전송은 응답 뒤 따로(실패해도 응답은 200)

## 허용 판정 (DB 함수 한 곳 `push_allowed(sender, target)`)
1. 받는 사람 `push_on`이 꺼져 있으면 거절(본인에게 보내기도)
2. 본인 = 허용
3. 둘 다 닿는 구역(주인이거나 `zone_members` 행)이 있고, 받는 사람이 그 구역을 끄지 않았으면 허용. 단계(보기·조작·편집)는 안 봄
- 손님 = 송신 키를 못 만듦(받기만, P2)

## 푸시 본문 (서비스 워커가 받는 JSON, 3000바이트 안)
`{id, title, body, link, sender}` — body는 넘치면 잘라 보냄(전체는 받은 알림 목록). TTL 24시간
- 서비스 워커(`/sw.js`): `push` = 늘 `showNotification(title, {body, tag: "nx-"+id, data:{id, link}})` · `notificationclick` = 열린 창이 있으면 앞으로 + `postMessage({type:"push:open", id, link})`, 없으면 `openWindow(link || "/")`
- **서비스 워커는 앱 파일을 캐시하지 않는다(fetch 핸들러 없음)** — 옛 화면이 남는 일을 막음. `install` = `skipWaiting`, `activate` = `clients.claim`

## 구독 수명 (N5)
| 일 | 서버 | 브라우저 |
|---|---|---|
| "이 브라우저에서 받기" 켬 | `PUT /push/subscription` | 권한 요청 -> `pushManager.subscribe({userVisibleOnly:true, applicationServerKey})` -> 표시 저장 `localStorage["push.on."+userId]` |
| 끔 | `DELETE /push/subscription` | `unsubscribe()` + 표시 지움 |
| 로그아웃·세션 만료·다른 기기에서 끊기 | 세션 행 삭제 -> 구독 행도 같이 삭제(DB 참조) | 그대로 둠 |
| 다시 로그인(같은 사람) | `PUT`(자동) | 표시가 있고 권한이 허용이면 자동으로 다시 등록. VAPID 키가 달라졌으면 `unsubscribe` 뒤 다시 |
| 다른 사람이 같은 브라우저에 로그인 | 그 사람이 켜면 `PUT` -> 주인 바뀜 | 표시는 사람마다 따로 |
| 전송 결과 404·410 | 그 구독 삭제 | - |
- 구독 endpoint는 **https + 푸시 서비스 호스트만** 받음: `fcm.googleapis.com` · `*.push.services.mozilla.com` · `*.push.apple.com` · `*.notify.windows.com`. 서버가 사용자가 준 주소로 요청을 보내므로 안쪽 주소를 넣는 공격을 막음. 시험용 = env `PUSH_EXTRA_HOSTS`(쉼표, `127.0.0.1:포트` — 이 목록은 http도 허용)

## 실시간·기타
- 소켓 `PUSH:CHANGE {unread}`(`USER:<id>` 토픽): 받은 알림이 생김·읽음·지움 -> 화면은 목록을 다시 읽음
- 구역 사람 응답(`zoneMemberResponse`)·누가 와 있나(`presenceUser`)에 `pushKey` 추가
- 7일 지난 `push_inbox` 행 삭제(주기 고루틴)
- shell 실행 때 `NEXUS_PUSH_URL` = `<서버 주소>/api/push/send`를 넣음(PL2(주소 자동 주입), `PUBLIC_URL` 없으면 실행 요청의 Origin). process 행에는 저장 안 함
- VAPID 키 만들기 = `supervisor -vapid`(두 줄 출력 뒤 끝)

## 구현하며 정한 것 (12-09, WP3·WP4)
- 사람마다 구독 20개까지(넘으면 400) · `VAPID_PUBLIC`·`VAPID_PRIVATE`는 둘 다 있거나 둘 다 없어야 하고, 있으면 `VAPID_SUBJECT` 필수(서버가 안 뜸)
- 알림을 누르면 **서비스 워커가 직접** `POST /api/push/inbox/read {ids:[id]}`를 부른다(창이 없어 새로 여는 경우에도 읽음 처리되게). 열린 탭의 `push:open` 처리도 읽음을 한 번 더 부름(무해)
- 기기 상태 판정 순서: `needs-install`을 `unsupported`보다 먼저(아이폰 사파리 탭에는 PushManager가 없어 순서가 반대면 "홈 화면에 추가" 안내를 못 보임)
- `on` = 표시 + 권한 허용(브라우저에 구독이 실제로 있는지는 `syncDevice`가 맞춤)
- 알림 눌러 이동 = 라우터를 import하지 않고 `history.pushState` + `popstate`(react-router가 받아 이동)
- 푸시 전송 로그에는 endpoint 호스트만 남긴다(경로에 그 브라우저로 보내는 토큰이 있음)
- 푸시 서비스로 가는 요청은 3xx를 따라가지 않는다(안쪽 주소로 돌려보내기 막기)

## 코드 위치
| 쪽 | 파일 |
|---|---|
| DB | `internal/supervisor/db/migrations/00009_push.sql`(테이블 4 + `users.push_key`·`push_on` + 함수 `push_reach`·`push_allowed`) · `query/push.sql` |
| 서버 | `cmd/supervisor/router/push.go`(세션 API) · `pushSend.go`(보내기·대상·전송·주기 정리·`pushURLEnv`) · `push_test.go` · `constants/env.go`(VAPID) · `main.go`(`-vapid`) · `protocol/messages.go`(`PUSH:CHANGE`) |
| 프론트 | `public/sw.js`·`manifest.webmanifest`·아이콘 3개 · `src/feature/push/`(`push.api`·`push.util`·`pushDevice`·`push.store`) · `app/bootstrap.ts`(`bindPush`) |
| 시험 | `scripts/check/supervisor/push.py`(+ `push_fake.py`) |

## 보내기 예
```sh
curl -s -X POST "$NEXUS_PUSH_URL" -H "Authorization: Bearer $PUSH_KEY" \
  -H 'Content-Type: application/json' -d '{"title":"build done","body":"ok"}'
```
(`PUSH_KEY`는 사용자가 환경 변수 프리셋에 넣은 송신 키. `NEXUS_`로 시작하는 이름은 프리셋에 못 씀)
- **12-14 밤 사용자: 송신 키 변수 이름 = `NEXUS_PUSH_KEY`로 바꿈**(안내 페이지 `/page/push` 먼저 바뀜, 화면 기본 이름·보내기 예는 코드 수정 대기 → `CURRENT.md`). `NEXUS_`로 시작해도 서버가 넣는 이름이 아니라 프리셋에 쓸 수 있음(NX)

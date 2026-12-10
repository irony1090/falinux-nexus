# REF — 웹 푸시 알림 (2026-12-09~, 조율 중)

> → 이력 `history/web-push.md` · → `CURRENT.md` · 앞 단계 = `REF-user-env.md`(환경 변수 프리셋, 송신 키를 여기 넣어 씀) · 조사·N5(구독 주인) = `REF-user-env.md` "웹 푸시 메모"

## 큰 그림 (12-09 사용자 제안)
```mermaid
flowchart TD
  S["보내는 쪽 (shell · AI 훅)"] -->|"POST: 송신 키 + 받는 사람 공개키들 + 내용"| V{"서버 판정"}
  V -->|"송신 키 -> 보내는 사람"| R["공개키 -> 받는 사람"]
  R --> A{"같은 공유 구역 관계 + 받는 사람 수신 설정"}
  A -->|허용| P["받는 사람의 구독 전부 (브라우저마다) -> Web Push(VAPID)"]
  A -->|거절| X["응답에 거절된 공개키 목록"]
```

## 용어
| 이름 | 뜻 |
|---|---|
| 송신 키 | 보내는 사람 본인만 아는 비밀 키. 여러 개 만들고 하나씩 끔. 서버엔 해시만. 환경 변수 프리셋에 넣어 씀 |
| 수신 공개키 | 사람마다 하나인 공개 식별자(DB user id 아님, 무작위). 새어도 서버가 관계를 확인하므로 무해. 암호 공개키 아님(내용 암호화 안 함) |
| 구독 | 기기 하나의 브라우저 프로필 하나(`endpoint` + `p256dh`·`auth`). 사람 1 : 구독 N |
| VAPID | **서버 전체에 키 한 쌍**(기기마다 생기는 것 아님). 서버가 브라우저 푸시 서비스로 보낼 때 서명. 한 번 만들면 안 바꿈 |

## 비용·제한 (12-09 사용자 "무료야?")
- 무료: 브라우저 회사 푸시 서비스(Chrome = FCM · Firefox = Mozilla · Safari = Apple)는 VAPID 표준이라 가입·결제·API 키 없음(Apple 개발자 계정도 불필요). 드는 것 = 우리 서버 나가는 트래픽(작음)
- 제한: 한 건 본문 ≈ 4KB(암호화 전 실제 쓸 수 있는 건 ~3KB) → 긴 내용은 잘라 보내고 전체는 알림 내역(W5)에 · 너무 자주 보내면 푸시 서비스가 늦추거나 버릴 수 있음(수치 공개 안 됨) → 우리 쪽 보내기 횟수 제한 필요

## 사용자 결정
| 번호(이름) | 결정 |
|---|---|
| N5(구독 주인) | 구독을 로그인 세션에 묶음(12-07 밤) → `REF-user-env.md` "웹 푸시 메모" |
| N1(명령 끝 판정) | ① AI 등이 API를 부름(송신 키 방식에서 자연히 정해짐, 12-09) |
| N2(받는 사람 범위) | R3(공유 관계): 송신 키 + 수신 공개키, 서버가 관계 판정(12-09 사용자 제안) |
| W1(허용 판정) | (가) 서버가 관계로 판정(같은 공유 구역의 주인·구성원) **+ 받는 사람의 푸시 수신 설정**도 있어야 함(12-09) |
| W2(대상 단위) | **사람 단위**: 공개키 하나 = 그 사람. 서버가 그 사람의 구독 전부에 보냄(기기를 하나씩 고르지 않음, 12-09 사용자) |
| W3(송신 키 개수) | 여러 개 만들 수 있게(12-09) |
| W4(일부 거절) | 허용된 사람에게만 보내고 거절된 공개키를 응답으로 알림(12-09) |
| P1(수신 설정 범위) | 전체 켜고 끄기 + 구역마다. 보내는 사람마다는 나중(12-09 "추천대로") |
| P2(손님 포함) | 손님 = 받기만(송신 키 화면 없음)(12-09) |
| P3(공개키 얻는 곳) | 구역 구성원 목록에서 복사 + 송신 키로 "보낼 수 있는 사람·공개키 목록" API 둘 다(12-09) |
| N4(눌렀을 때) | 보낼 때 링크를 같이 받음, 없으면 앱 첫 화면(12-09) |
| W5(알림 내역 저장) | 받은 알림 목록(**사람마다**, 본인 것만 보임, 읽음 표시) · **7일 보관 뒤 서버에서 실제 삭제**(12-09 사용자 "엄청나게 많아질 테니"). 거절된 대상은 기록 안 함. 테이블 = **(가) 받는 사람마다 1행(내용 복사)로 정함**(12-09) — 삭제·읽음이 사람마다 독립, 고아 본문 정리 없음. 버린 안 (나) 본문 1행 + 받는 사람 행(조인·고아 정리가 붙고 이 규모에서 이득 없음) |

## 코드 조사 (12-09, 계획 전)
| 기능 | 지금 코드 | 웹 푸시에서 쓰는 방식 |
|---|---|---|
| 로그인 세션 | `user_sessions`(id = 쿠키 nonce, PK) · 지우는 길 = 로그아웃·다른 기기 끊기·만료 정리·손님 정리(`loginSessions.go`·`user.go`·`invite.go`) | 구독 행 `session_id REFERENCES user_sessions ON DELETE CASCADE` -> 어느 길로 세션이 지워져도 구독이 같이 지워짐(N5, 코드로 따로 안 지움) |
| 공유 관계 | `zone_members`(zone·user·level, 손님 = `invite_id`) · 주인 = `boards.owner_user_id` · 보이는 범위 약속 = 주인은 전부, 방문자는 주인 + 같은 구역(`boardPresence`, 구역-8) | 허용 판정 = DB 함수 한 곳(`node_permission`과 같은 약속): 같은 구역에 둘 다 닿음(주인 포함). 방문자끼리 다른 구역이면 거절 |
| 사람 식별 | 지금 API가 `userId`(PK)를 그대로 내보냄(`zoneMemberResponse`·`presenceUser`) | `users.push_key`(무작위, 유일)를 새로 둠. 구역 사람 목록·누가 와 있나 응답에 같이 실음 |
| 키 보관 | 장비·updater 키 = 해시 + 암호화본(`apiKeyHash`·`sealAPIKey`, 다시 보기용) · 초대 링크 = `tokenHash` | 송신 키 = 해시만(만들 때 한 번 보임), 접두어 `nxs_` |
| 인증 없는 API | 전부 세션 쿠키(`requireSession`) | 보내기·대상 목록만 `Authorization: Bearer <송신 키>`(세션 없음). CORS `Authorization` 이미 허용 |
| 실시간 | `publishUser(userID, kind, payload)`(`USER:<id>` 토픽) · 예 `SETTINGS:UPDATE` | 새 메시지 `PUSH:NEW`(받은 알림 목록 갱신) |
| 주기 정리 | `runLoginSweep`(5분)·`runInviteSweep` 등 고루틴 | 7일 지난 알림 삭제를 `runLoginSweep` 옆에 |
| 횟수 제한 | `mailLimiter`(메모리, 키마다 간격·시간당 수) | 같은 모양으로 송신 키마다 |
| 서버 env | `constants.EnvVars`(`PUBLIC_URL` 있음) | `VAPID_PUBLIC`·`VAPID_PRIVATE`·`VAPID_SUBJECT` 추가(빈 값 = 푸시 끔, 내역만) |
| 웹 서빙 | `main.go` 정적 서빙(`WEB_DIR`, 없는 경로 = index.html) · 개발 = vite(test1) | `public/sw.js`·`manifest.webmanifest`를 루트 경로로(서비스 워커 범위 = `/`). vite `public/`은 개발·빌드 둘 다 그대로 나감 |
| 프론트 자리 | 설정 패널(`SettingsPanel`, 2줄뿐) · 계정 창(`AccountDialog`, 기기 목록) · 모아 보기 카드 탭(`RootCardBody` cards·root·devices·env) · 구역 설정(`ZoneSettingsPeople`, 주인만) | 화면 자리는 시안으로 정함(P-UI) |
| Go 의존 | 웹 푸시 라이브러리 없음. `golang.org/x/crypto` 있음 | 암호화(RFC 8291)·VAPID 서명 = `webpush-go` 추천(직접 구현은 암호 코드 유지 부담) |

## 데이터 모양 초안 (마이그레이션 00009, 착수 때 번호 다시 확인)
| 테이블·열 | 요점 |
|---|---|
| `users.push_key` | 수신 공개키. 유일, 기존 행은 마이그레이션에서 채움. 손님도 가짐 |
| `users.push_on` | 전체 수신(기본 켬) |
| `push_zone_mutes(user_id, zone_id)` | 구역마다 끔(행이 있으면 끔, 구역 삭제 때 CASCADE) |
| `push_send_keys(id, user_id, name, key_hash 유일, created_at, last_used_at)` | 송신 키 여러 개(W3) |
| `push_subscriptions(id, user_id, session_id, endpoint 유일, p256dh, auth, user_agent, created_at)` | 구독. 같은 endpoint 다시 등록 = 주인·세션 바꿈(N5) |
| `push_inbox(id, user_id, sender_id, sender_name, title, body, link, read_at, created_at)` | 받은 알림 (가). 7일 뒤 삭제 |
| 함수 `push_allowed(sender, target)` | 본인 = 늘 참 / 같은 구역 관계 + 받는 사람이 그 구역을 안 껐음 + `push_on` |

## 화면 시안 (WP1, 12-09)
- 시안: https://claude.ai/artifact/4JkRs62SR6aCDE23f7X9SQ (Design 캔버스 ①~⑥ + 조작 흐름·규칙 메모) — 사용자 확인 대기
| 자리 | 시안 |
|---|---|
| 아래 줄 오른쪽 알약 | 계정 알약 안 왼쪽에 알림 칸(종 + 안 읽은 수), 칸 사이 1px |
| 알림 패널 | 그 칸에서 열림(PC = 오른쪽 아래 400px 팝업, 폰 = 아래에서 올라오는 폭 꽉 시트). 탭 = 받은 알림 · 설정 · 보내기(회원만) |
| 받은 알림 | 행 = 왼쪽 벽 시각 라벨 + 제목·본문(2줄) + "보낸 사람 · 구역" + 오른쪽 벽 지우기. 머리 줄 오른쪽 벽 `모두 읽음`·`비우기`, 맨 아래 7일 안내 + `더 보기` |
| 설정 | 이 브라우저(상태별 ⑥: 받기·받는 중·설치 필요·차단됨·쓸 수 없음) · 모든 알림 받기 · 구역마다 스위치 · 내 수신 공개키 복사 |
| 보내기 | 송신 키 목록(⋮ 이름 변경·지우기) · `+ 송신 키` → 키 한 번만 보임 상자(복사·환경 변수에 넣기…·닫기) · 보낼 수 있는 사람(키 복사) · curl 예 + Claude Stop 훅 예 |
| 환경 변수에 넣기 창 | 이름 `PUSH_KEY` + 프리셋 고르기(새 프리셋 만들기 포함) |
- 시안에 필요해 서버에 더한 것: config `zones`(구역 이름·탁자·주인·사람 수·끔 여부, 12-09)

## 다음
조율 끝(12-09). 계획 표를 사용자에게 보임(12-09 밤) → 승인 대기. 계획 본문 = `CURRENT.md`

## VAPID 키 (WP8, 12-10 0시 — 값은 여기 적지 않음)
| 번호(이름) | 정한 것 |
|---|---|
| K1(키 몇 쌍) | **test3·집 서버 = 같은 키 한 쌍**(사용자), 개발(test1·8022) = 따로 |
| K2(연락처) | `VAPID_SUBJECT` = 사이트 주소: test3 `https://test3.falinux.com` · 집 서버 `https://nexus.irony1090.app` · 개발 `https://test1.falinux.com` |
| K3(넣는 방법) | 집 서버 = 묶음 `261209-push`의 `vapidenv` 단계 → `REF-home-deploy-updater.md` |

| 곳 | 파일 |
|---|---|
| 원본(운영 키, 백업) | `~/.config/nexus/vapid-prod.env`(git 밖, 600, 키 2줄) — `build/261209-push/supervisor -vapid`로 만듦 |
| 개발 키 | `~/.config/nexus/vapid-dev.env`(`export` 줄, 8022를 띄울 때 source) |
| test3 | `build/supervisor.env` 끝 3줄(백업 `build/supervisor.env.bak-261210`, 12-10 이름 바꿈) — 12-10 `261209-push` 교체로 켜짐 |
| 집 서버 | 배포 뒤 `C:\Nexus\supervisor.env`(단계가 넣음) |
- **키는 바꾸지 않는다**: 바꾸면 그 서버의 모든 구독이 죽어 받는 사람 전부가 다시 [받기]를 눌러야 함. 원본 파일을 잃으면 서버 env에서 되살림. 이 PC 디스크가 죽으면 원본도 없어지므로 **사용자가 따로 한 부 보관**(권함, 12-10 알림)
- 키가 든 파일(남에게 넘기지 말 것): 위 표 전부 + `build/home-update/261209-push/nexus-steps/vapid.env`

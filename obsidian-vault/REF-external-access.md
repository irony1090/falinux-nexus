# REF — 외부 접속(모바일 확인) · HTTPS 프록시 (2026-10-13~)

> 이력 → `history/external-access.md` / 테스트 환경 일반 → `REF-test-env.md` / 현재 진행 → `CURRENT.md`

## 경로 (2026-10-13 실측)
| 도메인 | 이 장비 포트 | 쓰는 곳 |
|---|---|---|
| https://test1.falinux.com | 8011 | 프론트(vite 개발 서버) — 2026-10-22부터 시험 배포 `build/keep`(supervisor가 웹 직접 서빙, nginx 웹소켓 통과 확인) |
| https://test2.falinux.com | 8012 | supervisor(REST + 소켓 `/subscribe`) |
| https://test3.falinux.com | 8013 | **빌드본**(supervisor가 화면 + API, 2026-10-22~ → `REF-build.md`) |

- 앞단 = 다른 장비의 nginx가 TLS를 끝내고 이 장비 LAN IP(192.168.40.132 등)의 포트로 **평문 HTTP** 전달 → 이 장비 서버는 https 처리 불필요, 대신 **0.0.0.0 바인드 필수**(localhost만 열면 502)
- WebSocket 업그레이드 통과 확인(wss 에코). **nginx 유휴 끊김 = 30초**(실측) — 앱 소켓은 ping 10초(`transport.KeepAlive`)로 안 걸림
- worker는 외부를 거치지 않고 같은 장비 supervisor에 직접(`ws://localhost:8012`)

## 설정 (2026-10-13)
| 파일 | 값 | 비고 |
|---|---|---|
| `apps/core/cmd/supervisor/env` | `PORT=8012`, `IP=0.0.0.0` | `main.go`가 `IP`를 바인드 주소로(없으면 localhost). **env는 `go:embed`라 재빌드·재실행해야 반영** |
| `apps/core/cmd/worker/env` | `WS_HOST="localhost:8012"` | supervisor PORT와 맞춤 |
| `apps/frontend/.env`(git 제외) | `VITE_API_URL="https://test2.falinux.com"`, `DEV_PORT=8011`, `DEV_HOST=0.0.0.0`, `HMR_CLIENT_PORT=443` | `DEV_*`·`HMR_*`는 `vite.config.mts`가 `loadEnv`로 읽음(접두사 없음 = 클라이언트로 안 나감) |

- 되돌리기(로컬 전용) = 세 파일의 주석 처리된 옛 값(5050·localhost)으로. vite 세 줄을 지우면 3000·localhost
- 이 설정이면 **PC도 test1로 접속**: localhost:8011 화면 -> test2 API는 다른 사이트라 Lax 쿠키가 안 붙어 로그인 안 됨

## HTTPS 때문에 바꾼 코드 (2026-10-13)
- 소켓 주소: `websocket.hook.ts`에 `ws://localhost:5050` 고정이던 것을 `getBaseURL()`(= `VITE_API_URL`)에서 만듦(https -> wss). https 화면에서 `ws://`는 혼합 콘텐츠로 막히고, 폰에서 localhost는 폰 자신
- vite HMR: TLS 프록시 뒤에선 브라우저가 붙을 포트가 443 → `hmr.clientPort`. 안 하면 `wss://test1...:8011`로 붙으려다 실패
- 쿠키: test1 화면 -> test2 API는 같은 사이트(falinux.com)라 기존 `SameSite=Lax`·`Secure=false` 그대로 동작(https에서도 Secure 없는 쿠키는 저장됨). CORS는 기존 `http*://*` 패턴이 origin을 되돌려 줌
- **30초마다 새로고침(2026-10-13 발견·수정)**: vite HMR 소켓은 무통신이라 nginx가 30초에 끊고, vite 클라이언트는 끊기면 "서버 재시작"으로 보고 다시 붙자마자 `location.reload()`. → `vite.config.mts` `hmrKeepAlive` 플러그인이 프록시 뒤(`HMR_CLIENT_PORT` 있음)에서만 20초마다 빈 사용자 이벤트 `nexus:keepalive`를 보냄. 확인 = 수정 전 30·60·90초 새로고침 / 수정 뒤 100초 무변화
- 주의: `.env`·`vite.config.mts`를 바꾸면 돌고 있는 vite가 **스스로 재시작**해 새 포트로 옮겨 감(2026-10-13 3000 -> 8011)

## 확인 결과 → `history/external-access.md` 2026-10-13

## 검색 엔진 색인 금지 (2026-10-30)
- 공개 도메인(test*.falinux.com·집 서버 직통)으로 열려 있어 **검색에 잡히면 안 된다**. 두 겹으로 막는다(robots.txt만으로는 이미 알려진 URL 색인을 못 막음)
| 곳 | 방법 |
|---|---|
| `apps/frontend-react/index.html`(12-04 전 `apps/frontend`) | `<meta name="robots" content="noindex, nofollow">` — vite 개발·모든 빌드본 화면 |
| `apps/core/cmd/supervisor/main.go` | **`e.Pre`**로 모든 응답에 `X-Robots-Tag: noindex, nofollow` — 화면(정적)·API·SPA 경로 전부. `Use`가 아니라 `Pre`인 이유 = 정적 서빙(`middleware.StaticWithConfig`)도 Pre라서, Pre가 직접 내보내는 파일에는 Use 헤더가 안 붙는다 |
| `apps/frontend-react/public/robots.txt` | `User-agent: * / Allow: /`(2026-11-02 고침) — `Disallow`면 크롤러가 noindex를 못 읽어 알려진 URL이 주소만 색인될 수 있다. 빌드본에 자동 포함. **M-5(옛 것 지우기, 12-04)에서 옛 파일과 같이 빠졌다가 12-16 되살림**(빠진 동안 `/robots.txt` = SPA HTML -> 크롤러는 전부 허용으로 처리, 색인은 ① 헤더가 막음) |
- 12-16 확인: test3·집 서버 `/`·`/page/push`·`/api/me`·`/robots.txt` 모두 `X-Robots-Tag` 있음. 공개 안내 `/page/*`도 noindex(검색에 내지 않음 = 지금 의도)
- 확인 = `go run ./cmd/supervisor -env dev.env` 뒤 `curl -sI localhost:8012/`·`/api/me` 둘 다 `X-Robots-Tag: noindex, nofollow` (2026-10-30)

## test2에 확인용 화면 (2026-12-24, 8011을 다른 프로젝트가 쓰는 동안)
- `apps/frontend-react`에서(`CLAUDE*`·`HERDR_*`·`NEXUS_*` 변수 빼고): `PORT=8012 HMR_CLIENT_PORT=443 __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=test2.falinux.com SUPERVISOR_URL=http://127.0.0.1:8013 setsid nohup node_modules/.bin/vite --host 0.0.0.0 --port 8012 --bypass-lock`
- 백엔드 = test3와 같은 8013 = **실제 계정·데이터**. 확인 = https://test2.falinux.com 화면 200 · `/api/settings` 401 · vite 소켓 101
- 바깥에 열린 개발 서버라 주소를 알면 로그인 없이 프론트 소스가 보임(`.env*`는 403 확인) -> 사용자가 다 보면 그 PID만 끔(`ss -ltnp | grep 8012`)

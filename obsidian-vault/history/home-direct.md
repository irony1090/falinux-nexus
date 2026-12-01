# history — 집 서버 직통 접속 (iptime + Caddy)

> → `REF-home-direct.md` / 그 전 경위(터널 속도·대안 비교·회사 준비) `history/home-server.md` 10-28 절 / `CURRENT.md`

## 2026-10-28 밤 — 직통 전환 (집, 사용자)
- iptime: 포트포워딩 `80`·`https` -> `192.168.0.2`(서버 PC 확인), 기존 `front` 5173~5174 비활성화(인터넷 노출 지적)
- 6(시험 실행): 처음 `sc query caddy`가 아무 출력 없음 = PowerShell `sc` 별칭(Set-Content) -> `sc.exe start caddy` -> `direct` 인증서 tls-alpn-01로 발급. 접속 OK·trace 안 열림·`start= auto`. 타자 반응 = 터널보다 훨씬 좋음(사용자)
- 체크리스트의 "80 막히면 DNS-01" 줄을 고침(443 방식도 있으므로 80만 막혀도 발급)
- 8(주소 전환): 사용자 질문 "direct 남은 걸 수정해도 되나" -> `direct`는 되돌아갈 길로 남기고 `nexus` 레코드 편집 권장. public hostname 삭제 -> DNS `nexus` CNAME 회색 -> Caddyfile에 `nexus` 추가(http-01 발급) -> 접속 OK(쓰던 브라우저만 trace 열림 = 옛 연결) -> cloudflared Stopped·Disabled
- 사용자 요청: 8 명령을 user vault 별도 파일로 -> `user/home-server/주소-전환-명령.md`
- REF-home-server가 10k자에 닿아 직통 부분을 `REF-home-direct.md`로 분할
- 남은 것: 보드 `imx8mp-f24` online 확인 · 며칠 뒤 `cloudflared service uninstall` + Zero Trust 터널 삭제
- 같은 밤: 1(내부 IP 고정) `192.168.0.2` 등록(사용자) · 재부팅 영향 질문 -> 자동 시작 전부 되어 있음, 열린 터미널만 사라짐

## 2026-11-27 — 도메인 `atcha` 추가 (사용자 실행, Claude 밖에서 확인)
- 사용자: Cloudflare에 `atcha` CNAME `irony1090.iptime.org`(DNS 전용·TTL 자동) 추가 -> Caddy에 넣어 달라는 요청. 뒤 서버 포트는 미정("8012로 할 것 같다"), 아직 안 뜸
- Caddyfile에 `atcha.irony1090.app { reverse_proxy localhost:8012 }` 블록 덧붙임(백업 `Caddyfile.bak-261127`) -> `validate` Valid -> 반영
- 확인(밖): 인증서 `CN = atcha.irony1090.app`, Let's Encrypt, 11-27 ~ 2027-02-25 · 응답 502(`dial tcp [::1]:8012 ... refused`, 예상대로) · `nexus` 200
- `caddy.log`에 발급 직후 봇 요청(`AntiCloneBot` `/robots.txt` 등)이 찍힘 = 인증서 공개 기록을 보고 옴
- 절차는 `REF-home-direct.md` "도메인 추가 절차"


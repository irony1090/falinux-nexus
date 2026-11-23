# REF: 이메일 발송 — 인증·비밀번호 찾기 메일

> 이력 → `history/email.md` / 계정 구조 → `REF-account.md` / DNS·집 서버 주소 → `REF-home-direct.md` / 현재 진행 → `CURRENT.md`

## 확정 (2026-11-23, 사용자)
| 항목 | 결정 | 이유 |
|---|---|---|
| 발송 경로 | 발송 서비스 API (집 서버에서 직접 SMTP 안 함) | 가정용 IP = 25번 포트 막힘·차단 목록(PBL)·PTR 설정 불가 -> 스팸함 |
| 서비스 | **Brevo** 무료(하루 300통) | 무료 한도 가장 큼. 후보 비교 = 아래 표 |
| 보내는 도메인 | **루트 `irony1090.app`** (예: `Nexus <no-reply@irony1090.app>`), 메일 안 링크 = `https://nexus.irony1090.app/...` | `nexus`는 CNAME(`irony1090.iptime.org`)이라 같은 이름에 Brevo 코드 TXT를 둘 수 없음. 보내는 도메인과 링크 도메인이 달라도 문제 없음 |

## 무료 발송 서비스 비교 (2026-11-23 조사, 숫자는 출처마다 다름 — 가격 페이지 재확인)
| 서비스 | 무료 한도 | 비고 |
|---|---|---|
| Brevo | 하루 300통 | 계정 검토 후 활성화, 마케팅 권유 UI |
| Resend | 월 3,000 / 하루 100 | 개발자용, 설정 간단 |
| SMTP2GO | 월 1,000 | |
| MailerSend | 월 500 | |
| Mailgun | 하루 100 | 30일 한정이라는 글도 있음 |
| Postmark | 월 100 | 시험용 수준 |
| Amazon SES | 상시 무료 없음, 1,000통 약 $0.10 | 양 늘면 가장 쌈, 샌드박스 해제 필요 |
| Cloudflare Email Sending | 무료 = 인증한 주소로만 | 2026-04 공개 베타, 임의 수신자 = Workers 유료. Email Routing은 수신 전용 |

## Brevo 설정 절차
1. 가입(광고 수신 거절 체크) -> 2. 발신자 등록 -> 3. 도메인 인증(Brevo 코드 TXT `@`·DKIM CNAME `brevoN._domainkey`·DMARC TXT `_dmarc`, Cloudflare에서 **DNS only**, Name은 앞부분만, `_dmarc` 중복 금지) -> 4. 트랜잭션 발송 활성화(처음이면 지원 티켓, 영업일 1~2일이라는 후기) -> 5. API 키(env에, git 제외) -> 6. Gmail "원본 보기"로 SPF·DKIM·DMARC PASS 확인
- 확인할 것: Brevo API 키 **허용 IP 제한** 설정(집 서버 유동 IP면 발송 실패 가능, 미확인)

- 브랜드 서브도메인(추적 링크를 내 도메인으로) = **건너뜀**(11-23). 재설정 링크는 클릭 추적을 거치면 토큰 든 원래 주소가 Brevo에 남음 -> **트랜잭션 메일 클릭 추적 끄기**(설정 화면/API 옵션 중 어디서 끌지 구현 때 확인)

## API 키 (2026-11-23)
- 종류: REST API 키 = `xkeysib-`(SMTP 키 `xsmtpsib-`는 SMTP 로그인용, API에 쓰면 "Key not found")
- 권한: Restricted, **Transactional email = All**, 나머지 None
- **만료: 1년 + 90일 미사용이면 자동 만료** -> 가입·찾기 없는 기간이 길면 조용히 발송 실패. 구현 때 발송 실패를 로그·관리자 화면에서 알아차리는 장치 필요
- 개발 PC 시험용 보관 = `~/.brevo-header`(`api-key: ...` 한 줄, 600). 저장은 **별도 터미널**에서 `read -rsp`(Claude `!` 프롬프트는 입력을 못 받음). curl은 `-H @~/.brevo-header`로 명령줄에 키 안 남김
- 교체 절차: Brevo API Keys에서 새 키 -> 서버 env 교체 -> 재시작 -> 옛 키 삭제

## 기능 방향 확정 (2026-11-23, 사용자)
| 번호(이름) | 결정 |
|---|---|
| 메일-Q1(인증 전 로그인) | **인증 전엔 로그인 막음** |
| 메일-Q2(기존 회원) | 계정 탭에서 **선택적 등록**(강제 없음, 안 하면 찾기만 못 씀) |
| 메일-Q3(이메일 쓰임) | **1이메일 = 1계정**, 로그인은 지금처럼 아이디 |
| 메일-Q4(찾기 범위) | **비밀번호 재설정 + 아이디 찾기**(아이디는 메일로만 보냄) |
| 메일-Q5(키 없을 때) | 메일 안 보내고 **링크를 서버 로그에 출력**, 인증 규칙은 운영과 같음 |
| 메일-Q6(미인증 계정) | **24시간 뒤 자동 삭제**(인증 링크 만료와 같이) |
| 메일-Q7(첫 관리자) | **인증 면제**(첫 가입자는 바로 로그인) |

### 계획 초안 (2026-11-23, 진행 신호 전)
- 상태 칸 하나로 메일-Q1·Q2·Q6을 같이 푼다(안): `users.signup_expires_at` — 값 있음 = 새 가입 미인증(로그인 거절·만료되면 삭제), 인증하면 NULL. 기존 회원·첫 관리자 = NULL. 이메일 인증 여부는 따로 `email_verified_at`
- 작업 = 메일-1(DB) · 메일-2(발송 모듈) · 메일-3(가입·인증) · 메일-4(찾기) · 메일-5(계정 탭) · 메일-6(화면) · 메일-7(시험) · 메일-8(배포). 난이도·모델·직접/에이전트 표 = 대화 2026-11-23

## 구현 (2026-11-23)
| 작업 | 위치 | 요점 |
|---|---|---|
| 메일-1(DB) | `migrations/00022_email.sql` · `query/emails.sql` | `users.email`(lower 유니크, '' 제외) · `email_verified_at` · `signup_expires_at`(값 있음 = 새 가입 미인증) · `email_tokens`(sha256만, 1회용 `DELETE ... RETURNING`) |
| 메일-2(발송 모듈) | `internal/supervisor/mail` | `Sender{Send,Enabled}`, 키 없으면 로그 sender(메일-Q5), Brevo `POST /v3/smtp/email` |
| 메일-3(가입·인증) | `router/email.go` · `user.go` | 가입에 이메일 필수, 첫 회원 면제(메일-Q7), 미인증 로그인 = **HTTP 428**, 24h 지나면 5분 sweep이 삭제(메일-Q6) |
| 메일-4(찾기) | `router/email.go` | 재설정(30분, 모든 세션 로그아웃)·아이디 찾기 — 계정 유무와 상관없이 같은 응답, 인증된 주소만 대상 |
| 메일-5·6(화면) | `pages/Find·Verify·Reset.vue` · `AccountPanel.vue` · `authGuard.ts` | 링크 = 프론트 페이지(메일 검사기의 GET 선열람이 토큰을 쓰지 않게), `/verify`·`/reset` = `meta.open` |
| 메일-7(시험) | `scripts/check/email-api.py` · `email-ui.mjs` | 기존 스크립트 가입에 이메일 + psql로 인증 처리 |

- env: `BREVO_API_KEY`(비면 로그 모드) · `MAIL_FROM`(키 있으면 필수) · `PUBLIC_URL`(링크 주소, 없으면 Origin -> Host 순)
- 발송 = 트랜잭션 커밋 뒤 비동기(15초 타임아웃, 실패는 로그만). 발송 제한(IP 20/시간, 계정 60초 간격·5/시간)은 **실제 발송이 켜졌을 때만**
- 실제 Gmail 시험 통과(2026-11-23, 사용자 확인): 인증·재설정·아이디 메일 3통 → `history/email.md`

## 열린 질문
- (11-23 마감) 메일-8(배포): 집 서버 배포·이메일 인증 성공(11-23) · test3 교체 남음 → `REF-home-deploy-updater.md` "11-23 이메일 묶음"
- BACKLOG로 옮김(11-23): 로그 평문 비밀값 가리기 · 관리자 화면에 발송 실패·회원 이메일 표시 · 이메일 변경 시 옛 주소에 알림

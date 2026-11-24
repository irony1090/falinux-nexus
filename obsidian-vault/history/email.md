# history: 이메일 발송

> 요약·결정 → `REF-email.md` / 현재 진행 → `CURRENT.md`

## 2026-11-23 조사·서비스 선택
- 질문: 내 도메인으로 스팸함 안 가게 보낼 수 있나 -> 발송 서비스 + SPF·DKIM·DMARC로 가능, 집 서버 직접 SMTP는 불가
- 무료 서비스 비교(웹 검색) -> 사용자 Brevo 선택, 가입 완료(광고 수신 거절 체크)
- 도메인: 루트 `irony1090.app` 추가함. Brevo가 서브도메인 `nexus.irony1090.app` 등록을 제안 -> `nexus`가 CNAME이라 Brevo 코드 TXT 충돌 -> **A안(루트만, 링크는 nexus)** 사용자 확정
- 도메인 인증 방식 = 매뉴얼. Cloudflare에 4줄(TXT `@` brevo-code · CNAME `brevo1/2._domainkey` -> `b1/b2.irony1090-app.dkim.brevo.com` 회색 · TXT `_dmarc` p=none rua Brevo) 추가 -> Brevo "authenticated", `dig @1.1.1.1` 4개 모두 확인
- 발신자 `Nexus <no-reply@irony1090.app>` 추가 · 브랜드 서브도메인 건너뜀(클릭 추적 끄기 방침, REF)
- API 키: 처음 SMTP 키(`xsmtpsib-`) 저장 -> "Key not found" -> API 키 새로 만듦. 사용자가 그 키를 대화에 붙임 -> 삭제·재발급 권함 -> 새 키 `~/.brevo-header` 저장
- 시험 발송 `POST /v3/smtp/email` -> **HTTP 201** (트랜잭션 발송 별도 활성화 불필요했음), 가입 Gmail로. 받은편지함·SPF/DKIM/DMARC 확인은 사용자
- 수신 확인: Gmail 받은편지함 OK
- 계획 확정(메일-Q5 키 없으면 로그 출력 · Q6 미인증 24시간 삭제 · Q7 첫 관리자 면제) -> 사용자 "진행", 브랜치 `feat/email`
- 메일-1(DB `00022`·`emails.sql`) 직접 · 메일-2(`internal/supervisor/mail`) 에이전트 · 메일-3·4(`router/email.go`, user.go 가입·로그인 428) 직접 · 메일-5·6(화면 Find/Verify/Reset·AccountPanel·가드 `meta.open`) 에이전트 · 발송 제한은 실제 발송 때만(로그 모드 = 시험 계정 많음)
- 메일-7(시험, 에이전트): `scripts/check/email-api.py`(104)·`email-ui.mjs`(60) 신규 + 기존 스크립트 가입에 이메일·인증 처리 + `updater-deploy.py` 옛 기대값 2개(되돌리기 409, 11-04 규칙) 갱신. run.sh 전체 = 1 FAIL(폰 390 긴 이메일 안내가 타일 밖으로 잘림, `.mb-msg` overflow-wrap 없음) — 고치기 전 사용자 보고
- 사용자 "직접 고쳐줘" -> `.mb-msg`에 `overflow-wrap: anywhere` -> run.sh 재실행 실패 0(`email-ui.mjs` 폰 390 스크린샷 확인)
- 실제 Gmail 시험(사용자 "해보자"): 격리 supervisor 5051 + 임시 DB `nexus_mail_tmp` + 실제 Brevo 키, 관리자 계정 미리 만들어 둠. 사용자가 Gmail로 가입 -> 인증 -> 로그인 -> 찾기(재설정·아이디) 진행, 서버 로그 `[mail] 보냄` 3통(인증·재설정·아이디), 발송 실패 0 -> 사용자 "전부다 정상 동작해"
- 시험 서버 끔, `nexus_mail_tmp` DROP, scratchpad `gmail/`(키 든 env) 삭제
- 사용자 "마감해도돼" -> `feat/email` 커밋·master `--no-ff` 머지, BACKLOG로 3개(로그 비밀값·메일 관리 보강) -> 메일-8(배포) 착수

## 2026-11-24~ 메일 서식·6자리 인증번호 → `history/email-pin.md`

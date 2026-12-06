# CURRENT 보관 12 (12-04 밤 /vault~)

> → `CURRENT.md` · 앞 보관 = `history/current-archive-11.md`

## 12-04 밤 /vault 내려보냄 — CURRENT 맨 위 세 블록 원문
## 세션 시작 시 먼저 할 것 (12-04 밤 — 파트 사이, 추천 순서 진행 중)
1. 아래 "하던 일"의 ②(새 worker 배포)·③(갈아탄 뒤 손질) 중 끝나지 않은 것을 이어 간다(어디까지 했는지는 "하던 일"에 적음)
2. 대화 모델 = Opus

## 열린 질문 (답을 못 받은 것)
- 없음. (닫힘) M5-Q4(M-5 커밋·머지) = "커밋해줘" -> `ebcd150`, "머지해줘" -> `3e7df26`
- (닫힘) M-Q17(master 머지) = "머지해도돼" -> `--no-ff` 머지 `509891e`
- **답 받은 것(12-04 밤)**: M-Q11(집 서버 지금 적용) = 적용(배포 14 실패 -> 고침 -> **배포 15 성공 21:23**) · M-Q15(문법 오류 고치기) = "바로 고쳐줘" · M-Q16(집 서버 확인) = **"터미널 잘보이고 3개도 살아있어. 파트 마감 커밋해도될것같아"** · 사용자가 이 PC worker를 15:17 test3로, 21:37 다시 집 서버로 옮김 · 집 서버 `C:\Nexus` 정리 목록을 알려 줌(지금 지워도 되는 것 = `261112-account-check.ps1`·`nexus-before-updater.dump`·`supervisor.env.bak-d11`·`test\`(내용 확인 뒤), 나머지 → BACKLOG "갈아탄 뒤 정리")
- 경위(배포 14 실패 원인·고친 것) → `REF-react-rework-m-apply.md`
- 낮의 답(M-Q10·Q-커밋·Q-눈확인·Q-루트카드·M-Q12·M-Q13·M-Q14) → `history/react-rework-m.md`, test3 보관소 표시 파일 주의(**옛 서버로 되돌릴 땐 두 `.nexus-db`를 다시 지우고 켠다**, 사본 `build/marks-bak-261204/`)

## 하던 일 / 다음 한 걸음 (12-04 밤 — React 탁자 프론트 마감 뒤)
- **지금 = 파트 사이**. 사용자(12-04 밤) "갈아탄 뒤 정리는 조금 더 써 보자, 나머지는 추천대로": ① 파트 마감 정리(INDEX 접기 — **끝**, vault 머지 `fcfed38`) -> ② 새 worker(**끝 22:09**: `build/CURR/worker` -> `261204-desk/worker`, `nexus-worker` 재시작, 보관 터미널 4개 다시 붙음·집 서버 등록 확인. 옛 `261124-pin/worker`는 보관 터미널 4개가 아직 씀 -> 지우지 말 것) -> ③ "갈아탄 뒤 손질"(브랜치 `fix/after-cutover`): **코드 고침 끝(Opus 직접 — 몇 줄이라 지시문보다 쌈)** = 찾음-E `updaterRun.go` `dbTail`(글자 경계 자르기 + 잘못된 UTF-8·NUL 거름) + 단위 시험 `dbtail_test.go` 통과 · `constants/env.go` `Loaded` 줄에서 DB_PASS·SESSION_KEY·KEY_SECRET 가림. **시험 끝(herdr `fix-test`, Sonnet xhigh)**: `updater-run.py`에 `long` 단계(한글 6000바이트 + 잘못된 바이트·NUL) 4항목, `api-run.sh`에 `secret-mask` 단계 6항목 더함 -> 230·44·38·49·6 전부 PASS · 옛 자르기로 바꿔 돌리면 3 FAIL(증상 재현) · 비밀값 로그에 없음 · go test 통과. **Q-손질커밋 = "그대로해줘" -> 커밋·master 머지(push는 따로 물음)**. test3·집 서버 반영은 다음 빌드 때. 모델 = Opus(사용자 "모델을 바꿀까?" -> 안 바꿔도 됨)
- 지금 코드 = `apps/core`(`cmd/desk` = supervisor · `cmd/worker` · `cmd/updater` · `cmd/deskmove`) + `apps/frontend-react`. 설계 문서 = `INDEX-react-rework.md` -> `REF-react-rework.md` "문서 지도"
- **지금 떠 있는 것**: test3 8013 = `nexus-desk` 서비스(DB `nexus_build_desk`, 빌드 `build/261204-desk`, 화면 `index-DSkuiTCg.js`) · 옛 `nexus-supervisor` = disabled·꺼짐(DB `nexus_build` 보관) · `nexus-worker`(이 PC, **12-04 22:09부터 새 `261204-desk/worker`**) = 집 서버 `wss://nexus.irony1090.app`에 붙음(21:37) · 집 서버 = desk(배포 15) · 개발 desk 8022 · test1 vite 8011. **8013·systemd 서비스·기존 worker를 끄지 않는다(사용자 요청 때만)**
- **git**: master `3e7df26` = GitHub master·dev와 같음, 태그 `desk-261204`(원격 ssh + `id_irony1090`, 메모리 `git_remote_push`)
- **계속 지킬 것**: test1(8011) 개발 서버는 띄워 둠(`ss -ltnp | grep 8011`, 띄우는 명령 → `history/current-archive-11.md`) · 시험은 전체 한 번 + 실패 묶음만 · 프론트 시험은 5051·5062 · desk API 시험 = `scripts/check/desk/api-run.sh` · `pkill`·`killall` 금지 · `journalctl -u nexus-desk` 출력을 그대로 붙이지 않음(`Loaded` 줄에 DB 비밀번호)
- 옛 "하던 일" 블록·React 파트 진행 블록 원문 → `history/current-archive-11.md`

## 12-06 밤 내려보냄 (작업I 1차 마감 정리 때)
- **12-06 저녁~밤 사용자 요청 4개 — 순서 확정(사용자 "이대로")**: 1 작업F(폰 키보드 다시 뜸) -> 2 작업G(터치로 터미널 안 끌기) -> 3 작업D(새 카드 자리 = 카메라 쪽) -> 4 작업E(선택 모드). 작업마다 브랜치·test1 확인 뒤 커밋·`--no-ff` 머지
  - 작업F 마감: 커밋 `bfb3e7b`·머지 `545092f` → `REF-mobile-viewport.md` 9절(키보드 닫힌 채 터치하면 터미널 포커스 blur, `kbFocus.ts`)
  - 작업G 마감: 커밋 `854e031`·머지 `4d7dc42` → `REF-term-touch.md` "작업G"(마우스 모드 앱에서 400ms 길게 누른 뒤 끌기 = 합성 마우스 끌기)
  - 작업D 마감: 커밋 `f63bdda`·머지 `89248db` → `REF-react-rework-s1.md` "자리 계산" 3번(부모 중심 -> 화면 가운데 선 위), 이력 `history/react-rework.md` 맨 끝
  - **작업E 마감 + 작업H(맞춤 여백 줄이기, 12-06 밤 추가 요청) 마감**: 브랜치 `feat/select-mode` 커밋 `8d6481a` -> master `--no-ff` 머지 `09a7b2e`, 푸시 안 함(빌드·배포는 작업I 1차 묶음 `261206-pinch`에 같이). 남긴 것 = `BACKLOG.md` 찾음-E3(끄는 표시 색)·낡은 시험 3건 → `REF-select-mode.md` · `REF-camera-mode.md` "맞춤 여백 줄이기 — 작업H". herdr 칸 w7:p6 = 시험 칸(끝, 쉬는 중)
- **작업C 마감**: 브랜치 `feat/user-env` -> 커밋 `68ca40e` -> master `--no-ff` 머지 `e35d7d8`(사용자 test1 확인 뒤 "커밋 머지 배포까지"). 빌드 `build/261206-userenv`(test3) · `build/261206-userenv-win` · 묶음 `build/home-update/261206-userenv`(169개, 마이그레이션 00008은 desk 시작 때 goose 자동)
- 작업C 시안 = https://claude.ai/artifact/QNziEYSMwwoEp3b2xCApvj (작업E 시안을 만들 때 같은 방식 참고)
- 이전 마감(작업A·B) = `INDEX-desk-1205.md`

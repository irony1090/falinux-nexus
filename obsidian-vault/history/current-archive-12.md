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


## 12-07 내려보냄 (작업I 2차 진행 줄 원문)
## 세션 시작 시 먼저 할 것 (12-07 — 작업I 2차 진행 중)
1. **작업I 2차 마감·배포 준비 끝(12-07)**: 커밋 `79b5de4`·머지 `e3956e5`(로컬, 푸시 안 함) · 확인 시험 `fixtest2` = C1~C5 43/43·시작 몰림 사라짐·한 손가락 놓기 0·배율 바뀐 놓기는 카드 새 배율 다시 그림으로 남음(사용자 폰에선 안 깜빡)·회귀 통과(f6-gesture 224/0·f10 144/0·f5-zones 444/445 알려진 1·f3-layers 터미널 0) · 빌드 `261207-pinchrel`(태그 `DESK-PINCHREL-261207`·`WORKER-PINCHREL-261207`) · test3 교체 끝 · **집 서버 묶음 `build/home-update/261207-pinchrel/` = 사용자 업로드 대기** -> 올렸다고 하면 공개 `index-CgY7anWq.js` curl 확인(`REF-home-deploy-updater.md` 맨 위). 이전 기록: 사용자 "빠른 진행안으로 시작해줘" -> 브랜치 `fix/pinch-release`(커밋 전) `Board.tsx`: world·under·over 늘 `will-change`(V1), 움직이는 중 표시 = world `data-board-moving`, 점 숨김 = opacity + 0.15초 서서히(U9). typecheck·vitest 311. 확인 = herdr w7:p6 `fixtest2`(Sonnet xhigh, 지시문 scratchpad `pinch-release-fix-test.md`) -> 결과 보고 -> 사용자 폰 확인 12-07 "괜찮은 것 같아 이제 화면이 안 깜빡여"· 확대 뒤 "글자 선명해" = 2단계 불필요 -> 흐리면 2단계(배율 바뀐 동작 끝에만 선명하게 다시 그림, Opus) -> 커밋·머지(로컬만)
- 측정 기록: **작업I 2차 — 놓는 순간 측정 끝(12-07 08:54, `out/f3-tags/summary-release.md`, 요지 = `REF-pinch-flicker.md` "2차 측정 결과")**, 시작 순간 측정 진행 중 = herdr w7:p6 `startdiag`(지시문 scratchpad `pinch-start-diag.md`). 앞 줄 기록: herdr 칸 w7:p6 `reldiag`(Sonnet xhigh, 지시문 scratchpad `pinch-release-diag.md` — 지워졌으면 `REF-pinch-flicker.md` "2차 시작점"으로 다시 씀, 변형 이름 U0~U6). 끝났는지 보고 결과(`apps/frontend-react/scripts/check/out/f3-tags/result-release.json`, 보고 = `~/.claude/projects/-home-jh-bae-irony-nexus-apps-frontend-react/` 최신 jsonl)를 사용자에게 보고 -> 고칠 안 정하기
   | 작업 | 난이도 | 추천 모델 | 직접/에이전트 |
   |---|---|---|---|
   | 안3 측정(진행 중) | 중 | Sonnet xhigh (herdr 칸 w7:p6) | 에이전트 |
   | 고침(측정이 가리키는 것) | 중 | Opus (직접) | 직접 |
   | 확인: `f3-tagfix.mjs` + 놓는 순간 항목 + 회귀 `f3-layers SETTLE=1`·`f6-gesture`·`f10-selmode`·`f5-zones` | 중 | Sonnet high (herdr 칸) | 에이전트 |
   | 사용자 test1 폰 확인 -> 커밋·머지(`fix/pinch-release`) -> 배포는 사용자가 말할 때 | | | |
- **12-07 새 증상(사용자 "지금은 카메라 이동을 시작할 때 깜빡임이 있네")**: 시작 순간 깜빡. 추정 = 시작 때 세 층 will-change로 새 레이어가 생기며 통째 래스터 / 핀치면 점이 갑자기 숨음. 사용자 답: 깜빡이는 것 = **터미널 카드** · 한 손가락·핀치 **둘 다** · 1차 전에도 있었는지 모름 · 지금은 폰만 확인 가능. 추가 지시문 scratchpad `pinch-start-diag.md`(변형 V0~V4) = reldiag 끝난 뒤 같은 칸에 이어서(격리 환경 포트가 같아 동시 실행 불가)
- **다음 작업(12-07 사용자, 작업I 배포 뒤)**: 작업J(키보드 카메라 카드별 기억) = "모바일에서 가상 키보드를 띄운 채 화면 이동/배율 조정해 맞춰 둔 상태를 카드별로 기억해서, 그 카드로 다시 키보드를 띄우면 그 위치로". 지금 동작 = 키보드 열림 시 카드 전체 자동 맞춤(최대 200%), 닫히면 열기 전 카메라로(`REF-react-rework-f6.md` 맞춤 줄·`Board.tsx` `watchKeyboard`·`fitInput`). 조율 답(12-07): JQ1(기억하는 곳) = 이 브라우저만 · JQ2(카드가 움직이면) = 카드 기준 상대 위치로 따라감, 카드 크기가 바뀌면 기억 지우고 자동 맞춤 · JQ3(기억 지우기) = 키보드 열린 채 머리 띠 두 번 누르기(맞춤)가 기억도 지움 · JQ4(대상 카드) = 키보드가 뜨는 모든 카드 입력칸(경로 입력 등)으로 통일. 다음 = 배포 끝난 뒤 계획 표(코드 조사 후) · 두 번째 작업 = 작업K(모드 들어가면 포커스 해제): 사용자 "터미널에 포커스를 둔 채로 카메라 모드에서 ESC로 빠져나올 수가 없어 … 선택/카메라 모드로 바뀌면 포커스를 전부 해제할 수 있을까?" — 원인 = `Table.tsx` Esc가 입력칸·textarea 포커스면 일부러 안 끔(터미널 Esc는 터미널로, `REF-camera-mode.md` 47줄). 조율 답(12-07): KQ1(누르는 동안 모드) = 유지되는 모드(메뉴·단추·길게 누르기)로 바뀔 때만 해제, 잠깐 누르는 건 그대로 · KQ2(나올 때 되돌리기) = 되돌림 좋음 · KQ3(폰 키보드) = 사용자 "애초에 키보드 열린 채 모드를 바꿀 수 있어?" -> 답: 카메라 단추 있는 `data-desk-tools`는 키보드+터미널 포커스 동안 숨김(`Table.tsx:449`), 탁자 길게 누르기 메뉴·두 번 탭 옆 끌기는 막는 코드 없음(폰 미확인). KQ3b(키보드 닫힘) = 그 길로 들어가면 포커스 해제·키보드 닫힘 · KQ2b(폰에서 되돌리기) = 키보드 열린 채 들어갔을 때만 나올 때 되돌림(사용자 "추천대로")
- 사용자(12-07): 작업I 2차 마무리·배포 뒤 **세션 재시작하고 작업J 진행**. 새 세션 첫 응답 = 작업J 코드 조사(`Board.tsx` `watchKeyboard`·`fitInput`·`saved`, `kb.store.ts`, 머리 띠 두 번 누르기 맞춤) -> 이해 되짚기 + 계획 표
2. 대화 모델 = **Opus**
- 12-07 사용자 답: "최적화 작업" = 작업I 2차 · Q9(경계 넘으면 켤지) = 측정 뒤 정함(추천대로) · Q7(dev 머지 뜻) = **로컬 머지만, 푸시 안 함**(추천대로) · Q8(이름표 안 보인 핀치) 답 = "보이는 상태에선 계속 유지됐어, 크기 조절만 안 됐던 거야" = 1차 의도대로(사라진 건 50% 이상에서 시작한 핀치, 보이던 이름표는 묶인 크기로 판과 같이 커졌다 작아짐 -> 놓을 때 제 크기로 = 후보 ③(크기 복귀)). 버그 아님

## 열린 질문 (답을 못 받은 것)
| 번호(이름) | 질문 원문 | 의도 | 선택지 · 추천 | 맥락 |
|---|---|---|---|---|
| Q9(경계 넘으면 켤지) — 12-07 "추천대로" = 측정 뒤 정함 | "50% 경계를 넘으면 핀치 중에도 이름표를 켜기를 원하시나요? 다만 경계에서 켜고 끄는 것도 깜빡임의 한 원인이었습니다" | 켜면 핀치 중 이름표가 보이지만 켜지는 순간 다시 그림이 생김. 안 켜면 놓을 때 한꺼번에 나타남(놓을 때 깜빡의 후보 ②) | 측정(안3) 뒤 정하기 추천 — 경계 영향은 1차 진단에서 작았음(프레임당 0.7 이하) | 같은 곳 |

- **작업I(폰 핀치 중 이름표·디렉토리 카드·공유 구역 깜빡임) 1차 마감·배포 끝**: 진단(`f3-tags.mjs`, 변형 T0~T12) -> 고침(T10 + 배경 점 숨김 T11, `Board.tsx` `markMoving(zoom)`·`CameraTools.tsx`) -> 확인(`f3-tagfix.mjs` C1~C5 34/34, 회귀 통과) -> 사용자 폰 "깜빡임은 없어졌어" -> 커밋 `1a89cdd`·머지 `fa94101` -> 빌드 `261206-pinch` -> test3 교체(23:21) -> 집 서버 배포 끝(공개 `index-rPW9d97r.js` 확인). **남은 문제 = 놓을 때 한 번(화면 전체) 깜빡, 핀치 중 이름표·점 안 보임** → `REF-pinch-flicker.md` "남은 문제"·"2차 시작점". 결과 파일 = `apps/frontend-react/scripts/check/out/f3-tags/`(진단 `result-phone/pc/extra-*.json`·고친 뒤 `result-fix.json`)·`out/f3-tagfix/`(git 제외, 디스크에 남음). 이력 `history/pinch-flicker.md`

# history — 빌드 스크립트 (2026-11-04 신설)

> → `REF-build-scripts.md` · 빌드본 분리 이력 `history/build.md`

## 2026-11-04 — 대상별 빌드 스크립트
- 사용자 요청: supervisor·worker·updater·frontend 각각 빌드할 쉘로 나누고 `build.sh`가 불러오게, 결과는 `build/{폴더명}`에
- 조율 Q1(대상 생략 시)~Q4(updater 출력 모양) → 사용자 "전부 추천대로": 생략 = supervisor·worker·frontend / 대상별 이미 있음 / `--os`·`--arch` 넣음 / updater = `build/<폴더명>/updater/{linux-arm64, windows-amd64}`
- 구현 `scripts/build.sh` + `scripts/build/{common,supervisor,worker,frontend,updater}.sh`, 옛 `scripts/updater/build.sh` 삭제. 시험 중 고침: 같은 태그 검사가 `build/*/updater` 폴더를 grep(`-f`로), 실패 뒤 빈 폴더 남음(`fail_clean`)
- `REF-build.md`가 10.2k라 "빌드 태그" 절과 함께 새 쌍으로 분리
- 첫 실사용(사용자, 집 서버 빌드): 대상 생략 = updater 빠짐을 되물음 -> 대상에 `updater`를 적으면 한 줄로 됨(--os 무시 안내 출력). 같은 태그 경고 위치 = `warn_same_tag`(build/ 아래 실행 파일 안 `# 태그` grep) 설명
- 커밋·master `--no-ff` 머지(11-04, push = 사용자). 같은 커밋에 master에서 넘어온 `.gitignore`(`/build/`)·`apps/core/.gitignore`(updater 실행 흔적)·vault 포함

## 2026-12-07 저녁 작업P(desk -> supervisor 이름 바꾸기)
- 사용자 "test3 쪽 desk 링크로 바뀐 건가? 이제 supervisor로 이름 변경해도 되지 않나" -> SQ1~SQ3 -> 빌드 정리 때 "pin만 남기도록"(옛 supervisor 되돌리기 보존) -> PQ1(test3 운영 이름) 안 A·PQ2(빌드 이름) 바꿈·PQ3(안 바꿀 것) 추천대로, 사용자 "예전 grid 방식으로 되돌릴 수 있다는 거지?" -> 그렇다(test3만, 12-04 뒤 데이터 없음) -> "추천대로 진행"
- `git mv apps/core/cmd/desk apps/core/cmd/supervisor`(무시된 log·update-store·view-cache도 같이 옮겨짐) · import 12 · `scripts/build/supervisor.sh` · 시험 스크립트 경로 · README·.gitignore·화면 API 주석 · 개발 8022를 새 폴더에서 다시 띄움
- 확인: `go build ./...`·`vet`·`test ./...` · `build.sh _rename-check supervisor worker`(태그 `SUPERVISOR-SPOTS-261207`, 지움) · `api-run.sh updates-api` 전부 통과 · 화면 typecheck · 8022/8011 `/api/boards` 401
- vault: 지금 문서의 `cmd/desk` -> `cmd/supervisor`(history·배포 기록의 `DESK-` 태그·`desk.exe`는 그대로), BACKLOG 줄 지움

# REF — React 탁자 프론트: M-4b(집 서버 갈아타기) 적용 기록

> → `REF-react-rework-m-home.md`(집 서버 묶음·리허설) · `REF-react-rework-m.md`(M 단계) · `history/react-rework-m.md` · `CURRENT.md`

## 배포 14 실패와 고침 (12-04 21:11 ~ 21:40, 집 서버 첫 적용 시도)
- **일어난 일**: 사용자가 `nexus.irony1090.app` 업데이트 app에 묶음을 올려 배포 -> `precheck`가 **PowerShell 문법 오류**로 실패(`InvalidVariableReferenceWithDrive`) -> 자동 되돌리기 -> `r0-guard`가 "no backup ... nothing was changed"로 멈춤(설계대로). 서버는 안 바뀜
- **원인**: 큰따옴표 문자열 안의 `$이름:`을 PowerShell이 드라이브 변수(`$env:` 꼴)로 읽음. 같은 꼴 3곳 = `05-precheck.ps1`·`06-move.ps1`의 `"... $NEW_DB: ..."`, `r1-env-back.ps1`의 `"no $EnvBak: ..."`. **뒤 둘은 서버를 끈 뒤·되돌리기 중에 도는 것**이라 `precheck`에 같은 오류가 없었으면 서버가 꺼진 채 남았을 것. Linux 리허설은 sh로 옮긴 것을 돌려서 못 잡음
- **고침(Fable 직접, 사용자 "바로 고쳐줘")**
  | 파일 | 고친 것 |
  |---|---|
  | `05-precheck.ps1` · `06-move.ps1` · `r1-env-back.ps1` | `${NEW_DB}:` · `${EnvBak}:` |
  | `desk-common.ps1` | `Invoke-Tool`(새): `deskmove.exe`를 `$ErrorActionPreference = 'Continue'` + `2>&1 \| ForEach-Object { Write-Host "$_" }`로 돌리고 `$LASTEXITCODE`를 돌려줌. 이유 = updater가 PowerShell의 표준 오류를 붙잡아 돌림(`cmd/updater/exec.go` `cmd.Stdout, cmd.Stderr = w, w`) -> Windows PowerShell 5.1이 `deskmove`의 표준 오류 줄(성공 때도 8줄)을 오류로 만들어 `'Stop'`에서 멈출 수 있음 |
  | `05-precheck.ps1` · `06-move.ps1` | `& $Tool ...` -> `Invoke-Tool @(...)`(둘이 같은 길 -> `precheck`가 서버를 끄기 전에 그 길을 먼저 밟음) |
  | `05-precheck.ps1` | **모든 단계 스크립트 문법 검사**(새): `$PSScriptRoot`의 `*.ps1`을 `[System.Management.Automation.Language.Parser]::ParseFile`로 읽어 오류가 하나라도 있으면 실패 -> 그 장비의 실제 PowerShell이 서버를 끄기 전에 뒤 단계·되돌리기 스크립트 문법까지 거름 |
  | `scripts/check/supervisor/cutover.py` | `PORTED_FROM` 해시 4개(sh 쪽 로직은 그대로) |
- **확인한 것**: grep으로 `$이름:` 꼴 0 · 전부 ASCII·LF · 해시 표 11개 일치 · 앞 묶음과 같은 4개(`00-stop`·`01-dbdump`·`03-start`·`90-prune-old`)는 집 서버에서 이미 돌아 본 것. **못 한 것**: Windows 실행, PowerShell 문법 검사(이 PC에 pwsh 없음, 내려받기는 자동 권한 판정이 막음)
- **교훈**: ps1 문자열에서 변수 바로 뒤에 `:`가 오면 `${이름}:`로 쓴다 · Windows에서 못 돌려 본 묶음은 첫 단계에서 모든 스크립트를 `Parser::ParseFile`로 거른다 · 고치기 전 원본 = scratchpad `m4b/`
- **결과(21:23)**: 고친 묶음으로 배포 15 = 끝까지 성공(문법 검사·`Invoke-Tool` 포함 `precheck` 통과). `prune`의 `worker.exe.old-*` 건너뜀은 정상

# INDEX — 탁자 12-27~30 묶음: 탭 포커스 · 장비 디렉토리 경로 북마크 (마감 12-30)

> 세션 시작 시 읽지 않는다. 이 파트의 REF가 필요할 때 여기서 고른다. → `MEMORY.md` · `HISTORY.md` · `CURRENT.md`

## REF / history
| 묶음 | REF | history | 빌드 |
|---|---|---|---|
| 탭 포커스(12-27): 안 고른 카드 = 끌면 카메라·탭하면 포커스, 잘린 카드 다 보이게 | `REF-tap-focus.md` | `history/tap-focus.md` | `261227-tapfocus` |
| 경로 북마크(12-30): 장비 디렉토리 카드, 계정·장비마다, 이름 자동 + 직접 변경 | `REF-dir-marks.md` | `history/dir-marks.md` | 아직 없음(배포할 때 마이그레이션 00014) |

## 어기면 안 되는 것 (코드를 다시 건드릴 때)
- 탭 포커스: 누름 처리의 순서 의존이 많음 → 고치기 전에 `REF-tap-focus.md` "어기면 안 되는 것"
- 경로 북마크: 추가는 `LockDirMarks` 뒤에 넣고 셈(순서 의존) · 메뉴·이름 창의 사건 멈춤(`still`) · 계정이 바뀌면 `queryClient.clear()` → `REF-dir-marks.md` "지킬 것"

## 옮긴 줄 원문
### HISTORY
- 경로 북마크(12-30~: 장비 디렉토리 카드, 계정·장비마다) → `history/dir-marks.md` ↔ `REF-dir-marks.md`
- 탭 포커스(12-27~: 안 고른 카드 몸통 끌기 = 카메라, 탭 = 뗄 때 포커스 + 잘린 카드 다 보이게, 큰 카드는 빈 곳만 채움, 12-27 배포 끝) → `history/tap-focus.md` ↔ `REF-tap-focus.md`
### MEMORY
- **진행 중 파트**: 경로 북마크(12-30, 장비 디렉토리) → `REF-dir-marks.md` · 탭 포커스(12-27 집 서버 배포, 안 고른 카드 = 끌면 카메라·탭하면 포커스·다 보이게) → `REF-tap-focus.md` · 폰 정지 깜빡임·발열 조사 → `REF-rest-flicker.md` / 마감 파트 = `HISTORY.md` "마감 파트"(REF가 필요하면 INDEX부터)

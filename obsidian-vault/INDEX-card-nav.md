# INDEX — 카드 라벨·포커스 기록 (마감 12-31)

> 세션 시작 시 읽지 않는다. 이 파트의 REF가 필요할 때 여기서 고른다. → `MEMORY.md` · `HISTORY.md` · `CURRENT.md`

## REF / history (빌드 `261231-cardnav`, 태그 `supervisor-261231-cardnav`)
| 묶음 | REF | history |
|---|---|---|
| KL: 화면 밖 부모·자식 라벨 · 포커스 이전/앞으로 · 카드별 카메라 기억 · 카드 맞춤 걸림 · KLF1·KLF2 | `REF-card-nav.md` | `history/card-nav.md` |
| KB1(키 줄 남음)·KB2(전체 화면 키 줄 가림)·KB4(접은 폭 키 줄 틈), 삼성 인터넷 | `REF-react-rework-f6.md` 끝 절 · `REF-mobile-viewport.md` 3절 | `history/card-nav.md` · `history/mobile-viewport.md` |
| TP1(전송 버튼 겹침)·TP2(이동 모드 전송 겹침) | 코드 = `TransferPill.tsx`·`DeskFooter.tsx` `AccountPill`·`Table.tsx` `pill` | `history/card-nav.md` |

- 시험 = `scripts/check/f22-cardnav.mjs` · `f6-keyboard.mjs` `ONLY=samsung` · `f4-cards.mjs` `ONLY=device`
- 시험 보고 원문 = `~/.cache/nexus-claude/kw7-report-1231.md`·`kb3-report-1231.md` · 폰 키보드 측정 페이지 = `~/.cache/nexus-claude/kbprobe/` · 폰 스크린샷 = `user/samsung-keyboard-1231/`

## 어기면 안 되는 것 (코드를 다시 건드릴 때)
- 고른 카드는 `Table.tsx` `focusCard`로만 바꿈(`setSel` 직접 호출 금지), **카메라를 옮기기 전에** 부름
- `go`·`navTo`·`stepDir`의 의존이 바뀌지 않게(키 감시가 다시 등록되면 위치 판보다 뒤로 감)
- 라벨을 카메라 움직임으로 띄우지 않음 · `fitStop`을 안 준 보드(관리 탁자)는 예전과 같게
- 키보드 판정은 `board/core/keyboard.ts` 한 곳. 24 보정은 삼성 + 전체 화면 + 폭 600 이상만. **폴드는 접음·펼침을 둘 다 재고** 보정값을 바꿀 것
- 답 없이 기본값으로 둔 것: 걸림 상한 125% · 새 카드 열기·목록 고르기 = 배율 유지하고 기록만 · 폰 키보드가 열린 동안 라벨 숨김 + 기억 안 함 · End·Home은 고른 카드가 보이면 카메라 그대로 · 전송 칸은 알약 포커스 대상 아님

## 옮긴 줄 원문
### HISTORY
- KL(부모·자식 라벨 · 포커스 기록 · 카드별 카메라, 12-31) → `history/card-nav.md` ↔ `REF-card-nav.md`
### MEMORY
- **진행 중 파트**: KL(부모·자식 라벨 · 포커스 기록 · 카드별 카메라) → `REF-card-nav.md` (조사만: 폰 정지 깜빡임·발열 → `REF-rest-flicker.md`) / 마감 파트 = `HISTORY.md` "마감 파트"(REF가 필요하면 INDEX부터)

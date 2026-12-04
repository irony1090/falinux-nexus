# REF — React 탁자 프론트: 테마(밝게·어둡게, 설정 탭)

> 12-04 `REF-react-rework-m.md`에서 나눔(10k 초과) / → `REF-react-rework-m.md`(M 단계, M-Q2(갈아타기 전에 할 것)) · `history/react-rework-m.md` · `CURRENT.md`

## 갈아타기 전에 넣을 것 (12-04 M-Q2)
- 사용자: "테마 변경 버튼이 있으면 좋겠다. 설정에 넣으면 될듯" -> 다크 테마 + 설정 탭 테마 항목. **테마-Q1(고르는 값) = 시스템 따라감 | 밝게 | 어둡게(기본 시스템) · 테마-Q2(저장 범위) = 두 겹 그대로 · 테마-Q3(터미널 색) = 그대로(어두운 바탕)** (12-04 사용자 "추천대로"), 계획 표 보임·"진행" 대기. 탁자 알림·앱 단축키 끄기 = 갈아탄 뒤(BACKLOG)
- 코드 상태(12-04): 색 = `src/theme/tokens.ts` `COLOR`(밝은 값 한 벌) -> `theme/theme.ts` MUI 테마. 설정 항목 표 = `feature/settings/settings.util.ts` `SPECS`(지금 `tileBarAt` 하나)
- 테마 조사(12-04): 색을 직접 쓰는 곳 = `theme/tokens.ts`·`theme.ts`·`boardLook.ts` + `term.store.ts`·`useUpdLog.ts`(터미널 색) + 그림자 `rgba` 몇 곳. 컴포넌트는 `theme.color`·`palette`로 읽음. 모듈 상수(`COLOR`·`CARD`·`PROCESS`·`KIND_COLOR`·`onA`)를 모드별로 바꿔야 함. `ThemeProvider` = `main.tsx`. desk 서버는 설정 키를 검사하지 않음(프론트만 고침). 옛 Vue 어두운 값 = `apps/frontend/src/plugins/vuetify.ts`(`share` `#4fd1c5` 등)
- **테마 진행(12-04 낮, 사용자 "빠른 진행안으로")**: 테마-1(어두운 색 값) = Fable 직접 -> 출발 값(primary `#6EA8FE` · surface `#20262E` · page `#171B21` · ground `#14181E` · share `#4FD1C5` · video `#BA68C8` · error `#CF6679` 등, 글자·선 바탕 = 흰색) · 약속 = `tokensOf(mode)`·`makeTheme(mode)`·`boardLookOf(mode)`·`TERMINAL` 상수·`src/theme/AppTheme.tsx`·설정 `theme`(`system`|`light`|`dark`). 테마-2·3 = herdr 칸 `theme`(w7:p4, Opus), 지시문 scratchpad `theme-agents/theme.md`. 시험(Sonnet xhigh 칸)은 구현 뒤
- **테마 구현 결과(12-04 낮, 칸 `theme` Opus 9분)**: `tokens.ts`(`Mode`·`tokensOf`·`TERMINAL`·`CARD_HEAD`, 모듈 `COLOR`·`onA` 없앰) · `theme.ts`(`makeTheme`·`themes`, 테마에 `onA`) · `boardLook.ts`(`boardLookOf`·`boardLooks`) · 새 `AppTheme.tsx` · `main.tsx` · `index.html`(color-scheme) · `Table.tsx`·`AdminDesk.tsx`(모드로 look 고름) · `term.store.ts`·`useUpdLog.ts`(`TERMINAL`) · `settings.util.ts`·`settings.store.ts`·`SettingsPanel.tsx`(테마 줄 둘, `Row`의 `setting` prop) · `TermCard.tsx`(주인 자리 표시 배경)·`ZoneLayer.tsx`(구역 배지 글자 = `getContrastText`). `src/board/` 안 고침. tsc 0 · vitest 240
  - **Claude가 스크린샷을 보고 조정**: 떠 있는 창·메뉴가 MUI 밝은 겹 때문에 회색 -> `MuiPaper` `backgroundImage: 'none'` + 새 색 `raised`(밝게 `#FFFFFF` = surface와 같음 / 어둡게 `#2C343F`)를 Menu·Popover·Dialog 바탕으로 · 터미널 카드가 탁자 바탕과 안 가려짐 -> 어둡게 `surface #242B34`·`page #1B2027`·`ground #181D24`(터미널 `#10161E`가 더 어둡게 보임)
  - 그대로 둔 것(칸 보고): 그림자 `rgba` · mask용 검정 · 색 띠 위 흰 글자(`CameraTools` 이름표) · 터미널 바탕 위 버튼. 남은 어색한 곳 = 탁자를 줄였을 때 카드 이름표가 갈색 도는 주황 · 폰 설정 탭 테마 설명이 두 줄
  - 스크린샷 scratchpad `theme-agents/shots/`(dark-·light- 12장씩, 찍는 스크립트 `shots.mjs`·`zoom.mjs`)
  - 시험 = 칸 `theme-test`(w7:p4, Sonnet xhigh, 지시문 `theme-agents/theme-test.md`): `f7-settings.mjs`에 테마 단계 추가 + `ONLY=settings`·`frame,account` — **끝(12-04 낮): 실패 0**
- **시험 결과(12-04 낮, 칸 `theme-test` Sonnet xhigh)**: `f7-settings.mjs`에 테마 단계 7개 + 새 시험 계정 `t`(줄·값 목록·처음 값 / 계정 어둡게 = 바로 적용·서버 저장·다른 기기 push / 어둡게 설정 창 바탕 / 새로고침 뒤 유지 / 브라우저 값 밝게 = 이 브라우저만 / 계정 system = 시스템 밝기 따라감 / 로그아웃 뒤 로그인 화면 = 시스템 밝기). settings 115 통과·건너뜀 2(터미널 색 = 이 묶음에 터미널 카드 없음 · 손님 메뉴 = 원래 건너뜀) · frame 104/104 · account 41/41 · tsc 0 · vitest 240. 어두운 배경 기대값을 틀리게 하면 10항목 실패 = 시험이 잡음. 앱 코드 안 고침
  | 번호(이름) | 내용 | 고칠 곳(칸 제안) |
  |---|---|---|
  | 찾음-테마-1(크기 조절 라벨 글자색) | `src/board/view/Board.tsx:1268` 크기 조절 중 뜨는 라벨이 흰 글자 고정 -> 어둡게에선 `#6EA8FE` 바탕 위 흰 글자(대비 약 2.4:1). 코드로만 봄 | 글자색을 `look`으로 넘김(`board/`가 앱 테마를 직접 읽지 않게) |
  | 찾음-테마-2(새로고침 첫 화면) | 앱이 뜨기 전에는 시스템 밝기만 따름 -> 계정 = 어둡게 + 시스템 = 밝게면 새로고침 때 잠깐 밝은 화면 | 마지막으로 쓴 모드를 이 브라우저에 적어 두고 첫 화면에 씀(Claude 생각) |
  - 둘 다 사용자에게 보고, 고칠지·모델 물음(12-04)
- **고침 + 로고(12-04 낮, 칸 `fix-logo` Sonnet xhigh, 사용자 "로고 고치면서 같이 하면되겠다")**
  - 찾음-테마-1(크기 조절 라벨 글자색) = 고침: `board/view/look.ts` `handle.ink`(기본 `#fff`) -> `Board.tsx` 라벨 · `boardLook.ts` `ink: COLOR.onPrimary`. 끄는 중 스크린샷으로 밝게·어둡게 둘 다 읽힘
  - 찾음-테마-2(새로고침 첫 화면) = **이미 돼 있었음**(앞 칸이 코드만 보고 적은 것): `settings.store.ts`가 계정 값 사본(`nexus.user.settingsAccount`)과 브라우저 값을 적어 두고 뜰 때 바로 읽음, 로그아웃·401 때 `clearUserPrefs()`. 앱 코드 안 고치고 시험 단계 "테마: 새로고침 -> 설정 응답 전에도 어두움"만 더함(사본 읽기를 끄면 실패함을 확인). 남는 것 = JS가 실행되기 전 빈 화면은 시스템 밝기(안 고침)
  - **Nexus 로고**(사용자 "로고가 제대로 안나오는것같아" — 조사: React `public/favicon.svg`가 community 것, 메뉴엔 글자 NEXUS뿐, `mail-logo.png` 없음): 옛 Vue에서 `favicon.svg`·`favicon.ico`·`mail-logo.png`·`src/assets/logo.svg` 복사, `favicon-32.png` 삭제, `index.html` 아이콘 두 줄 · `DeskFooter.tsx` 알약 두 곳의 글자 NEXUS -> 로고 그림 20px(`PillLogo`, 옛 Vue와 같게 **글자 대신** — Claude가 정함) · `AdminDesk.tsx` 페이지 이름 앞 로고. `Login.tsx`·`InviteCard.tsx`의 글자 NEXUS는 그대로
  - 시험: tsc 0 · vitest 240 · frame 104 · settings 118(건너뜀 2) · phone 38. 안 본 것 = 손님 알약 · `f2-desk`·`f5` 묶음. Claude가 알약 스크린샷(밝게·어둡게·관리 탁자) 확인
  - 빌드: `build/261204-desk-b/web`(`index-cI2d1HVk.js`) -> test3 `build/261204-desk/web`에 덮어 넣음(재시작 없이 반영, https://test3.falinux.com 확인: 새 index·`/mail-logo.png` = image/png·`favicon.svg` = Nexus 로고) · 집 서버 묶음 `build/home-update/261204-desk/web`에도 넣음

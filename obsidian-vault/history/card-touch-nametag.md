# history — 이름표 손질: NL3(이름표 오른쪽 위)·TR2(잡은 쪽 고정)·NL4(보이는 부분 오른쪽 위) (12-11, CT 파트)

> → `REF-card-touch-nametag.md` · 파트 `history/card-touch.md` · `CURRENT.md`

## 12-11
- **12-11 10시 TR2 결정·시험 중단·재부팅 준비**: 사용자 "크기 조절은 왼편에 있던 시절 그대로네?" -> 해석 확인(① 고정점) -> "잡은 쪽을 고정으로" -> 시험 칸 `nl3` 중단(사용자 요청, 칸의 `f6-gesture`와 격리 서버 3개를 PID로 끔) -> vault 정리 뒤 재부팅. 칸 중간 결과 = `REF-card-touch.md` NL3 끝 줄
- **12-11 10:1x~11:5x(재부팅 뒤)**: 개발 환경 다시 켬 · TR2 구현(Opus) -> 칸 `tr2` 시험(실패 = T-NL3a 이동·선택 모드 이름표 X 4건, T-TR2a 최소 크기 1건) -> 사용자 "숨기기만 하자" · "최소 크기를 제한, 값은 추천대로" -> 고침 · 사용자 "카메라에 가려진 상태라도 보이는 부분 오른쪽 상단에, 위치·크기 조정도 그대로" = NL4 -> Fable로 전환해 설계·구현, 직접 확인 10/10 -> 같은 칸에 둘째 시험(`nl4-test-instructions.md`)
- **12-11 11:3x~12:15**: NL4 설계(Fable, Q-NL4b·c 승인 "좋아 그대로 진행") -> 구현·직접 확인 10/10 -> 칸 `tr2`에 둘째 시험(`nl4-test-instructions.md`) · 사용자 test1 폰 확인 "동작 맘에든다" · 새 요청 ZM1(최대 배율 125%, "전부 125%" + 한도 한 곳으로) · 완료 알림 = Nexus 웹 푸시(시험 알림 도착 확인, 전역 CLAUDE.md에 규칙 추가됨) · 신고 GT1(손님에게 터미널 내용 안 보임, 집 서버) = 이번 배포에 넣기로 · 12:15 `/vault`(칸은 `f10-selmode` 도는 중)
- **12-11 12:15~12:45**: `/vault`·`/compact` · 칸 `tr2` NL4 시험 끝(전부 통과, 결과 = REF "NL4 시험 결과") -> 웹 푸시 · 다음 = GT1-a(손님 세션 재현) -> ZM1(최대 배율 125%) + GT1-b
- **12-11 12:45~12:55**: GT1-a 재현(손님 `GET /processes/lookup` 403) -> GT1-b(`processApi.go` 두 처리기 `requireVisitor`, `invites.py` 갱신) · ZM1(`deskZoom.ts` `DESK_ZOOM` 0.2~1.25) 구현 -> typecheck·vitest·go test·재현 10/10 -> 8022 다시 켬 -> 새 칸 `zm1`에 `zm1-gt1-test-instructions.md`
- **12-11 12:55~14:15**: 칸 `zm1` ZM1·GT1 시험 끝(이번 변경으로 생긴 실패 없음) -> 웹 푸시 + 질문 Q-ZM1b(위치 영역 크기)·Q-GT1a(손님 X 단추)
- **12-11 14:15~14:25**: 사용자 "추천대로" -> Q-ZM1b 안 A(`spotAreaRect`)·Q-GT1a 숨김 구현(내가 직접) -> typecheck·vitest 518·`ONLY=area,guest f5-zones` 214/214 -> 커밋·배포 물음(Q-DP1)
- **12-11 14:25~14:35**: 사용자 "좋아 진행" -> 커밋 `c15fd52` -> dev 머지 `2734a43` -> 빌드 `261211-nametag`(+win) -> 집 서버 묶음 -> test3 교체 -> master 머지·태그 `supervisor-261211-nametag`·push → `REF-home-deploy-updater-1211.md` "12-11"
- **12-11 14:4x**: 사용자 집 서버 배포 -> 공개 해시 `index-CDj93mQw.js`(nexus·direct) 확인

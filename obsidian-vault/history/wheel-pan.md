# history/wheel-pan — WP(휠 카메라 이동)
> → REF-wheel-pan.md · → CURRENT.md

## 12-18
- 영역 맞춤 가운데 정렬 직후 사용자 제안(이동 모드 휠 = 이동) -> MW1~MW3 질문 -> "기본 상태에서도 휠 = 이동, 고른 카드만 카드 안으로" -> WS1~WS3 추천대로 + 빠른 진행안(메인 = 코드, herdr 칸 Sonnet xhigh = 시험 고치기 동시)
- 구현(Opus 직접): `gesture.ts`·`Board.tsx`·`Table.tsx`·`AdminDesk.tsx`·`CameraTools.tsx`. `tsc -b` 통과, gesture 단위 시험 기존 통과, 가속 계산 확인. 칸에 `wp-src-ready` 신호(15:20)

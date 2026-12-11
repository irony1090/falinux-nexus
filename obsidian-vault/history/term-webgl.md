# history — H2(터미널 WebGL 그리기) (12-11~)

> → `REF-term-webgl.md` · `REF-term-latency.md` · `CURRENT.md`

## 12-11
- 16:5x 사용자 `/model` Fable로 바꿈("모델 바꿨어") = H2 설계 시작
- 17시: 옛 문서(`REF-term-zoom-flicker`·`REF-rest-flicker`·`REF-react-rework-board` R1) + 코드(`term.store.ts` attach·mounts, `TermView`, `scaleMouse`, `xtermIme`) 읽음 → xterm 소스에서 칸 폭 내림 발견(W-F1) → 사본 빌드에 `?dom=1` 스위치를 넣어 같은 상자 칸 수 측정(82 대 87) → 소프트웨어 GL 가려내기 확인(W-F3) → 정할 것 W-D1~W-D7 제안, 사용자 확인 물음
- 17:2x 사용자 "폰쪽도 하면 좋은게 아닌거구나?" → 폰도 효과 기대, 순서 문제라고 답 + W-D1을 "PC 기본 + 폰은 스위치로 시험"으로 바꿈 → 사용자 "그렇게하자. 모델은 그대로 둬?" → 계획 표 제시

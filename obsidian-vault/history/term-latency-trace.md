# history — LT 2차 측정 (12-11 15:3x~)

> → `REF-term-latency-trace.md` · `REF-term-latency.md` · `CURRENT.md`

## 12-11
- 15:3x 사용자가 Chrome 작업 관리자로 Nexus 탭 CPU를 잼(L7) → 탁자 끌기만으로 50~85% → 탁자 이동 코드 읽기 → headless 끌기 측정(L8, prod 빌드 `vite preview`)
- 15:4x 사용자 보충: 바쁠 때 안 움직여도 에코 ~1초, OS 터미널로 herdr를 보면 빠름, 느릴 때 카메라도 느림 → 브라우저 쪽으로 좁힘 · 브라우저 PC = 이 PC 확인 · 기록기(`scratchpad/lt-sample.py`)로 사용자 크롬을 직접 1초마다 잼(L9)
- 15:5x 사용자 제안으로 e2e를 부하로 돌림 → 탭 메인 스레드 포화 확인 → 사용자 성능 기록 1(끌기·휠·타자, L10): 끌기 = 스타일 재계산, headless 감시로 축소 지도 확인
- 16:2x 사용자 "원인을 찾은거야?" → 에코 쪽은 아직이라고 답 → 사용자 요청으로 e2e + vitest 2줄 부하 → 성능 기록 2(안 움직이고 타자·휠, L11) → 원인 확정(xterm DOM 그리기)
- 16:3x 사용자 "실험해봐, e2e 꺼줘" → e2e·vitest 끔 → WebGL 비교 실험(L12): 탭 CPU 약 1/3

# history — 간이 이동 단추(QM)

> 설계·결정 → `REF-quick-move.md` / 현재 진행 → `CURRENT.md`

## 2026-12-09 밤
- 사용자 제안(이동 모드 단추 길게 누르면 간이 이동 모드 + 화살표 단추) → 조율: B안(켜진 채 유지), 자리 = [이동] 단추를 끌어 놓은 곳(사용자 안), D1(16px)·D2(기기마다 기억)·D3(가운데 끌어 옮김)·D4(탭해도 포커스 안 옮김)
- 시안 https://claude.ai/artifact/NC6me9z8U9w22Uf8XDELgk (Main = Play, Steps = 5장면, 원본 scratchpad `qmove/`). 사용자 "안 고쳐도 됨" + D1 고침(0.4초 안 기다리고 바로 끌기)
- QM-A(고른 카드 유지)·QM-B(웹 푸시 `ecff556` 커밋 뒤 새 브랜치) · 빠른 진행안: 메인 = 구현(Opus 직접), herdr 칸 = f14-quick.mjs(Sonnet xhigh)
- 구현 끝(typecheck·vitest 435) → headless 결과 대기

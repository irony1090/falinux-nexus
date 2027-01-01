// DZ(기준 배율 걸림, vault REF-wheel-pan.md)·KL9(카드 맞춤 걸림, REF-card-nav.md): 연속 확대가 걸림 지점을 지나면 멈추고, 같은 쪽으로 터치는 손가락 HOLD_PX, PC는 DZ_LOG 넘게 더 밀면 넘친 만큼 이어감. DZ_REST(터치 HOLD_REST) 쉬면 밀어 둔 양을 잊음
export const DZ_LOG = Math.log(1.2), DZ_REST = 400 // 12-18 "둘다 20%로 하자 걸림양"(01-01부터 PC만)
export const HOLD_REST = 2000 // 터치는 오므릴 때마다 손을 떼므로 길게: 간격이 HOLD_PX보다 좁아도 두 번에 나눠 밀면 풀림(ED-Q1)
export const HOLD_PX = 60 // 터치 확대: 걸린 채 더 밀어야 하는 손가락 거리(화면 px, 두 손가락 간격 변화·두 번 탭 끌기). 01-01 폰으로 맞춤(80 -> 160 -> 120 -> 80 -> 60)
export interface DetentState { acc: number; t: number } // acc = 걸린 채 밀어 둔 양(1 = 풀리는 문턱), t = 마지막 확대 시각

// 배율 s0에서 f만큼 확대할 때 걸림을 넣은 f(1 = 그대로). px = 그 확대를 만든 손가락 거리(없으면 log 배율로 잼). hit = 이번에 새로 멈춘 지점
export function detentStep(d: DetentState, s0: number, f: number, points: readonly number[], now: number, px?: number): { f: number; hit?: number } {
  if (now - d.t > (px === undefined ? DZ_REST : HOLD_REST)) d.acc = 0
  d.t = now
  const on = (s: number, p: number) => Math.abs(Math.log(s / p)) < 1e-6
  const at = points.find((p) => on(s0, p))
  let to = s0 * f
  if (at !== undefined) {
    const part = px === undefined ? Math.log(f) / DZ_LOG : (Math.sign(f - 1) * Math.abs(px)) / HOLD_PX
    d.acc += part
    if (Math.abs(d.acc) <= 1 + 1e-9) return { f: at / s0 } // Z1: 문턱과 딱 같으면 머묾(누적 유지) — 넘친 양 0으로 빠져나가며 누적을 지우면 영영 못 나감
    to = at * Math.exp((Math.log(f) * (Math.abs(d.acc) - 1)) / Math.abs(part)) // 문턱을 넘긴 것은 늘 이번 걸음 = 그 걸음의 넘친 몫만
    if (on(to, at)) return { f: at / s0 } // KE-Q1: 문턱을 소수 오차만큼만 넘음 = 다음 걸음에도 걸린 자리로 보임 -> 누적을 지우면 처음부터 다시 밀어야 함
    d.acc = 0
  }
  // 지나가는 지점 중 가장 가까운 것에 멈춤(넘친 양은 버림, 12-18 "걸리는 느낌이 거의 없어")
  const hit = points.filter((p) => p !== at && Math.log(s0 / p) * Math.log(to / p) <= 0).sort((a, b) => Math.abs(a - s0) - Math.abs(b - s0))[0]
  if (hit === undefined) return { f: to / s0 }
  d.acc = 0
  return { f: hit / s0, hit }
}

// 두 지점이 거의 같으면 맞춤 하나만(KL9)
export const DETENT_NEAR = 0.1
export const detentPoints = (base: number, fit: number | undefined) => (fit === undefined ? [base] : Math.abs(Math.log(fit / base)) < DETENT_NEAR ? [fit] : [base, fit])

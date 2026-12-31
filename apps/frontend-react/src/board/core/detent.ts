// DZ(기준 배율 걸림, vault REF-wheel-pan.md)·KL9(카드 맞춤 걸림, REF-card-nav.md): 연속 확대가 걸림 지점을 지나면 멈추고, 같은 쪽으로 DZ_LOG 넘게 더 밀면 넘친 만큼 이어감. DZ_REST 쉬면 밀어 둔 양을 잊음
export const DZ_LOG = Math.log(1.2), DZ_REST = 400 // 12-18 "둘다 20%로 하자 걸림양"
export interface DetentState { acc: number; t: number } // acc = 걸린 채 밀어 둔 양(log), t = 마지막 확대 시각

// 배율 s0에서 f만큼 확대할 때 걸림을 넣은 f(1 = 그대로). hit = 이번에 새로 멈춘 지점
export function detentStep(d: DetentState, s0: number, f: number, points: readonly number[], now: number): { f: number; hit?: number } {
  if (now - d.t > DZ_REST) d.acc = 0
  d.t = now
  const at = points.find((p) => Math.abs(Math.log(s0 / p)) < 1e-6)
  let to = s0 * f
  if (at !== undefined) {
    d.acc += Math.log(f)
    if (Math.abs(d.acc) <= DZ_LOG + 1e-9) return { f: at / s0 } // Z1: 문턱과 딱 같으면 머묾(누적 유지) — 넘친 양 0으로 빠져나가며 누적을 지우면 영영 못 나감
    to = at * Math.exp(d.acc - Math.sign(d.acc) * DZ_LOG)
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

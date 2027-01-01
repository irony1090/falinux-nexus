import { describe, expect, it } from 'vitest'
import { detentPoints, detentStep, DZ_REST, HOLD_PX, HOLD_REST } from './detent'

const run = (s0: number, fs: number[], points: number[], gap = 16) => {
  const d = { acc: 0, t: 0 }
  let s = s0, t = 1000
  const hits: number[] = []
  for (const f of fs) {
    const r = detentStep(d, s, f, points, (t += gap))
    if (r.hit !== undefined) hits.push(r.hit)
    s *= r.f
  }
  return { s, hits }
}

describe('detentStep', () => {
  it('지점을 안 지나면 그대로', () => expect(run(0.3, [1.1], [0.5]).s).toBeCloseTo(0.33))
  it('지나면 그 지점에 멈추고 넘친 양은 버림', () => expect(run(0.45, [1.5], [0.5])).toEqual({ s: 0.5, hits: [0.5] }))
  it('걸린 채 20%까지는 머물고 넘친 만큼 나감', () => {
    expect(run(0.5, [1.1, 1.05], [0.5]).s).toBeCloseTo(0.5)
    expect(run(0.5, [1.2, 1.1], [0.5]).s).toBeCloseTo(0.55)
    expect(run(0.5, [1 / 1.2, 1 / 1.1], [0.5]).s).toBeCloseTo(0.5 / 1.1)
  })
  it('쉬면 밀어 둔 양을 잊음', () => expect(run(0.5, [1.15, 1.15], [0.5], 500).s).toBeCloseTo(0.5))
  it('터치 = 손가락 HOLD_PX까지 머물고 넘친 몫만(간격·배율과 무관)', () => {
    for (const gap of [100, 200, 300]) for (const s of [0.5, 0.8]) for (const dir of [1, -1]) {
      const d = { acc: 0, t: 0 }
      let k = s, w = gap + HOLD_PX, px = 0
      const move = (n: number) => {
        const f = (w + dir * n) / w
        w += dir * n
        px += n
        k *= detentStep(d, k, f, [s], 1000 + px, dir * n).f
      }
      for (let i = 0; i < HOLD_PX / 10; i++) move(10)
      expect(k).toBeCloseTo(s)
      const w0 = w
      move(10)
      expect(k / s).toBeCloseTo(w / w0)
    }
  })
  it('터치는 HOLD_REST 안에 나눠 밀어도 이어짐, 넘게 쉬면 잊음', () => {
    const twice = (gap: number, px?: number) => {
      const d = { acc: 0, t: 0 }, f = px === undefined ? 1 / 1.15 : 0.6
      expect(detentStep(d, 0.5, f, [0.5], 5000, px).f).toBe(1)
      return detentStep(d, 0.5, f, [0.5], 5000 + gap, px).f
    }
    expect(twice(HOLD_REST - 100, HOLD_PX - 20)).toBeLessThan(1)
    expect(twice(HOLD_REST + 100, HOLD_PX - 20)).toBe(1)
    expect(twice(DZ_REST + 100)).toBe(1)
  })
  it('KE-Q1: 민 합이 문턱을 소수 오차만큼만 넘어도 처음부터 다시 걸리지 않음', () => {
    for (const dir of [1, -1]) {
      const d = { acc: 0, t: 0 }, n = HOLD_PX / 4
      let k = 0.541667, w = 400
      const push = (px: number) => {
        const f = (w + dir * px) / w
        w += dir * px
        k *= detentStep(d, k, f, [390 / 720], 1000, dir * px).f
      }
      for (let i = 0; i < n; i++) push(i ? 4 : 4.0000153)
      expect(k).toBeCloseTo(390 / 720, 5)
      push(4)
      expect(dir * Math.log(k / (390 / 720))).toBeGreaterThan(0.005)
    }
  })
  it('두 지점: 차례로 걸림, 한 번에 지나가도 가까운 쪽부터', () => {
    expect(run(0.4, [3], [0.5, 0.8]).hits).toEqual([0.5])
    expect(run(0.4, [3, 3], [0.5, 0.8])).toEqual({ s: 0.8, hits: [0.5, 0.8] })
    expect(run(1.2, [0.3], [0.5, 0.8]).hits).toEqual([0.8])
  })
})
describe('detentPoints', () => {
  it('거의 같으면 맞춤 하나', () => {
    expect(detentPoints(0.5, undefined)).toEqual([0.5])
    expect(detentPoints(0.5, 0.52)).toEqual([0.52])
    expect(detentPoints(0.5, 0.8)).toEqual([0.5, 0.8])
  })
})

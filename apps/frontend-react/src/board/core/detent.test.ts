import { describe, expect, it } from 'vitest'
import { detentPoints, detentStep } from './detent'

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

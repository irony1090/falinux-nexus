import { describe, expect, it } from 'vitest'
import { measureFling, type FlingSample } from './fling'

const C = { win: 80, minMs: 20, stillMs: 50 }
const line = (n: number, dt: number, dx: number, dy = 0): FlingSample[] => Array.from({ length: n }, (_, i) => ({ t: i * dt, p: { x: i * dx, y: i * dy } }))
const O = { x: 0, y: 0 }

describe('measureFling(놓기 직전 움직임)', () => {
  it('곧게 80ms = 속도·방향·거리', () => {
    const s = line(6, 16, 32) // 0~80ms, 160px
    const m = measureFling(s, 80, { x: -40, y: 0 }, { x: 160, y: 0 }, C)
    expect(m.v).toBeCloseTo(2)
    expect(m.dir).toEqual({ x: 1, y: 0 })
    expect(m.turn).toBe(0)
    expect(m.dist).toBe(200)
  })
  it('구간(80ms)보다 옛 기록은 뺌', () => {
    const s = [{ t: 0, p: { x: -1000, y: 0 } }, ...line(6, 16, 10).map((q) => ({ ...q, t: q.t + 100 }))]
    expect(measureFling(s, 180, O, O, C).v).toBeCloseTo(50 / 80)
  })
  it('기록이 MIN_VEL_MS(20ms)보다 짧음 = 0', () => {
    const s = line(2, 19, 100)
    const m = measureFling(s, 19, O, { x: 100, y: 0 }, C)
    expect(m.v).toBe(0)
    expect(m.dist).toBe(100)
  })
  it('멈췄다 뗌(STILL_MS 50ms 넘게) = 0', () => {
    const s = line(6, 16, 32)
    expect(measureFling(s, 80 + 51, O, O, C).v).toBe(0)
    expect(measureFling(s, 80 + 30, O, O, C).v).toBeGreaterThan(0) // 구간은 '지금'부터 80ms(시안과 같음)
  })
  it('꺾임 = 앞 절반·뒤 절반 방향 차', () => {
    const s: FlingSample[] = [{ t: 0, p: { x: 0, y: 0 } }, { t: 20, p: { x: 20, y: 0 } }, { t: 40, p: { x: 40, y: 0 } }, { t: 60, p: { x: 40, y: 20 } }, { t: 80, p: { x: 40, y: 40 } }]
    expect(measureFling(s, 80, O, O, C).turn).toBeCloseTo(90)
  })
  it('앞이나 뒤 조각이 3px 미만이면 꺾임 0', () => {
    const s: FlingSample[] = [{ t: 0, p: { x: 0, y: 0 } }, { t: 40, p: { x: 2, y: 0 } }, { t: 80, p: { x: 2, y: 100 } }]
    expect(measureFling(s, 80, O, O, C).turn).toBe(0)
  })
})

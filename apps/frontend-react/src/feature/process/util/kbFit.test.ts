import { describe, expect, it } from 'vitest'
import { edgeLines } from '@/board/core/edgeDetent'
import { containCam } from './kbFit'

const AREA = { w: 390, top: 0, bottom: 373 }
const edges = (r: { x: number; y: number; w: number; h: number }, k: { s: number; tx: number; ty: number }) => ({ l: r.x * k.s + k.tx, r: (r.x + r.w) * k.s + k.tx, t: r.y * k.s + k.ty, b: (r.y + r.h) * k.s + k.ty })

describe('containCam', () => {
  it('넓은 카드 = 가로에 맞추고 세로 가운데', () => {
    const r = { x: 1000, y: 500, w: 800, h: 480 }
    const k = containCam(r, AREA, 0.2, 1.25)
    const e = edges(r, k)
    expect(k.s).toBeCloseTo(390 / 800)
    expect(e.l).toBeCloseTo(0)
    expect(e.r).toBeCloseTo(390)
    expect(e.t).toBeGreaterThanOrEqual(0)
    expect(e.b).toBeLessThanOrEqual(373)
    expect((e.t + e.b) / 2).toBeCloseTo(373 / 2)
  })

  it('긴 카드 = 세로에 맞춤', () => {
    const r = { x: 0, y: 0, w: 320, h: 900 }
    const k = containCam(r, AREA, 0.2, 1.25)
    const e = edges(r, k)
    expect(k.s).toBeCloseTo(373 / 900)
    expect(e.t).toBeCloseTo(0)
    expect(e.b).toBeCloseTo(373)
    expect(e.l).toBeGreaterThanOrEqual(0)
  })

  it('작은 카드 = 확대는 상한까지', () => {
    expect(containCam({ x: 0, y: 0, w: 100, h: 60 }, AREA, 0.2, 1.25).s).toBe(1.25)
  })

  it('보이는 영역이 아래로 밀린 경우(top > 0)도 그 안 가운데', () => {
    const r = { x: 0, y: 0, w: 800, h: 480 }
    const k = containCam(r, { w: 390, top: 100, bottom: 473 }, 0.2, 1.25)
    const e = edges(r, k)
    expect((e.t + e.b) / 2).toBeCloseTo((100 + 473) / 2)
  })

  it('아주 큰 카드 = 배율 하한', () => {
    expect(containCam({ x: 0, y: 0, w: 9000, h: 9000 }, AREA, 0.2, 1.25).s).toBe(0.2)
  })

  // KE: 키보드 맞춤 자리 = 걸림 선. 다르면 맞춘 직후 조금만 밀어도 또 걸림
  it('맞춘 자리가 걸림 선과 같음(보이는 영역이 밀려도)', () => {
    const vp = { w: 390, h: 413, top: 30 }, bar = 40, area = { w: vp.w, top: vp.top, bottom: vp.h - bar }
    const wide = { x: 100, y: 50, w: 800, h: 300 }, tall = { x: 100, y: 50, w: 200, h: 900 }
    const a = containCam(wide, area, 0, Infinity), x = edgeLines(a, wide, vp, bar).x!
    expect([a.tx - x[0], a.tx - x[1]].map((v) => Math.abs(v) < 1e-6)).toEqual([true, true])
    const b = containCam(tall, area, 0, Infinity), y = edgeLines(b, tall, vp, bar).y!
    expect([b.ty - y[0], b.ty - y[1]].map((v) => Math.abs(v) < 1e-6)).toEqual([true, true])
  })
})

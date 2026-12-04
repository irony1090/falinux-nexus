import { describe, expect, it } from 'vitest'
import { CAM_PAD, CAM_PAD_TOP, focusCam, reachEdge, viewBox } from './zoneCam'

const VW = 1280, VH = 800

describe('zoneCam', () => {
  it('카메라-1: 가로를 채우고 세로는 가운데', () => {
    const k = focusCam({ x: 1000, y: 500, w: 616, h: 200 }, VW, VH, 2.5)
    expect(k.s).toBeCloseTo((VW - 2 * CAM_PAD) / 616)
    expect(1000 * k.s + k.tx).toBeCloseTo(CAM_PAD)
    expect((1000 + 616) * k.s + k.tx).toBeCloseTo(VW - CAM_PAD)
  })

  it('카메라-1: 세로가 넘치면 이름표가 화면 위', () => {
    const k = focusCam({ x: 0, y: 300, w: 1232, h: 3000 }, VW, VH, 2.5)
    expect(300 * k.s + k.ty).toBeCloseTo(CAM_PAD_TOP)
  })

  it('카메라-1: 배율 상한', () => {
    expect(focusCam({ x: 0, y: 0, w: 200, h: 200 }, VW, VH, 2.5).s).toBe(2.5)
  })

  it('카메라-3: 화면 상자 크기의 구역에서 과녁 = 지금 카메라', () => {
    const cam = { s: 0.8, tx: -300, ty: 120 }
    const v = { x: -cam.tx / cam.s, y: -cam.ty / cam.s, w: VW / cam.s, h: VH / cam.s }
    const k = focusCam(viewBox(v, cam.s), VW, VH, 2.5)
    expect(k.s).toBeCloseTo(cam.s, 2)
    expect(k.tx).toBeCloseTo(cam.tx, 0)
    expect(Math.abs(k.ty - cam.ty)).toBeLessThan(2)
  })

  it('카메라-2: 막히면 막힌 곳 바로 앞까지(1px)', () => {
    const box = { x: 0, y: 0, w: 2000, h: 1000 }
    const r = reachEdge({ x: 100, y: 100, w: 300, h: 300 }, 'r', box, (q) => q.x + q.w <= 1234)
    expect(r.x + r.w).toBe(1234)
    expect(reachEdge({ x: 100, y: 100, w: 300, h: 300 }, 'r', box, () => true).w).toBe(1900)
  })

  it('카메라-2: 줄어드는 쪽도 화면 끝으로', () => {
    const r = reachEdge({ x: -500, y: 0, w: 1000, h: 300 }, 'l', { x: 0, y: 0, w: 2000, h: 1000 }, () => true)
    expect(r).toEqual({ x: 0, y: 0, w: 500, h: 300 })
  })
})

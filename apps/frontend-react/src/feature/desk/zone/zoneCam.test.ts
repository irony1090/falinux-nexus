import { describe, expect, it } from 'vitest'
import { CAM_PAD_BOTTOM, fitCam, labelSpot, reachEdge, viewBox } from './zoneCam'

const VW = 1280, VH = 800

describe('zoneCam', () => {
  const BH = VH - CAM_PAD_BOTTOM
  const box = (k: { s: number; tx: number; ty: number }, r: { x: number; y: number; w: number; h: number }) => ({ l: r.x * k.s + k.tx, t: r.y * k.s + k.ty, r: (r.x + r.w) * k.s + k.tx, b: (r.y + r.h) * k.s + k.ty })

  it('HD1: 100%로 다 들어가면 100% + 아래 띠 뺀 화면 가운데(작은 카드도 확대 안 함)', () => {
    const r = { x: 1000, y: 500, w: 300, h: 200 }
    const k = fitCam(r, VW, VH)
    expect(k.s).toBe(1)
    const b = box(k, r)
    expect((b.l + b.r) / 2).toBeCloseTo(VW / 2)
    expect((b.t + b.b) / 2).toBeCloseTo(BH / 2)
  })

  it('HD1: 가로·세로로 넘치면 줄여서 다 들어감(넘친 쪽 변이 화면 끝)', () => {
    const wide = { x: 0, y: 0, w: 2560, h: 300 }, tall = { x: 0, y: 0, w: 400, h: 3000 }
    const kw = fitCam(wide, VW, VH), kt = fitCam(tall, VW, VH)
    expect(kw.s).toBeCloseTo(0.5)
    expect(box(kw, wide).l).toBeCloseTo(0)
    expect(kt.s).toBeCloseTo(BH / 3000)
    expect(box(kt, tall).t).toBeCloseTo(0)
    expect(box(kt, tall).b).toBeCloseTo(BH)
  })

  it('HD2: 이름표 높이까지 화면 안(배율 0.5 이상 = 이름표는 화면 px 그대로)', () => {
    const r = { x: 0, y: 0, w: 600, h: 900 }, L = 40
    const k = fitCam(r, VW, VH, L)
    expect(k.s).toBeCloseTo((BH - L) / 900)
    const b = box(k, r)
    expect(b.t - L).toBeCloseTo(0)
    expect(b.b).toBeCloseTo(BH)
    const small = fitCam({ x: 0, y: 0, w: 300, h: 200 }, VW, VH, L), sb = box(small, { x: 0, y: 0, w: 300, h: 200 })
    expect(small.s).toBe(1)
    expect((sb.t - L + sb.b) / 2).toBeCloseTo(BH / 2) // 이름표 + 구역 묶음이 가운데
  })

  it('HD2: 배율 0.5 아래 = 이름표도 같이 줄어든 높이로 맞춤', () => {
    const r = { x: 0, y: 0, w: 600, h: 3000 }, L = 40
    const k = fitCam(r, VW, VH, L)
    expect(k.s).toBeLessThan(0.5)
    const lh = L * k.s / 0.5, b = box(k, r)
    expect(b.t - lh).toBeCloseTo(0)
    expect(b.b).toBeCloseTo(BH)
  })

  describe('ZL1(이름표 따라오기)', () => {
    const vb = { x: 0, y: 0, w: 1000, h: 600 }, W = 200, H = 32, IN = 14, P = 8
    it('평소 자리가 화면 안 = 그대로(구역 왼쪽 위 바깥)', () => {
      expect(labelSpot({ x: 100, y: 100, w: 400, h: 300 }, vb, W, H, IN, P)).toEqual({ x: 114, y: 100, at: 'home' })
    })
    it('구역이 화면 오른쪽 위에 조금 = 보이는 부분의 왼쪽 아래', () => {
      const p = labelSpot({ x: 800, y: -500, w: 600, h: 650 }, vb, W, H, IN, P)
      expect(p).toEqual({ x: 808, y: 142, at: 'bl' })
    })
    it('구역이 화면 왼쪽 아래에 조금 = 보이는 부분의 오른쪽 위', () => {
      const p = labelSpot({ x: -400, y: 450, w: 700, h: 500 }, vb, W, H, IN, P)
      expect(p).toEqual({ x: 300 - P - W, y: 450 + P + H, at: 'tr' })
    })
    it('위가 잘리고 화면 위쪽을 크게 덮음 = 가운데 쪽(아래 모서리)으로 내려옴', () => {
      const p = labelSpot({ x: 50, y: -800, w: 600, h: 1160 }, vb, W, H, IN, P)
      expect(p.at).toBe('br') // 구역 오른쪽 변(650)이 화면 가운데(500)에 더 가까움
      expect(p.y).toBe(360 - P)
    })
    it('화면을 다 덮음 = 화면 왼쪽 위 / 구역은 다 보이는데 이름표만 잘림 = 구역 안 왼쪽 위', () => {
      expect(labelSpot({ x: -100, y: -100, w: 2000, h: 2000 }, vb, W, H, IN, P)).toEqual({ x: P, y: P + H, at: 'view' })
      expect(labelSpot({ x: 100, y: 0, w: 400, h: 300 }, vb, W, H, IN, P)).toEqual({ x: 114, y: P + H, at: 'in' })
    })
    it('구역이 화면 밖 = 평소 자리', () => {
      expect(labelSpot({ x: 2000, y: 0, w: 100, h: 100 }, vb, W, H, IN, P).at).toBe('home')
    })
  })

  it('카메라-2: 화면 상자 = 옆·위 여백 0, 아래만 여백', () => {
    const b = viewBox({ x: 10, y: 20, w: 1000, h: 500 }, 2)
    expect(b).toEqual({ x: 10, y: 20, w: 1000, h: 500 - CAM_PAD_BOTTOM / 2 })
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

import { describe, expect, it } from 'vitest'
import { CAM_PAD_BOTTOM } from '../deskSpace'
import { fitCam, labelSpot, reachEdge, viewBox } from './zoneCam'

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

  describe('ZL1(이름표 따라오기)·ZL2(바깥 우선)', () => {
    const vb = { x: 0, y: 0, w: 1000, h: 600 }, W = 200, H = 32, IN = 14, P = 8
    it('평소 자리가 화면 안 = 그대로(구역 왼쪽 위 바깥) — 아래에 자리가 있어도 위가 먼저', () => {
      expect(labelSpot({ x: 100, y: 100, w: 400, h: 300 }, vb, W, H, IN, P)).toEqual({ x: 114, y: 100, at: 'home' })
    })
    it('위가 잘리고 아래 변이 보임 = 아래 변 밑에 매달림(구역 밖)', () => {
      expect(labelSpot({ x: 800, y: -500, w: 600, h: 650 }, vb, W, H, IN, P)).toEqual({ x: 800 + IN, y: 150 + H, at: 'under' })
      expect(labelSpot({ x: 50, y: -800, w: 600, h: 1160 }, vb, W, H, IN, P)).toEqual({ x: 50 + IN, y: 360 + H, at: 'under' })
    })
    it('위 변은 보이고 왼쪽이 잘림 = 위 변 바깥에서 가로만 옮김(오른쪽 변이 보이면 오른쪽 끝)', () => {
      expect(labelSpot({ x: -400, y: 450, w: 700, h: 500 }, vb, W, H, IN, P)).toEqual({ x: 300 - IN - W, y: 450, at: 'top' })
    })
    it('위에 자리가 있으면 늘 위 — 구역 가운데가 화면 가운데를 지나도 안 뒤집힘', () => {
      expect(labelSpot({ x: -400, y: 100, w: 700, h: 300 }, vb, W, H, IN, P).at).toBe('top')
      expect(labelSpot({ x: -400, y: 250, w: 700, h: 300 }, vb, W, H, IN, P).at).toBe('top')
      expect(labelSpot({ x: 100, y: -500, w: 300, h: 700 }, vb, W, H, IN, P).at).toBe('under')
      expect(labelSpot({ x: 600, y: -500, w: 300, h: 700 }, vb, W, H, IN, P).at).toBe('under')
    })
    it('구역은 다 보이는데 위 자리만 없음 = 구역 안이 아니라 아래 변 밑', () => {
      expect(labelSpot({ x: 100, y: 0, w: 400, h: 300 }, vb, W, H, IN, P)).toEqual({ x: 114, y: 300 + H, at: 'under' })
    })
    it('위·아래 바깥 자리가 다 없음 = 숨김(안쪽에 두지 않음)', () => {
      expect(labelSpot({ x: -100, y: -100, w: 2000, h: 2000 }, vb, W, H, IN, P).at).toBe('none') // 화면을 다 덮음
      expect(labelSpot({ x: 100, y: 10, w: 400, h: 580 }, vb, W, H, IN, P).at).toBe('none') // 다 보이지만 위 10·아래 10뿐
      expect(labelSpot({ x: 100, y: H - 1, w: 400, h: 600 - 2 * H + 2 }, vb, W, H, IN, P).at).toBe('none') // 위·아래 모두 1 모자람
    })
    it('자리가 딱 맞으면 둠(경계 포함)', () => {
      expect(labelSpot({ x: 100, y: H, w: 400, h: 900 }, vb, W, H, IN, P).at).toBe('home')
      expect(labelSpot({ x: 100, y: -300, w: 400, h: 900 - H }, vb, W, H, IN, P)).toEqual({ x: 114, y: 600, at: 'under' })
    })
    it('양쪽이 다 잘림 = 화면 왼쪽 끝에서 pad(구역 변이 아님)', () => {
      expect(labelSpot({ x: -400, y: -500, w: 2000, h: 700 }, vb, W, H, IN, P)).toEqual({ x: P, y: 200 + H, at: 'under' })
      expect(labelSpot({ x: -400, y: 300, w: 2000, h: 700 }, vb, W, H, IN, P)).toEqual({ x: P, y: 300, at: 'top' })
    })
    it('구역이 화면 밖 = 평소 자리', () => {
      expect(labelSpot({ x: 2000, y: 0, w: 100, h: 100 }, vb, W, H, IN, P).at).toBe('home')
      expect(labelSpot({ x: 100, y: -200, w: 100, h: 200 }, vb, W, H, IN, P).at).toBe('home') // 아래 변이 화면 위 끝에 딱 닿음 = 안 보임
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

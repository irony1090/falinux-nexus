import { describe, expect, it } from 'vitest'
import { actualView, fitView, panBy, pinch, putView, wheelFactor, ZOOM_MAX, ZOOM_MIN, zoomAt, type View } from './zoom'

const box = { w: 400, h: 300 }
// 화면 점 p 아래에 있는 그림 좌표
const under = (v: View, p: { x: number; y: number }) => ({ x: (p.x - v.x) / v.s, y: (p.y - v.y) / v.s })

describe('fitView', () => {
  it('큰 그림은 상자 안에 다 보이게 줄이고 가운데', () => {
    expect(fitView({ w: 1600, h: 600 }, box)).toEqual({ s: 0.25, x: 0, y: 75 })
  })
  it('작은 그림은 키우지 않음', () => {
    expect(fitView({ w: 100, h: 50 }, box)).toEqual({ s: 1, x: 150, y: 125 })
  })
  it('크기를 모르면 1배 · 왼쪽 위', () => {
    expect(fitView({ w: 0, h: 0 }, box)).toEqual({ s: 1, x: 0, y: 0 })
  })
})

describe('zoomAt', () => {
  const v = { s: 0.5, x: 10, y: 20 }
  const p = { x: 120, y: 90 }
  it('커서 아래의 그림 자리는 그대로', () => {
    const next = zoomAt(v, p, 2)
    expect(next.s).toBe(1)
    expect(under(next, p)).toEqual(under(v, p))
  })
  it('0.05 ~ 20배', () => {
    expect(zoomAt(v, p, 1e-6).s).toBe(ZOOM_MIN)
    expect(zoomAt(v, p, 1e6).s).toBe(ZOOM_MAX)
    expect(under(zoomAt(v, p, 1e6), p).x).toBeCloseTo(under(v, p).x)
  })
  it('휠 위(음수) = 확대', () => {
    expect(wheelFactor(-100)).toBeCloseTo(Math.exp(0.15))
    expect(wheelFactor(100)).toBeLessThan(1)
  })
})

describe('pinch', () => {
  it('두 점 거리 2배 = 2배, 가운데 점 아래의 그림 자리는 새 가운데로 따라감', () => {
    const v = { s: 1, x: 0, y: 0 }
    const prev = { x: 150, y: 100 }, other = { x: 50, y: 100 }, next = { x: 250, y: 100 }
    const r = pinch(v, prev, next, other)
    expect(r.s).toBe(2)
    expect(under(r, { x: 150, y: 100 })).toEqual(under(v, { x: 100, y: 100 }))
  })
  it('두 점이 겹쳐 있으면 배율은 그대로', () => {
    const p = { x: 10, y: 10 }
    expect(pinch({ s: 1, x: 0, y: 0 }, p, { x: 30, y: 10 }, p)).toEqual({ s: 1, x: 10, y: 0 })
  })
})

describe('actualView·panBy', () => {
  it('1:1 = 1배로 가운데', () => {
    expect(actualView({ w: 800, h: 600 }, box)).toEqual({ s: 1, x: -200, y: -150 })
  })
  it('끌기', () => {
    expect(panBy({ s: 2, x: 1, y: 2 }, 3, -4)).toEqual({ s: 2, x: 4, y: -2 })
  })
})

describe('putView', () => {
  const v = { s: 2, x: 0, y: 0 }
  it('최근 것이 남고 오래된 것부터 밀림(카드 id 크기와 무관)', () => {
    let all: Record<string, View> = {}
    all = putView(all, 9, v, 2)
    all = putView(all, 5, v, 2)
    all = putView(all, 7, v, 2) // 9가 가장 오래됨
    expect(Object.keys(all)).toEqual(['c5', 'c7'])
    all = putView(all, 5, v, 2) // 다시 쓰면 맨 뒤
    all = putView(all, 1, v, 2)
    expect(Object.keys(all)).toEqual(['c5', 'c1'])
  })
  it('null(맞춤) = 지움', () => {
    expect(putView(putView({}, 3, v), 3, null)).toEqual({})
  })
})

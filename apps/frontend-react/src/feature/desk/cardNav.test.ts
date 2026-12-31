import { describe, expect, it } from 'vitest'
import { GROUP_W, LABEL_H, NAV_INIT, navAt, offScreen, placeLabels, pushNav, type LabelIn, type NavHist } from './cardNav'

const all = () => true
const of = (...ids: string[]) => ids.reduce<NavHist>((n, id) => pushNav(n, id), NAV_INIT)

describe('포커스 기록', () => {
  it('같은 카드는 한 번만, 상한까지만', () => {
    expect(of('a', 'a', 'b').hist).toEqual(['a', 'b'])
    expect(pushNav(of('a', 'b', 'c'), 'd', 3)).toEqual({ hist: ['b', 'c', 'd'], at: 2, last: 'd' })
  })
  it('이전·앞으로', () => {
    const n = of('a', 'b', 'c')
    expect(navAt(n, 'back', 'c', all)).toBe(1)
    expect(navAt(n, 'fwd', 'c', all)).toBe(-1)
    expect(navAt({ ...n, at: 0 }, 'back', 'a', all)).toBe(-1)
    expect(navAt({ ...n, at: 0 }, 'fwd', 'a', all)).toBe(1)
    expect(navAt({ ...n, at: 0 }, 'last', 'a', all)).toBe(2)
  })
  it('되돌아간 뒤 새 카드 = 뒤 기록을 버림', () => expect(pushNav({ ...of('a', 'b', 'c'), at: 0 }, 'd').hist).toEqual(['a', 'd']))
  it('루트로 갔거나 포커스가 없으면 이전 = 기록의 그 자리', () => {
    expect(navAt(of('a', 'b'), 'back', 'root', all)).toBe(1)
    expect(navAt(of('a', 'b'), 'back', undefined, all)).toBe(1)
  })
  it('닫힌 카드는 건너뜀', () => {
    const n = of('a', 'x', 'c')
    expect(navAt(n, 'back', 'c', (id) => id !== 'x')).toBe(0)
    expect(navAt(n, 'last', 'a', (id) => id !== 'c')).toBe(1)
    expect(navAt(of('a', 'x', 'a', 'c'), 'back', 'c', (id) => id === 'a')).toBe(2)
    expect(navAt(NAV_INIT, 'back', undefined, all)).toBe(-1)
  })
})

describe('라벨 자리', () => {
  const W = 1000, H = 700
  const c = (id: string, x: number, y: number, parent = false): LabelIn => ({ id, parent, r: { x, y, w: 200, h: 100 }, w: 120 })
  it('화면 밖 = 24px 미만으로 보임', () => {
    expect(offScreen({ x: -180, y: 100, w: 200, h: 100 }, W, H)).toBe(true)
    expect(offScreen({ x: -170, y: 100, w: 200, h: 100 }, W, H)).toBe(false)
    expect(placeLabels([c('a', 400, 300)], W, H)).toEqual([])
  })
  it('네 벽', () => {
    const wall = (x: number, y: number) => placeLabels([c('a', x, y)], W, H)[0]!
    expect(wall(-2000, 300).wall).toBe('l')
    expect(wall(3000, 300).wall).toBe('r')
    expect(wall(400, -2000)).toMatchObject({ wall: 't', y: 8 })
    expect(wall(400, 3000)).toMatchObject({ wall: 'b', y: H - 46 - LABEL_H })
    expect(wall(3000, 277).angle).toBeCloseTo(90)
  })
  it('겹치는 자식은 하나로(탁자 순서), 떨어진 자식은 따로', () => {
    const out = placeLabels([c('b', 3000, 320), c('a', 3000, 300), c('z', -3000, 300)], W, H)
    expect(out.map((l) => l.ids).sort((a, b) => b.length - a.length)).toEqual([['b', 'a'], ['z']])
    expect(out.find((l) => l.ids.length === 2)!.w).toBe(GROUP_W)
  })
  it('부모는 안 묶고 자식이 옆으로 비킴', () => {
    const [p, k] = placeLabels([c('p', 3000, 300, true), c('k', 3000, 310)], W, H)
    expect([p!.parent, k!.parent]).toEqual([true, false])
    expect(Math.abs(p!.y - k!.y)).toBeGreaterThanOrEqual(LABEL_H + 8)
    const [p2, k2] = placeLabels([c('p', 400, 3000, true), c('k', 420, 3000)], W, H)
    expect(k2!.x >= p2!.x + p2!.w || k2!.x + k2!.w <= p2!.x).toBe(true)
  })
  it('막는 조각이 있으면 그 위로', () => expect(placeLabels([c('a', 400, 3000)], W, H, [{ x: 280, y: 350, w: 440, h: 304 }])[0]!.y).toBe(350 - LABEL_H - 8))
})

import { describe, expect, it } from 'vitest'
import { PLACE_GAP, place } from './place'

const S = { w: 100, h: 80 }
describe('place(서버 place.go와 같게)', () => {
  it('부모 오른쪽이 비면 오른쪽', () => {
    expect(place(S, { x: 0, y: 0, w: 200, h: 100 }, null, [{ x: 0, y: 0, w: 200, h: 100 }])).toEqual({ x: 200 + PLACE_GAP, y: 0 })
  })
  it('오른쪽이 막히면 아래', () => {
    const p = { x: 0, y: 0, w: 200, h: 100 }
    expect(place(S, p, null, [p, { x: 240, y: 0, w: 100, h: 100 }])).toEqual({ x: 0, y: 100 + PLACE_GAP })
  })
  it('네 방향이 다 막히면 오른쪽 기준으로 계단', () => {
    const p = { x: 0, y: 0, w: 100, h: 80 }
    const block = [p, { x: 132, y: 0, w: 100, h: 80 }, { x: 0, y: 112, w: 100, h: 80 }, { x: -132, y: 0, w: 100, h: 80 }, { x: 0, y: -112, w: 100, h: 80 }]
    expect(place(S, p, null, block)).toEqual({ x: 132 + PLACE_GAP, y: PLACE_GAP })
  })
  it('부모·자리 없으면 (0, 0)에서 가린 카드를 비킴', () => {
    expect(place(S, null, null, [])).toEqual({ x: 0, y: 0 })
    expect(place(S, null, null, [{ x: 0, y: 0, w: 100, h: 80 }])).toEqual({ x: PLACE_GAP, y: PLACE_GAP })
  })
  it('작업D: 화면 가운데 방향(서버 TestPlaceTowardView와 같게)', () => {
    const P = { x: 0, y: 0, w: 400, h: 300 }, Z = { w: 400, h: 300 }
    expect(place(Z, P, null, [P], { x: 200, y: 150 })).toEqual({ x: 400 + PLACE_GAP, y: 0 }) // 부모 안 = 오른쪽
    expect(place(Z, P, null, [P], { x: -1000, y: 150 })).toEqual({ x: -432, y: 0 })
    expect(place(Z, P, null, [P], { x: 200, y: -900 })).toEqual({ x: 0, y: -332 })
    expect(place(Z, P, null, [P], { x: -900, y: -300 })).toEqual({ x: -432, y: -177 }) // 비스듬히 = 선 위
    const B = { x: -432, y: 0, w: 400, h: 300 }, got = place(Z, P, null, [P, B], { x: -1000, y: 400 })
    expect(got.x + 400 <= B.x || got.y >= B.y + B.h).toBe(true) // 막히면 같은 방향으로 더 멀리
    expect(Math.abs(got.x * 250 + got.y * 1200) / Math.hypot(1200, 250)).toBeLessThanOrEqual(1)
  })
})

import { expect, it } from 'vitest'
import { nearestInDir, revealCam, revealShift } from './nav'

const card = (id: number, x: number, y: number, w = 100, h = 100) => ({ id, x, y, w, h })
const cards = [card(1, 0, 0), card(2, 300, 20), card(3, 300, 400), card(4, -300, 0), card(5, 20, 300)]

it('그 방향 가장 가까운 카드(옆으로 많이 벗어난 것은 뒤로)', () => {
  expect(nearestInDir(cards[0], cards, 'right')?.id).toBe(2)
  expect(nearestInDir(cards[0], cards, 'left')?.id).toBe(4)
  expect(nearestInDir(cards[0], cards, 'down')?.id).toBe(5)
  expect(nearestInDir(cards[0], cards, 'up')).toBeUndefined()
})

it('주축보다 옆으로 더 먼 카드는 그 방향이 아님', () => {
  expect(nearestInDir(card(0, 0, 0), [card(9, 100, 400)], 'right')).toBeUndefined()
})

it('화면 안이면 그대로, 밖이면 보이는 만큼만', () => {
  const view = { x: 0, y: 0, w: 1000, h: 800 }
  expect(revealShift(card(1, 100, 100), view, 24)).toEqual({ dx: 0, dy: 0 })
  expect(revealShift(card(1, 1000, 100), view, 24)).toEqual({ dx: -124, dy: 0 })
  expect(revealShift(card(1, -50, -50), view, 24)).toEqual({ dx: 74, dy: 74 })
  expect(revealShift(card(1, 500, 0, 2000, 100), view, 24)).toEqual({ dx: -476, dy: 24 })
  // 작업H: 위 여백 0 = 위로 넘친 카드는 화면 맨 위에 붙고, 위에 닿아 있는 카드는 안 움직임(옆·아래는 margin 그대로)
  expect(revealShift(card(1, -50, -50), view, 24, 0)).toEqual({ dx: 74, dy: 50 })
  expect(revealShift(card(1, 500, 0, 2000, 100), view, 24, 0)).toEqual({ dx: -476, dy: 0 })
})

it('옮긴 카메라에서 카드가 화면 안에 들어옴(시험-F2-1 재발 방지)', () => {
  const k = { s: 2, tx: 0, ty: 0 }, vp = { w: 1000, h: 800 }, c = card(1, 700, -100)
  const view = { x: -k.tx / k.s, y: -k.ty / k.s, w: vp.w / k.s, h: vp.h / k.s }
  const n = revealCam(k, revealShift(c, view, 12))
  const sx = c.x * n.s + n.tx, sy = c.y * n.s + n.ty
  expect(sx).toBeGreaterThanOrEqual(0)
  expect(sx + c.w * n.s).toBeLessThanOrEqual(vp.w)
  expect(sy).toBeGreaterThanOrEqual(0)
  expect(n.s).toBe(2)
})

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

const PAD = { side: 0, top: 0, bottom: 32 } // 머리 띠 두 번 맞춤(fitCam)과 같은 여백
it('다 보이면 그대로, 잘린 축만 최소로(옆·위 0 · 아래 32)', () => {
  const view = { x: 0, y: 0, w: 1000, h: 800 }
  expect(revealShift(card(1, 100, 100), view, PAD)).toEqual({ dx: 0, dy: 0 })
  expect(revealShift(card(1, 1000, 100), view, PAD)).toEqual({ dx: -100, dy: 0 })
  expect(revealShift(card(1, -50, -50), view, PAD)).toEqual({ dx: 50, dy: 50 })
  expect(revealShift(card(1, 100, 750), view, PAD)).toEqual({ dx: 0, dy: -82 })
  // F1(다 보이는 카드): 아래 띠 안이어도 다 보이면 그대로, 1px이라도 잘리면 여백까지
  expect(revealShift(card(1, 0, 700), view, PAD)).toEqual({ dx: 0, dy: 0 })
  expect(revealShift(card(1, 0, 701), view, PAD)).toEqual({ dx: 0, dy: -33 })
  // 화면 너비와 똑같은 카드 = 긴 축이 아님
  expect(revealShift(card(1, 40, 100, 1000, 100), view, PAD)).toEqual({ dx: -40, dy: 0 })
})

it('화면보다 긴 축(TF): 빈 곳이 없어질 만큼만(가까운 쪽 끝) · 채우고 있으면 그대로 · 커서가 안 보이면 보일 만큼만 더', () => {
  const view = { x: 0, y: 0, w: 1000, h: 800 }, big = (x: number, y: number) => card(1, x, y, 2000, 1500)
  expect(revealShift(big(-300, -100), view, PAD)).toEqual({ dx: 0, dy: 0 })
  expect(revealShift(big(-1500, -100), view, PAD)).toEqual({ dx: 500, dy: 0 }) // 오른쪽이 빔 = 오른쪽 끝
  expect(revealShift(big(500, -100), view, PAD)).toEqual({ dx: -500, dy: 0 })
  expect(revealShift(big(-300, -1000), view, PAD)).toEqual({ dx: 0, dy: 268 }) // 아래가 빔 = 아래 끝을 띠 위에
  expect(revealShift(big(-300, 200), view, PAD)).toEqual({ dx: 0, dy: -200 })
  expect(revealShift(big(-1500, -1000), view, PAD)).toEqual({ dx: 500, dy: 268 })
  expect(revealShift(card(1, -300, 750, 2000, 100), view, PAD)).toEqual({ dx: 0, dy: -82 }) // 긴 축과 들어가는 축을 따로
  // 커서: 채운 뒤 보이면 그대로, 안 보이면 더(카드 안이라 빈 곳은 안 생김)
  expect(revealShift(big(-1500, -100), view, PAD, { x: -400, y: 100, w: 10, h: 20 })).toEqual({ dx: 500, dy: 0 })
  expect(revealShift(big(-1500, -100), view, PAD, { x: -1490, y: 1000, w: 10, h: 20 })).toEqual({ dx: 1490, dy: -252 })
  // 포커스 칸도 화면보다 길면 없는 것으로
  expect(revealShift(big(500, -100), view, PAD, { x: 500, y: 0, w: 2000, h: 100 })).toEqual({ dx: -500, dy: 0 })
  // 아래 띠까지는 못 띄우지만 화면에는 들어가는 카드 = 다 보이게
  expect(revealShift(card(1, 0, -5, 100, 790), view, PAD)).toEqual({ dx: 0, dy: 5 })
})

it('옮긴 카메라에서 카드가 화면 안에 들어옴(시험-F2-1 재발 방지)', () => {
  const k = { s: 2, tx: 0, ty: 0 }, vp = { w: 1000, h: 800 }, c = card(1, 700, -100)
  const view = { x: -k.tx / k.s, y: -k.ty / k.s, w: vp.w / k.s, h: vp.h / k.s }
  const n = revealCam(k, revealShift(c, view, { side: 12, top: 12, bottom: 12 }))
  const sx = c.x * n.s + n.tx, sy = c.y * n.s + n.ty
  expect(sx).toBeGreaterThanOrEqual(0)
  expect(sx + c.w * n.s).toBeLessThanOrEqual(vp.w)
  expect(sy).toBeGreaterThanOrEqual(0)
  expect(n.s).toBe(2)
})

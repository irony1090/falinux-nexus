import { expect, it } from 'vitest'
import { HALF, sameRect, spotSlotRect, validSplit } from './spotSlots'

// FL-6(위치 영역을 구역처럼): 칸 자리 = 구역 칸 식, 영역의 카드인지는 카드 자리가 칸과 같은지로
const area = { x: 100, y: 200, w: 800, h: 600 }

it('spotSlotRect: 구역 칸 식과 같음', () => {
  expect(spotSlotRect(area, HALF, 'l')).toEqual({ x: 108, y: 208, w: 388, h: 584 })
  expect(spotSlotRect(area, { ...HALF, dir: 'row' }, 't')).toEqual({ x: 108, y: 208, w: 784, h: 288 })
  expect(spotSlotRect(area, HALF, 'br')).toEqual({ x: 504, y: 504, w: 388, h: 288 })
  expect(spotSlotRect(area, HALF, 'full')).toEqual({ x: 108, y: 208, w: 784, h: 584 })
  expect(spotSlotRect(area, { ...HALF, x: 0.25 }, 'l')).toEqual({ x: 108, y: 208, w: 188, h: 584 }) // 경계선을 옮긴 영역
})

it('spotSlotRect: 서버 최대 크기를 넘으면 그 크기로 칸 가운데(FL-Q17)', () => {
  const big = { x: 0, y: 0, w: 10016, h: 9016 }
  expect(spotSlotRect(big, HALF, 'l')).toEqual({ x: 506, y: 2508, w: 4000, h: 4000 }) // 칸 4996 x 9000 -> 4000 x 4000
})

it('sameRect: 1px 오차까지 같은 자리', () => {
  const r = spotSlotRect(area, HALF, 'l')
  expect(sameRect(r, { ...r, x: r.x + 1 })).toBe(true)
  expect(sameRect(r, { ...r, x: r.x + 16 })).toBe(false)
  expect(sameRect(r, { ...r, w: r.w + 12 })).toBe(false)
})

it('validSplit: 방향과 0~1 사이 비율', () => {
  expect(validSplit(HALF)).toBe(true)
  expect(validSplit({ ...HALF, x: 1 })).toBe(false)
  expect(validSplit({ ...HALF, dir: 'z' })).toBe(false)
  expect(validSplit(undefined)).toBe(false)
  expect(validSplit({ dir: 'col', x: 0.5 })).toBe(false)
})

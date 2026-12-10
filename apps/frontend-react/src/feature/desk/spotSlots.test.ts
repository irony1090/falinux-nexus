import { expect, it } from 'vitest'
import { spotSlotOf, spotSlotRect } from './spotSlots'

// FL-5(위치 영역): 칸 자리 = 반반으로 나눈 구역 칸과 같은 식, 어느 칸인지는 카드 자리로 판정
const area = { x: 100, y: 200, w: 800, h: 600 }

it('spotSlotRect: 반반 칸(구역 식과 같음)', () => {
  expect(spotSlotRect(area, 'l', 'image')).toEqual({ x: 108, y: 208, w: 388, h: 584 })
  expect(spotSlotRect(area, 't', 'image')).toEqual({ x: 108, y: 208, w: 784, h: 288 })
  expect(spotSlotRect(area, 'br', 'image')).toEqual({ x: 504, y: 504, w: 388, h: 288 })
  expect(spotSlotRect(area, 'full', 'image')).toEqual({ x: 108, y: 208, w: 784, h: 584 })
})

it('spotSlotRect: 종류 한계를 넘으면 그 크기로 칸 가운데(FL-Q17)', () => {
  const big = { x: 0, y: 0, w: 10016, h: 9016 }
  expect(spotSlotRect(big, 'l', 'image')).toEqual({ x: 506, y: 2508, w: 4000, h: 4000 }) // 칸 4996 x 9000 -> 4000 x 4000, 칸 가운데
  expect(spotSlotRect({ x: 0, y: 0, w: 400, h: 300 }, 'tl', 'terminal')).toEqual({ x: -58, y: -27, w: 320, h: 208 }) // 칸 188 x 138이 종류 최소(320 x 208)보다 작음 = 최소 크기로 칸 가운데
})

it('spotSlotOf: 자리·크기가 칸과 같을 때만', () => {
  expect(spotSlotOf(area, { ...spotSlotRect(area, 'tl', 'terminal'), kind: 'terminal' })).toBe('tl')
  expect(spotSlotOf(area, { ...spotSlotRect(area, 'b', 'folder'), kind: 'folder' })).toBe('b')
  expect(spotSlotOf(area, { x: 109, y: 208, w: 388, h: 584, kind: 'image' })).toBe('l') // 1px 오차 허용
  expect(spotSlotOf(area, { x: 124, y: 208, w: 388, h: 584, kind: 'image' })).toBeNull()
  expect(spotSlotOf(area, { x: 108, y: 208, w: 400, h: 584, kind: 'image' })).toBeNull()
})

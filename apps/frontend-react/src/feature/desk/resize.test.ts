import { expect, it } from 'vitest'
import { resizedFrom, snapResize } from '@/board/core/layout'
import { sizeLimit } from './kinds'

// 변 손잡이(12-01 보드 복사본에 더함): 한 축만 바뀌고 반대 변은 그대로
const r0 = { x: 100, y: 200, w: 480, h: 320 }
const lim = { minW: 240, minH: 160, maxW: 4000, maxH: 4000 }

it('오른쪽·아래 변 = 폭·높이만', () => {
  expect(resizedFrom(r0, 'e', 37, 99, lim)).toEqual({ x: 100, y: 200, w: 517, h: 320 })
  expect(resizedFrom(r0, 's', 99, 41, lim)).toEqual({ x: 100, y: 200, w: 480, h: 361 })
})

it('왼쪽·위 변 = 반대 변 고정, x·y가 따라 움직임', () => {
  expect(resizedFrom(r0, 'w', 30, 50, lim)).toEqual({ x: 130, y: 200, w: 450, h: 320 })
  expect(resizedFrom(r0, 'n', 50, -20, lim)).toEqual({ x: 100, y: 180, w: 480, h: 340 })
})

it('최소 크기 아래로 안 줄어듦', () => {
  expect(resizedFrom(r0, 'w', 1000, 0, lim)).toEqual({ x: 340, y: 200, w: 240, h: 320 })
})

it('놓을 때 격자: 움직인 변만 16 단위', () => {
  expect(snapResize(r0, resizedFrom(r0, 'e', 37, 0, lim), 'e', 16)).toEqual({ x: 100, y: 200, w: 512, h: 320 })
  expect(snapResize(r0, resizedFrom(r0, 'n', 0, -21, lim), 'n', 16)).toEqual({ x: 100, y: 176, w: 480, h: 344 })
})

it('꼭짓점은 그대로 두 축', () => {
  expect(resizedFrom(r0, 'se', 10, 20, lim)).toEqual({ x: 100, y: 200, w: 490, h: 340 })
  expect(resizedFrom(r0, 'nw', 10, 20, lim)).toEqual({ x: 110, y: 220, w: 470, h: 300 })
})

it('종류 최소 크기는 격자 배수로 올림(이미지 120 -> 128)', () => {
  expect(sizeLimit('image')).toMatchObject({ minW: 160, minH: 128 })
  expect(sizeLimit('terminal')).toMatchObject({ minW: 320, minH: 208 })
})

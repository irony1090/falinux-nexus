import { expect, it } from 'vitest'
import { dirKeyOf, stepCell } from './component/dir/dirKeys'

const ev = (code: string, m: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) => ({ code, key: code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...m })

it('키 -> 동작', () => {
  expect(dirKeyOf(ev('ArrowUp'))).toEqual({ type: 'move', dir: 'up' })
  expect((['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] as const).map((c) => dirKeyOf(ev(c, { ctrlKey: true }))?.type)).toEqual(['back', 'fwd', 'up', 'path'])
  expect(dirKeyOf(ev('Enter'))).toEqual({ type: 'open' })
  expect(dirKeyOf(ev('Enter', { ctrlKey: true }))).toBeNull()
  for (const m of ['altKey', 'shiftKey', 'metaKey'] as const) expect(dirKeyOf(ev('ArrowLeft', { [m]: true, ctrlKey: true }))).toBeNull()
  expect(dirKeyOf(ev('KeyA'))).toBeNull()
})

// 3열 7칸: 0 1 2 / 3 4 5 / 6
it('격자 이동', () => {
  const go = (i: number, dir: 'left' | 'right' | 'up' | 'down') => stepCell(i, 7, 3, dir)
  expect(go(-1, 'down')).toBe(0)
  expect([go(0, 'left'), go(3, 'left'), go(2, 'right'), go(6, 'right')]).toEqual([0, 2, 3, 6])
  expect([go(1, 'up'), go(4, 'up')]).toEqual([1, 1])
  expect([go(1, 'down'), go(3, 'down'), go(5, 'down'), go(6, 'down')]).toEqual([4, 6, 6, 6])
  expect(stepCell(5, 6, 3, 'down')).toBe(5)
  expect(stepCell(-1, 0, 3, 'down')).toBe(-1)
})

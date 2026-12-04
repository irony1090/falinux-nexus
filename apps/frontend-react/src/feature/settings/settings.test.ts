import { describe, expect, it } from 'vitest'
import { layered, pick } from './settings.util'

describe('설정 두 겹', () => {
  it('모양이 다른 값은 버림', () => {
    expect(pick({ tileBarAt: 'bottom', other: 1 })).toEqual({ tileBarAt: 'bottom' })
    expect(pick({ tileBarAt: 'left' })).toEqual({})
  })
  it('브라우저 ?? 계정 ?? 기본값', () => {
    expect(layered({}, {}).tileBarAt).toBe('top')
    expect(layered({}, { tileBarAt: 'bottom' }).tileBarAt).toBe('bottom')
    expect(layered({ tileBarAt: 'top' }, { tileBarAt: 'bottom' }).tileBarAt).toBe('top')
  })
})

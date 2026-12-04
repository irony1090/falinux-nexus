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
  it('테마: 모양이 다른 값은 버림', () => {
    expect(pick({ theme: 'dark' })).toEqual({ theme: 'dark' })
    expect(pick({ theme: 'auto' })).toEqual({})
    expect(pick({ theme: 1, tileBarAt: 'bottom' })).toEqual({ tileBarAt: 'bottom' })
  })
  it('테마: 기본 system · 브라우저 ?? 계정', () => {
    expect(layered({}, {}).theme).toBe('system')
    expect(layered({}, { theme: 'dark' }).theme).toBe('dark')
    expect(layered({ theme: 'light' }, { theme: 'dark' }).theme).toBe('light')
  })
})

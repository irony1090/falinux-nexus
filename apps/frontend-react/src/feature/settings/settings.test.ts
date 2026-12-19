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
  it('기준 배율: 20~125의 5 단위 정수만, 나머지는 버림', () => {
    expect(pick({ baseZoomPc: 75, baseZoomTouch: 20 })).toEqual({ baseZoomPc: 75, baseZoomTouch: 20 })
    expect(pick({ baseZoomPc: 125 })).toEqual({ baseZoomPc: 125 })
    for (const v of [15, 130, 0, -50, 52, 50.5, NaN, '50', true, null]) expect(pick({ baseZoomPc: v, baseZoomTouch: v })).toEqual({})
  })
  it('기준 배율: 기본 50 · 브라우저 ?? 계정, 기기 종류끼리 따로', () => {
    expect(layered({}, {})).toMatchObject({ baseZoomPc: 50, baseZoomTouch: 50 })
    expect(layered({}, { baseZoomPc: 75 })).toMatchObject({ baseZoomPc: 75, baseZoomTouch: 50 })
    expect(layered({ baseZoomPc: 30 }, { baseZoomPc: 75, baseZoomTouch: 90 })).toMatchObject({ baseZoomPc: 30, baseZoomTouch: 90 })
  })
})

import { describe, expect, it } from 'vitest'
import { isLowerMouseSet } from './util/mouseKeep'

// 시험-F3-1(쉬었다가 끌면 드래그가 안 됨): 낮은 마우스 방식 켜기만 xterm에 안 넘긴다
describe('isLowerMouseSet', () => {
  it('지금이 any면 1000·1002 켜기는 낮은 방식', () => {
    expect(isLowerMouseSet('any', [1000])).toBe(true)
    expect(isLowerMouseSet('any', [1002])).toBe(true)
    expect(isLowerMouseSet('any', [9])).toBe(true)
    expect(isLowerMouseSet('any', [1000, 1002])).toBe(true)
  })
  it('같은 방식·높은 방식 켜기는 넘긴다', () => {
    expect(isLowerMouseSet('any', [1003])).toBe(false)
    expect(isLowerMouseSet('drag', [1002])).toBe(false)
    expect(isLowerMouseSet('drag', [1003])).toBe(false)
    expect(isLowerMouseSet('vt200', [1002])).toBe(false)
  })
  it('지금이 drag면 1000만 낮은 방식', () => {
    expect(isLowerMouseSet('drag', [1000])).toBe(true)
    expect(isLowerMouseSet('drag', [1000, 1003])).toBe(false)
  })
  it('마우스 방식이 꺼져 있으면 아무것도 안 막는다', () => {
    expect(isLowerMouseSet('none', [1000])).toBe(false)
    expect(isLowerMouseSet('none', [9])).toBe(false)
  })
  it('다른 인자가 섞이면 넘긴다(통째로 버리면 그 인자도 사라짐)', () => {
    expect(isLowerMouseSet('any', [1000, 1006])).toBe(false)
    expect(isLowerMouseSet('any', [2004])).toBe(false)
    expect(isLowerMouseSet('any', [1006])).toBe(false)
    expect(isLowerMouseSet('any', [])).toBe(false)
    expect(isLowerMouseSet('any', [[1000]])).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { dropsKbFocus } from './kbFocus'

describe('dropsKbFocus', () => {
  it('키보드가 닫힌 채 터치 + 포커스가 터미널 = 풂', () => expect(dropsKbFocus('touch', false, true)).toBe(true))
  it('키보드가 열려 있으면 지킴', () => expect(dropsKbFocus('touch', true, true)).toBe(false))
  it('마우스·펜은 그대로', () => {
    expect(dropsKbFocus('mouse', false, true)).toBe(false)
    expect(dropsKbFocus('pen', false, true)).toBe(false)
  })
  it('포커스가 터미널 밖이면 그대로', () => expect(dropsKbFocus('touch', false, false)).toBe(false))
})

import { describe, expect, it } from 'vitest'
import { edgePush, PUSH_EDGE, PUSH_SPEED } from './edgePush'

const R = { left: 0, top: 0, right: 400, bottom: 300 }
describe('edgePush (가장자리 카메라 밀기)', () => {
  it('가운데 = 0', () => expect(edgePush({ x: 200, y: 150 }, R)).toEqual({ x: 0, y: 0 }))
  it('왼쪽 가장자리 = 오른쪽으로(+), 깊을수록 빠름', () => {
    const a = edgePush({ x: PUSH_EDGE - 7, y: 150 }, R).x, b = edgePush({ x: 0, y: 150 }, R).x
    expect(a).toBeGreaterThan(0)
    expect(b).toBeGreaterThan(a)
    expect(b).toBe(PUSH_SPEED / 1)
  })
  it('밖 = 최대, 아래·오른쪽 = 음수', () => {
    expect(edgePush({ x: 999, y: 999 }, R)).toEqual({ x: -PUSH_SPEED, y: -PUSH_SPEED })
    expect(edgePush({ x: -50, y: -50 }, R)).toEqual({ x: PUSH_SPEED, y: PUSH_SPEED })
  })
})

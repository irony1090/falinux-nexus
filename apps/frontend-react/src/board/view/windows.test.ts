import { describe, expect, it } from 'vitest'
import { depthOf, withKids, type Win } from './useWindows'

const W = (key: string, parent?: string, t = 'peek'): Win<{ t: string }> => ({ key, rect: { x: 0, y: 0, w: 1, h: 1, u: 1 }, z: 0, shake: 0, data: { t }, ...(parent && { parent: { key: parent } }) })
// a(본 탁자) -> b -> c, s(설정 = 프로세스) -> d -> e
const wins = [W('a'), W('b', 'a'), W('c', 'b'), W('s', undefined, 'settings'), W('d', 's'), W('e', 'd'), W('x', 'gone')]

describe('창 부모 관계(GP-1)', () => {
  it('withKids: 닫는 창의 자손까지(GP-D2)', () => {
    expect([...withKids(wins, new Set(['a']))].sort()).toEqual(['a', 'b', 'c'])
    expect([...withKids(wins, new Set(['b', 's']))].sort()).toEqual(['b', 'c', 'd', 'e', 's'])
    expect([...withKids(wins, new Set(['c']))]).toEqual(['c'])
  })
  it('depthOf: 부모 수, 프로세스 부모는 안 셈, 끊긴 부모 = 0(GP-D6)', () => {
    const counts = (w: Win<{ t: string }>) => w.data.t !== 'settings'
    expect(['a', 'b', 'c'].map((k) => depthOf(wins, k, counts))).toEqual([0, 1, 2])
    expect(['s', 'd', 'e'].map((k) => depthOf(wins, k, counts))).toEqual([0, 0, 1])
    expect(depthOf(wins, 'x', counts)).toBe(0)
  })
})

import { describe, expect, it } from 'vitest'
import { edgeCell, edgeSlotAt, type EdgeSlot } from './edgeSnap'

const V = { w: 1400, h: 900 }, NO = { w: 0, h: 0 }, MAX = 9999
const at = (x: number, y: number) => edgeSlotAt({ x, y }, V)

describe('edgeSlotAt', () => {
  it('각 변의 양 끝 1/4 = 귀, 가운데 = 1/2', () => {
    expect([at(10, 100), at(10, 450), at(10, 800)]).toEqual(['tl', 'l', 'bl'])
    expect([at(1390, 100), at(1390, 450), at(1390, 800)]).toEqual(['tr', 'r', 'br'])
    expect([at(100, 10), at(700, 10), at(1300, 10)]).toEqual(['tl', 't', 'tr'])
    expect([at(100, 890), at(700, 890), at(1300, 890)]).toEqual(['bl', 'b', 'br'])
  })
  it('띠 폭 64', () => expect([at(63, 450), at(65, 450), at(1337, 450), at(1335, 450)]).toEqual(['l', null, 'r', null]))
  it('한가운데 점만 c', () => expect([at(700, 430), at(730, 430), at(740, 430)]).toEqual(['c', 'c', null]))
})

describe('edgeCell', () => {
  const box = (k: EdgeSlot, min = NO, max = MAX, s = 1) => edgeCell(k, V, s, min, max)
  it('네 귀·반쪽이 화면 끝(옆·위 0, 아래 32)에 붙고 칸 사이만 8', () => {
    expect(box('tl')).toEqual({ x: 0, y: 0, w: 696, h: 430 })
    expect(box('br')).toEqual({ x: 704, y: 438, w: 696, h: 430 })
    expect(box('l')).toEqual({ x: 0, y: 0, w: 696, h: 868 })
    expect(box('r')).toEqual({ x: 704, y: 0, w: 696, h: 868 })
    expect(box('t')).toEqual({ x: 0, y: 0, w: 1400, h: 430 })
    expect(box('b')).toEqual({ x: 0, y: 438, w: 1400, h: 430 })
    expect(box('c')).toEqual({ x: 352, y: 219, w: 696, h: 430 })
  })
  it('칸 사이 = 탁자 기준 8(배율 0.5면 화면 4)', () => {
    expect(box('tl', NO, MAX, 0.5)).toEqual({ x: 0, y: 0, w: 698, h: 432 })
    expect(box('br', NO, MAX, 0.5)).toEqual({ x: 702, y: 436, w: 698, h: 432 })
  })
  it('최소보다 좁으면 최소 크기로 그 칸의 벽에 붙음', () => {
    expect(box('br', { w: 800, h: 500 })).toEqual({ x: 600, y: 368, w: 800, h: 500 })
    expect(box('tl', { w: 800, h: 500 })).toEqual({ x: 0, y: 0, w: 800, h: 500 })
    expect(box('c', { w: 800, h: 500 })).toMatchObject({ x: 300, y: 184 })
  })
  it('서버 최대를 넘지 않음', () => expect(box('t', NO, 1000)).toMatchObject({ x: 200, w: 1000 }))
})

import { describe, expect, it } from 'vitest'
import { dirOf, tagAt } from './sizeTag'

const VIEW = { w: 1000, h: 800 }, TAG = { w: 80, h: 20 }, R = { x: 100, y: 100, w: 200, h: 100 }

describe('sizeTag', () => {
  it('잡은 꼭짓점 바깥', () => {
    expect(tagAt(R, dirOf('se'), TAG, VIEW)).toEqual({ x: 308, y: 208 })
    expect(tagAt(R, dirOf('nw'), TAG, VIEW)).toEqual({ x: 12, y: 72 })
  })
  it('변 = 그 변 바깥 가운데', () => {
    expect(tagAt(R, dirOf('e'), TAG, VIEW)).toEqual({ x: 308, y: 140 })
    expect(tagAt(R, dirOf('n'), TAG, VIEW)).toEqual({ x: 160, y: 72 })
  })
  it('구역 손잡이 이름도 같은 방향', () => {
    expect(dirOf('br')).toEqual(dirOf('se'))
    expect(dirOf('t')).toEqual(dirOf('n'))
    expect(dirOf('l')).toEqual(dirOf('w'))
  })
  it('화면 밖이면 안쪽으로(아래 inset 포함)', () => {
    const r = { x: 900, y: 700, w: 100, h: 100 }
    expect(tagAt(r, dirOf('se'), TAG, VIEW, { top: 0, right: 0, bottom: 40, left: 0 })).toEqual({ x: 920, y: 740 })
    expect(tagAt({ x: -50, y: -50, w: 100, h: 100 }, dirOf('nw'), TAG, VIEW)).toEqual({ x: 0, y: 0 })
  })
})

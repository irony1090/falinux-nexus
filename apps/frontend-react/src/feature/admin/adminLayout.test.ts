import { describe, expect, it } from 'vitest'
import { PLACE_GAP } from '@/feature/desk/place'
import { FOLD_H, LIST_GAP, pushBelow, resetLayout, sameLayout, withLists } from './adminLayout'
import type { AdminCard } from './adminUrl'

const LISTS = ['list', 'ldev', 'lpage']
const size = (k: string) => (k.startsWith('l') ? { w: 416, h: 640 } : { w: 400, h: 300 })
const card = (key: string, x: number, y: number, more: Partial<AdminCard> = {}): AdminCard => ({ key, x, y, ...size(key), parent: null, ...more })

describe('withLists(처음 배치)', () => {
  it('첫 목록만 펼치고 나머지는 접어서 LIST_GAP 간격으로 쌓음', () => {
    const cs = withLists([], LISTS, size)
    expect(cs.map((c) => [c.key, c.x, c.y, !!c.folded])).toEqual([
      ['list', 0, 0, false],
      ['ldev', 0, 640 + LIST_GAP, true],
      ['lpage', 0, 640 + LIST_GAP + FOLD_H + LIST_GAP, true],
    ])
  })
})

describe('pushBelow(펼칠 때 아래 카드 밀기)', () => {
  it('펼쳐서 겹친 아래 카드를 사슬로 밀고, 겹치지 않는 카드는 그대로', () => {
    const cs = [card('list', 0, 0, { folded: true }), card('ldev', 0, FOLD_H + LIST_GAP, { folded: true }), card('lpage', 0, 2 * (FOLD_H + LIST_GAP), { folded: true }), card('u1', 600, 100)]
    const open = cs.map((c) => (c.key === 'list' ? { ...c, folded: undefined } : c))
    const out = pushBelow(open, 'list')
    expect(out.find((c) => c.key === 'ldev')!.y).toBe(640 + LIST_GAP)
    expect(out.find((c) => c.key === 'lpage')!.y).toBe(640 + LIST_GAP + FOLD_H + LIST_GAP)
    expect(out.find((c) => c.key === 'u1')!.y).toBe(100)
  })
  it('겹친 게 없으면 같은 배열', () => {
    const cs = withLists([], LISTS, size)
    expect(pushBelow(cs, 'list')).toBe(cs)
  })
})

describe('resetLayout(AR 자리 되돌리기)', () => {
  it('목록 = 같은 x 세로 쌓기(접힘 유지·처음 크기), 나머지 = 연 곳 옆, 순서 그대로', () => {
    const cs = [card('u1', 900, 900, { parent: 'list', w: 700 }), card('list', 50, 80, { h: 500 }), card('ldev', 300, 2000, { folded: true }), card('lpage', -40, 10, { folded: true })]
    const out = resetLayout(cs, LISTS, size)
    expect(out.map((c) => c.key)).toEqual(['u1', 'list', 'ldev', 'lpage'])
    expect(out.find((c) => c.key === 'list')).toMatchObject({ x: 0, y: 0, h: 640 })
    expect(out.find((c) => c.key === 'ldev')).toMatchObject({ x: 0, y: 640 + LIST_GAP, folded: true })
    expect(out.find((c) => c.key === 'lpage')).toMatchObject({ x: 0, y: 640 + LIST_GAP + FOLD_H + LIST_GAP })
    expect(out.find((c) => c.key === 'u1')).toMatchObject({ x: 416 + PLACE_GAP, y: 0, w: 400 })
  })
  it('자식은 연 곳 옆, 연 곳이 없으면 첫 목록 옆 · 되돌린 뒤 다시 되돌리면 같음', () => {
    const cs = [card('list', 0, 0), card('u1', 5, 5, { parent: 'list' }), card('u2', 9, 9, { parent: 'u1' }), card('u3', 7, 7, { parent: 'gone' })]
    const out = resetLayout(cs, LISTS, size)
    expect(out.find((c) => c.key === 'u2')!.x).toBe(416 + PLACE_GAP + 400 + PLACE_GAP)
    expect(out.find((c) => c.key === 'u3')!.x).toBeLessThan(416 + PLACE_GAP + 400 + PLACE_GAP)
    expect(sameLayout(out, resetLayout(out, LISTS, size))).toBe(true)
    expect(sameLayout(cs, out)).toBe(false)
  })
  it('처음 배치 = 되돌린 배치(메뉴 흐림)', () => {
    const cs = withLists([], LISTS, size)
    expect(sameLayout(cs, resetLayout(cs, LISTS, size))).toBe(true)
  })
})

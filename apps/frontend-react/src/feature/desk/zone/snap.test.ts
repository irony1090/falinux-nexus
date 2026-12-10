import { expect, it } from 'vitest'
import { clampSplit, pushIn, slotDir, slotIn, slotRect, slotsFit, snapSlotAt, zonesClash, type Snapped, type Split } from './snap'

// 서버 internal/supervisor/board/snap_test.go와 같은 값 — 두 쪽 식이 어긋나면 여기서 걸린다
const zone = { x: 100, y: 200, w: 800, h: 600 }
// cols·rows: 그 방향의 경계선 셋만 준 나눔(다른 방향은 반반)
const cols = (x: number, yl: number, yr: number): Split => ({ dir: 'col', x, yl, yr, y: 0.5, xt: 0.5, xb: 0.5 })
const rows = (y: number, xt: number, xb: number): Split => ({ dir: 'row', x: 0.5, yl: 0.5, yr: 0.5, y, xt, xb })
const half = cols(0.5, 0.5, 0.5)
const term = { w: 320, h: 200 }

it('slotRect: 칸 자리(서버와 같은 값)', () => {
  expect(slotRect(zone, half, 'full')).toEqual({ x: 108, y: 208, w: 784, h: 584 })
  expect(slotRect(zone, half, 'l')).toEqual({ x: 108, y: 208, w: 388, h: 584 })
  expect(slotRect(zone, half, 'r')).toEqual({ x: 504, y: 208, w: 388, h: 584 })
  expect(slotRect(zone, half, 'tl')).toEqual({ x: 108, y: 208, w: 388, h: 288 })
  expect(slotRect(zone, half, 'bl')).toEqual({ x: 108, y: 504, w: 388, h: 288 })
  expect(slotRect(zone, half, 'br')).toEqual({ x: 504, y: 504, w: 388, h: 288 })
  expect(slotRect(zone, cols(0.25, 0.75, 0.5), 'tl')).toEqual({ x: 108, y: 208, w: 188, h: 438 })
  expect(slotRect(zone, cols(0.25, 0.75, 0.5), 'br')).toEqual({ x: 304, y: 504, w: 588, h: 288 })
})

it('clampSplit: 범위 안이면 그대로, 밖이면 범위 끝, 안 들어가면 null', () => {
  const z = { x: 0, y: 0, w: 800, h: 600 }
  const both: Snapped[] = [{ slot: 'l', min: term }, { slot: 'r', min: term }]
  expect(clampSplit(z, half, both)).toEqual(half)
  const left = clampSplit(z, cols(0.2, 0.5, 0.5), [{ slot: 'l', min: term }])!
  expect(Math.round(800 * left.x)).toBe(332)
  expect(slotRect(z, left, 'l').w).toBe(320)
  const none = clampSplit(z, cols(0.01, 0.99, 0.5), [])!
  expect(Math.round(800 * none.x)).toBe(132)
  expect(Math.round(600 * none.yl)).toBe(498)
  const col = clampSplit(z, cols(0.5, 0.2, 0.2), [{ slot: 'tl', min: term }])!
  expect(slotRect(z, col, 'tl').h).toBe(200)
  expect(col.yr).toBe(0.2)
  expect(clampSplit({ x: 0, y: 0, w: 600, h: 600 }, half, both)).toBeNull()
  expect(clampSplit({ x: 0, y: 0, w: 800, h: 200 }, half, [{ slot: 'l', min: term }])).toBeNull()
  expect(slotsFit({ x: 0, y: 0, w: 600, h: 600 }, half, [{ slot: 'l', min: term }])).toBe(false)
})

// 위아래 먼저 나눔(FL-1(칸 구조 확장)) — 서버 TestSlotRectRow·TestSplitClampRow와 같은 값
it('slotRect: 위아래로 나눈 구역', () => {
  const h = rows(0.5, 0.5, 0.5)
  expect(slotRect(zone, h, 'full')).toEqual({ x: 108, y: 208, w: 784, h: 584 })
  expect(slotRect(zone, h, 't')).toEqual({ x: 108, y: 208, w: 784, h: 288 })
  expect(slotRect(zone, h, 'b')).toEqual({ x: 108, y: 504, w: 784, h: 288 })
  expect(slotRect(zone, h, 'tl')).toEqual({ x: 108, y: 208, w: 388, h: 288 })
  expect(slotRect(zone, h, 'tr')).toEqual({ x: 504, y: 208, w: 388, h: 288 })
  expect(slotRect(zone, h, 'bl')).toEqual({ x: 108, y: 504, w: 388, h: 288 })
  expect(slotRect(zone, h, 'br')).toEqual({ x: 504, y: 504, w: 388, h: 288 })
  expect(slotRect(zone, rows(0.25, 0.5, 0.5), 't')).toEqual({ x: 108, y: 208, w: 784, h: 138 })
  expect(slotRect(zone, rows(0.25, 0.75, 0.5), 'tr')).toEqual({ x: 704, y: 208, w: 188, h: 138 })
  expect(slotRect(zone, rows(0.25, 0.75, 0.5), 'bl')).toEqual({ x: 108, y: 354, w: 388, h: 438 })
  expect(slotRect(zone, h, 'l')).toEqual({ x: 108, y: 208, w: 784, h: 584 }) // 그 방향에 없는 칸 = 꽉
})

it('clampSplit: 위아래로 나눈 구역', () => {
  const z = { x: 0, y: 0, w: 800, h: 600 }
  const top = clampSplit(z, rows(0.1, 0.5, 0.5), [{ slot: 't', min: term }])!
  expect(Math.round(600 * top.y)).toBe(212)
  expect(slotRect(z, top, 't').h).toBe(200)
  expect(top.x).toBe(0.5)
  const row = clampSplit(z, rows(0.5, 0.2, 0.2), [{ slot: 'tl', min: term }])!
  expect(slotRect(z, row, 'tl').w).toBe(320)
  expect(row.xb).toBe(0.2)
  expect(clampSplit({ x: 0, y: 0, w: 800, h: 400 }, rows(0.5, 0.5, 0.5), [{ slot: 't', min: term }, { slot: 'b', min: term }])).toBeNull()
  expect(clampSplit({ x: 0, y: 0, w: 320, h: 600 }, rows(0.5, 0.5, 0.5), [{ slot: 't', min: term }])).toBeNull()
})

it('slotDir·slotIn: 반 칸은 제 방향에서만', () => {
  expect([slotDir('l'), slotDir('r'), slotDir('t'), slotDir('b'), slotDir('full'), slotDir('tl')]).toEqual(['col', 'col', 'row', 'row', null, null])
  expect([slotIn('col', 't'), slotIn('row', 'l'), slotIn('row', 'tl'), slotIn('col', 'full')]).toEqual([false, false, true, true])
})

it('pushIn: 크기 그대로 안으로, 줄인 쪽으로 안 들어가면 null', () => {
  const old = { x: 0, y: 0, w: 800, h: 600 }
  expect(pushIn({ x: 600, y: 100, w: 150, h: 100 }, old, { x: 0, y: 0, w: 500, h: 600 })).toEqual({ x: 342, y: 100, w: 150, h: 100 })
  expect(pushIn({ x: 0, y: 0, w: 150, h: 100 }, old, { x: 0, y: 0, w: 500, h: 600 })).toEqual({ x: 8, y: 8, w: 150, h: 100 })
  expect(pushIn({ x: 100, y: 100, w: 500, h: 100 }, old, { x: 0, y: 0, w: 500, h: 600 })).toBeNull()
  expect(pushIn({ x: 100, y: 100, w: 484, h: 100 }, old, { x: 0, y: 0, w: 500, h: 600 })).toEqual({ x: 8, y: 100, w: 484, h: 100 })
  expect(pushIn({ x: -200, y: 100, w: 900, h: 100 }, old, { x: 0, y: 0, w: 900, h: 500 })).toEqual({ x: -200, y: 100, w: 900, h: 100 })
  expect(pushIn({ x: 100, y: 100, w: 150, h: 590 }, old, { x: 0, y: 0, w: 800, h: 500 })).toBeNull()
  expect(pushIn({ x: 100, y: 100, w: 150, h: 100 }, old, { x: 300, y: 200, w: 500, h: 400 })).toEqual({ x: 308, y: 208, w: 150, h: 100 })
})

it('zonesClash: 라벨 띠(위 40)까지 구역 자리', () => {
  const a = { x: 0, y: 0, w: 400, h: 400 }
  const cases: [number, number, boolean][] = [[400, 0, false], [0, 400, true], [0, 440, false], [0, -400, true], [0, -440, false], [100, 100, true]]
  for (const [x, y, want] of cases) {
    expect(zonesClash(a, { x, y, w: 400, h: 400 })).toBe(want)
    expect(zonesClash({ x, y, w: 400, h: 400 }, a)).toBe(want)
  }
})

it('snapSlotAt: 벽·귀', () => {
  const z = { x: 0, y: 0, w: 800, h: 600 }
  expect(snapSlotAt(z, { x: 10, y: 300 }, 1)).toBe('l')
  expect(snapSlotAt(z, { x: 10, y: 100 }, 1)).toBe('tl')
  expect(snapSlotAt(z, { x: 790, y: 500 }, 1)).toBe('br')
  expect(snapSlotAt(z, { x: 400, y: 10 }, 1)).toBe('t') // FL-Q12: 위 가운데 = 위 1/2(꽉은 더 머물러서)
  expect(snapSlotAt(z, { x: 100, y: 10 }, 1)).toBe('tl')
  expect(snapSlotAt(z, { x: 400, y: 590 }, 1)).toBe('b') // FL-Q12: 아래 가운데 = 아래 1/2
  expect(snapSlotAt(z, { x: 700, y: 590 }, 1)).toBe('br')
  expect(snapSlotAt(z, { x: 400, y: 300 }, 1)).toBeNull()
  expect(snapSlotAt(z, { x: 60, y: 300 }, 0.5)).toBe('l') // 축소하면 화면 36px = 보드 72
  expect(snapSlotAt(z, { x: -5, y: 300 }, 1)).toBeNull()
})

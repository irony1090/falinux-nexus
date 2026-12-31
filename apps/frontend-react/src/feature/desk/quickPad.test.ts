import { describe, expect, it } from 'vitest'
import { PAD_NAV, PAD_SIZE, centerOf, clampCenter, defaultCenter, pressEnd, pressMove, pressStart, toAt } from './quickPad'
import { PILL_BAND } from './zone/zoneCam'

describe('간이 이동 단추 누름 판정', () => {
  it('안 움직이고 0.4초 전에 뗌 = tap', () => expect(pressEnd(pressStart(10, 10))).toBe('tap'))
  it('0.4초 채움 = quick', () => expect(pressEnd({ ...pressStart(10, 10), held: true })).toBe('quick'))
  it('16px까지는 끌기 아님', () => expect(pressMove(pressStart(0, 0), 16, 0).drag).toBe(false))
  it('16px 넘으면 0.4초 전이라도 끌기 = place', () => expect(pressEnd(pressMove(pressStart(0, 0), 12, 12))).toBe('place'))
  it('한 번 끌기면 되돌아와도 끌기', () => expect(pressMove(pressMove(pressStart(0, 0), 30, 0), 0, 0).drag).toBe(true))
})

describe('십자키 자리', () => {
  const W = 390, H = 800, half = PAD_SIZE / 2
  it('기본 자리 = 가운데, 아래 알약 띠 바로 위', () => {
    const c = defaultCenter(W, H)
    expect(c.x).toBe(W / 2)
    expect(c.y + half).toBeLessThanOrEqual(H - PILL_BAND)
    expect(H - PILL_BAND - (c.y + half)).toBeLessThan(10)
  })
  it('화면 밖 점은 십자키 전체가 보이게 당김', () => {
    const c = clampCenter({ x: -50, y: 2000 }, W, H)
    expect(c.x - half).toBeGreaterThanOrEqual(0)
    expect(c.y + half).toBeLessThanOrEqual(H - PILL_BAND)
  })
  it('비율로 저장 -> 같은 크기면 같은 자리', () => {
    const p = { x: 120, y: 300 }
    expect(centerOf(toAt(p, W, H), W, H)).toEqual(p)
  })
  it('창이 줄면 저장 자리도 안으로', () => {
    const c = centerOf({ fx: 0.98, fy: 0.98 }, 300, 400)
    expect(c.x + half).toBeLessThanOrEqual(300)
    expect(c.y + half).toBeLessThanOrEqual(400 - PILL_BAND)
  })
  it('이전·앞으로 줄이 있으면 그만큼 더 위로', () => expect(defaultCenter(W, H).y - defaultCenter(W, H, PAD_NAV).y).toBe(PAD_NAV))
  it('저장 없음 = 기본 자리', () => expect(centerOf(null, W, H)).toEqual(defaultCenter(W, H)))
})

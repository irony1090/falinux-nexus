import { describe, expect, it } from 'vitest'
import { isSpotKey, spotCam, spotLetter, spotStore, toSpot } from './camSpots'

const key = (code: string, m: Partial<KeyboardEvent> = {}) => ({ code, ctrlKey: true, altKey: true, shiftKey: false, metaKey: false, ...m }) as KeyboardEvent

describe('camSpots(화면 글자 등록)', () => {
  it('글자 = e.code KeyA~KeyZ만', () => {
    expect(spotLetter('KeyA')).toBe('A')
    expect(spotLetter('KeyZ')).toBe('Z')
    expect(spotLetter('Digit1')).toBeUndefined()
    expect(spotLetter('ArrowLeft')).toBeUndefined()
  })

  it('저장한 화면으로 돌아가면 가운데 지점·배율이 같음', () => {
    const k = { s: 0.5, tx: -100, ty: 40 }
    const v = { x: 200, y: -80, w: 2560, h: 1600 } // 화면 1280x800 / 0.5
    const p = toSpot(k, v, 1)
    expect(p).toMatchObject({ x: 1480, y: 720, s: 0.5 })
    expect(spotCam(p, 1280, 800)).toEqual(k)
  })

  it('창 크기가 달라도 가운데 지점·배율은 같음', () => {
    const p = { x: 1000, y: 500, s: 1.25, t: 1 }
    const c = spotCam(p, 1024, 700)
    expect(c.s).toBe(1.25)
    expect((512 - c.tx) / c.s).toBeCloseTo(1000)
    expect((350 - c.ty) / c.s).toBeCloseTo(500)
  })

  it('배율은 탁자 범위(0.2~2.5) 안으로', () => {
    expect(spotCam({ x: 0, y: 0, s: 9, t: 1 }, 100, 100).s).toBe(2.5)
    expect(spotCam({ x: 0, y: 0, s: 0.01, t: 1 }, 100, 100).s).toBe(0.2)
  })

  it('터미널이 넘기는 키 = 등록된 글자의 Ctrl+Alt+글자만', () => {
    spotStore.set({ hash: 'h', spots: { A: { x: 0, y: 0, s: 1, t: 1 } }, reg: false })
    expect(isSpotKey(key('KeyA'))).toBe(true)
    expect(isSpotKey(key('KeyB'))).toBe(false)
    expect(isSpotKey(key('KeyA', { shiftKey: true }))).toBe(false)
    expect(isSpotKey(key('KeyA', { altKey: false }))).toBe(false)
    spotStore.set({ hash: null, spots: {}, reg: false })
    expect(isSpotKey(key('KeyA'))).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { CAM_PAD_BOTTOM } from './deskSpace'
import { fitCam } from './zone/zoneCam'
import { HALF, spotSlotRect } from './spotSlots'
import { spotAreaRect, spotCam, spotInDir, spotLetter, spotRect, toSpot } from './camSpots'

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

  it('위치 영역 크기는 저장된 배율 그대로(한도 125%보다 크게 등록한 옛 영역 유지, Q-ZM1b)', () => {
    expect(spotAreaRect({ x: 1000, y: 500, s: 2, t: 1 }, 1280, 800)).toEqual({ x: 680, y: 300, w: 640, h: 400 })
    expect(spotRect({ x: 1000, y: 500, s: 2, t: 1 }, 1280, 800)).toEqual({ x: 488, y: 180, w: 1024, h: 640 }) // 지도 상자 = 이동했을 때 보이는 화면
    expect(spotAreaRect({ x: 0, y: 0, s: 1, t: 1 }, 1000, 600)).toEqual(spotRect({ x: 0, y: 0, s: 1, t: 1 }, 1000, 600))
  })

  it('아래 띠(pad)를 뺀 영역: 세로로 꽉 찬 카드도 두 번 눌러 맞춤이 등록한 배율 그대로, pad 없는 옛 위치는 화면 전체', () => {
    for (const s of [0.5, 0.9, 1, 1.25]) for (const slot of ['l', 'r', 'full'] as const) {
      const p = { x: 1000, y: 500, s, t: 1, pad: CAM_PAD_BOTTOM }
      expect(fitCam(spotSlotRect(spotAreaRect(p, 1280, 800), HALF, slot), 1280, 800, 0, s).s).toBe(s)
    }
    expect(spotAreaRect({ x: 1000, y: 500, s: 1, t: 1, pad: 32 }, 1280, 800)).toEqual({ x: 360, y: 100, w: 1280, h: 768 })
    expect(spotAreaRect({ x: 1000, y: 500, s: 1, t: 1 }, 1280, 800).h).toBe(800)
  })

  it('배율은 탁자 범위(0.2~1.25, DESK_ZOOM) 안으로', () => {
    expect(spotCam({ x: 0, y: 0, s: 9, t: 1 }, 100, 100).s).toBe(1.25)
    expect(spotCam({ x: 0, y: 0, s: 0.01, t: 1 }, 100, 100).s).toBe(0.2)
  })

  it('화살표 방향 이동(AQ2): ±45도 안에서 along + cross x 2 가 가장 작은 곳', () => {
    const p = (x: number, y: number) => ({ x, y, s: 1, t: 1 })
    const spots = { A: p(1000, 0), B: p(0, -500), C: p(300, 400), D: p(400, 100), E: p(10, 0) }
    const o = { x: 0, y: 0 }
    expect(spotInDir(spots, o, 'right')).toBe('D') // 400 + 200 < A 1000, C는 45도 밖, E는 20 미만
    expect(spotInDir(spots, o, 'up')).toBe('B')
    expect(spotInDir(spots, o, 'down')).toBe('C') // 400 + 600
    expect(spotInDir(spots, o, 'left')).toBeUndefined()
  })
})

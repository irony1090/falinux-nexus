import { describe, expect, it } from 'vitest'
import { edgeLines } from '@/board/core/edgeDetent'
import { CAM_PAD_BOTTOM } from '../deskSpace'
import { fitCam } from './zoneCam'

// ED(카드 끝 걸림): 카드 맞춤 자리와 걸리는 선이 어긋나면 맞춤 직후 조금만 밀어도 또 걸림
describe('카드 맞춤 자리 = 꽉 찬 축의 두 선', () => {
  const vp = { w: 1000, h: 832 }
  it('넓은 카드 = 가로', () => {
    const r = { x: 100, y: 50, w: 500, h: 200 }, k = fitCam(r, vp.w, vp.h, 0, Infinity), x = edgeLines(k, r, vp, CAM_PAD_BOTTOM).x!
    expect(x[0]).toBeCloseTo(k.tx)
    expect(x[1]).toBeCloseTo(k.tx)
  })
  it('긴 카드 = 세로', () => {
    const r = { x: 0, y: 0, w: 100, h: 400 }, k = fitCam(r, vp.w, vp.h, 0, Infinity), y = edgeLines(k, r, vp, CAM_PAD_BOTTOM).y!
    expect(y[0]).toBeCloseTo(k.ty)
    expect(y[1]).toBeCloseTo(k.ty)
  })
})

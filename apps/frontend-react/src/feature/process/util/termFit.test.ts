import { describe, expect, it } from 'vitest'
import { domHeight, domWidth, fitCells, type FitInput } from './termFit'

// Cousine 14px 실측(12-11 lt-cols): 글자 폭 8.402, 칸 높이 16 / 상자 710 - 스크롤 막대 14 = 696
const base: FitInput = { boxW: 696, boxH: 400, charW: 8.40234375, charH: 16, dpr: 1, lineHeight: 1, letterSpacing: 0 }
const webglCols = (i: FitInput) => Math.floor(i.boxW / (Math.floor(i.charW * i.dpr) / i.dpr)) // WebGL 렌더러 칸 폭으로 셌을 때

describe('fitCells(W-D2 칸 수는 DOM 칸 폭으로)', () => {
  it('상자 710px = 82칸(WebGL 칸 폭으로 세면 87)', () => {
    expect(fitCells(base)).toEqual({ cols: 82, rows: 25 })
    expect(webglCols(base)).toBe(87)
  })
  it('기기 배율이 달라도 칸 수가 같다', () => {
    for (const dpr of [1, 1.25, 1.5, 2, 2.625, 3]) expect(fitCells({ ...base, dpr })?.cols, `dpr ${dpr}`).toBe(82)
  })
  it('DOM으로 그린 화면이 상자를 안 넘는 가장 큰 칸 수·줄 수', () => {
    for (const dpr of [1, 1.5, 2.625])
      for (let boxW = 40; boxW < 1500; boxW += 7.3) { // 40 = 최소 2칸·1줄이 들어가는 크기부터
        const i = { ...base, dpr, boxW, boxH: boxW / 2 }, f = fitCells(i)!
        expect(domWidth(i, f.cols), `폭 ${boxW}`).toBeLessThanOrEqual(boxW)
        expect(domWidth(i, f.cols + 1), `폭 ${boxW}`).toBeGreaterThan(boxW)
        expect(domHeight(i, f.rows)).toBeLessThanOrEqual(i.boxH)
        expect(domHeight(i, f.rows + 1)).toBeGreaterThan(i.boxH)
      }
  })
  it('화면 크기 = DOM 렌더러 식', () => {
    expect(domWidth(base, 82)).toBe(689)
    expect(domHeight(base, 25)).toBe(400)
    expect(domHeight({ ...base, dpr: 1.5, charH: 15.5, lineHeight: 1.2 }, 10)).toBe(Math.round((Math.floor(24 * 1.2) * 10) / 1.5))
  })
  it('잴 수 없으면 undefined, 아주 좁으면 최소 2칸·1줄', () => {
    expect(fitCells({ ...base, charW: 0 })).toBeUndefined()
    expect(fitCells({ ...base, charH: 0 })).toBeUndefined()
    expect(fitCells({ ...base, boxW: NaN })).toBeUndefined()
    expect(fitCells({ ...base, boxW: 5, boxH: 3 })).toEqual({ cols: 2, rows: 1 })
  })
})

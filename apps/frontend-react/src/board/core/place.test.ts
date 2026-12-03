import { describe, expect, it } from 'vitest'
import { clampInto, placeBeside, placeImage, revealShift, winStartInset } from './place'

const view = { x: 0, y: 0, w: 1000, h: 600 }

describe('GT1 창 자리', () => {
  it('오른쪽에 자리가 있으면 오른쪽, 위쪽 맞춤', () => {
    expect(placeBeside({ x: 100, y: 100, w: 200, h: 100 }, { w: 300, h: 200 }, view, 16)).toEqual({ x: 316, y: 100 })
  })
  it('오른쪽이 모자라면 왼쪽', () => {
    expect(placeBeside({ x: 700, y: 100, w: 200, h: 100 }, { w: 300, h: 200 }, view, 16)).toEqual({ x: 384, y: 100 })
  })
  it('양옆이 다 모자라면 아래', () => {
    expect(placeBeside({ x: 300, y: 50, w: 400, h: 100 }, { w: 400, h: 200 }, view, 16)).toEqual({ x: 300, y: 166 })
  })
  it('어디도 안 들어가면 오른쪽 자리를 화면 안으로', () => {
    expect(placeBeside({ x: 0, y: 0, w: 1000, h: 600 }, { w: 300, h: 200 }, view, 16)).toEqual({ x: 700, y: 0 })
  })
  it('clampInto: 큰 사각형은 왼쪽 위 맞춤', () => {
    expect(clampInto({ x: -50, y: 900, w: 2000, h: 100 }, view)).toEqual({ x: 0, y: 500 })
  })
  it('revealShift: 보이면 0, 아래로 넘치면 넘친 만큼', () => {
    expect(revealShift({ x: 10, y: 10, w: 100, h: 100 }, view)).toEqual({ x: 0, y: 0 })
    expect(revealShift({ x: 10, y: 550, w: 100, h: 100 }, view)).toEqual({ x: 0, y: 50 })
  })
})

describe('IC-Q3 이미지 카드 자리', () => {
  const parent = { x: 0, y: 0, w: 200, h: 100 }, size = { w: 300, h: 150 }
  it('오른쪽이 비면 오른쪽, 위쪽 맞춤', () => {
    expect(placeImage(parent, size, [], [], 16)).toEqual({ x: 216, y: 0 })
  })
  it('같은 부모에서 연 창이 있으면 그 아래로 쌓음', () => {
    expect(placeImage(parent, size, [], [{ x: 216, y: 0, w: 300, h: 150 }], 16)).toEqual({ x: 216, y: 166 })
  })
  it('오른쪽에 이어진 카드가 있으면 왼쪽', () => {
    expect(placeImage(parent, size, [{ x: 300, y: 0, w: 200, h: 100 }], [], 16)).toEqual({ x: -316, y: 0 })
  })
  it('양쪽 다 막히면 덜 가리는 쪽에 겹침', () => {
    const avoid = [{ x: 300, y: 0, w: 200, h: 100 }, { x: -320, y: 0, w: 50, h: 50 }]
    expect(placeImage(parent, size, avoid, [], 16)).toEqual({ x: -316, y: 0 })
  })
})

describe('WA 창 열림 시작 모양', () => {
  const win = { x: 300, y: 100, w: 200, h: 100, u: 0.5 } // 창 px = 400 x 200
  it('부모와 겹치면 겹친 사각형', () => {
    expect(winStartInset({ x: 250, y: 120, w: 100, h: 40 }, win, false)).toEqual([40, 300, 80, 0])
  })
  it('이음선 없음 + 부모가 왼쪽 = 창 왼쪽 변 위 부모 높이만큼(폭 0)', () => {
    expect(winStartInset({ x: 0, y: 110, w: 200, h: 30 }, win, false)).toEqual([20, 400, 120, 0])
  })
  it('이음선 없음 + 부모가 위 = 창 위 변 위 부모 폭만큼(높이 0)', () => {
    expect(winStartInset({ x: 320, y: 0, w: 40, h: 30 }, win, false)).toEqual([0, 280, 200, 40])
  })
  it('이음선 있음 = 화살표 끝 한 점(route 끝점 = 창 왼쪽 변, 부모 가운데 높이)', () => {
    expect(winStartInset({ x: 0, y: 110, w: 200, h: 30 }, win, true)).toEqual([50, 400, 150, 0])
  })
  it('화살표 끝을 주면 그 점', () => {
    expect(winStartInset({ x: 0, y: 110, w: 200, h: 30 }, win, true, { x: 300, y: 150 })).toEqual([100, 400, 100, 0])
  })
})

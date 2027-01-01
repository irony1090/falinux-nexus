import { describe, expect, it } from 'vitest'
import { measureFling } from '../../board/core/fling'
import { VEL_WINDOW } from '../../board/core/gesture'
import { FLING_WIN_MS, flingHit, isFling, type FlingArea, type FlingInput } from './fling'

const unit = (x: number, y: number) => ({ x: x / Math.hypot(x, y), y: y / Math.hypot(x, y) })
const deg = (a: number) => ({ x: Math.cos((a * Math.PI) / 180), y: Math.sin((a * Math.PI) / 180) })
const VIEW = { x: 0, y: 0, w: 1000, h: 800 }
const CARD = { x: 100, y: 100, w: 200, h: 160 }
const hit = (o: Partial<FlingInput>) => flingHit({ card: CARD, dir: { x: 1, y: 0 }, view: VIEW, s: 1, areas: [], grid: 16, ...o })
const zone = (id: string, x: number, y: number, w: number, h: number): FlingArea => ({ id, kind: 'zone', rect: { x, y, w, h } })
const spot = (id: string, x: number, y: number, w: number, h: number): FlingArea => ({ id, kind: 'spot', rect: { x, y, w, h } })

describe('isFling(던지기 판정)', () => {
  const m = { v: 1.5, dir: { x: 1, y: 0 }, turn: 0, dist: 100 }
  it('속도 1.5 = 던지기, 1.49 = 놓기', () => {
    expect(isFling(m)).toBe(true)
    expect(isFling({ ...m, v: 1.49 })).toBe(false)
  })
  it('꺾임 30도 = 던지기, 31도 = 놓기', () => {
    expect(isFling({ ...m, turn: 30 })).toBe(true)
    expect(isFling({ ...m, turn: 31 })).toBe(false)
  })
  it('끈 거리 40 = 던지기, 39 = 놓기', () => {
    expect(isFling({ ...m, dist: 40 })).toBe(true)
    expect(isFling({ ...m, dist: 39 })).toBe(false)
  })
  it('멈췄다 뗌 = 놓기(측정 속도 0)', () => {
    const s = Array.from({ length: 6 }, (_, i) => ({ t: i * 16, p: { x: i * 60, y: 0 } })) // 3.75px/ms
    const C = { win: FLING_WIN_MS, minMs: 20, stillMs: 50 }
    expect(isFling(measureFling(s, 80, { x: 0, y: 0 }, { x: 300, y: 0 }, C))).toBe(true)
    expect(isFling(measureFling(s, 80 + 60, { x: 0, y: 0 }, { x: 300, y: 0 }, C))).toBe(false)
  })
  it('측정값 없음 = 놓기', () => expect(isFling(undefined)).toBe(false))
  it('재는 구간 = 보드 VEL_WINDOW', () => expect(FLING_WIN_MS).toBe(VEL_WINDOW))
})

describe('flingHit(닿는 곳)', () => {
  it('카메라 끝에 딱 + 격자 내림(넘지 않음), 다른 축은 가까운 격자', () => {
    expect(hit({})).toEqual({ kind: 'edge', x: 800, y: 96, corner: false }) // 끝 = 1000-200
    expect(hit({ view: { ...VIEW, w: 990 } })).toMatchObject({ x: 784 }) // 790 -> 784
  })
  it('왼쪽 끝 = 격자 올림', () => {
    expect(hit({ card: { ...CARD, x: 105 }, dir: { x: -1, y: 0 } })).toMatchObject({ kind: 'edge', x: 0 })
    expect(hit({ view: { ...VIEW, x: 5 }, dir: { x: -1, y: 0 } })).toMatchObject({ x: 16 })
  })
  it('배율 2: 끝 = 화면이 보는 보드 영역의 끝', () => {
    expect(hit({ s: 2, view: { x: 0, y: 0, w: 500, h: 400 } })).toMatchObject({ kind: 'edge', x: 288 }) // 500-200 = 300 -> 288
  })
  it('끝이 격자선 위면 소수 오차가 있어도 그 선에', () => {
    expect(hit({ view: { ...VIEW, w: 1000 - 1e-9 } })).toMatchObject({ x: 800 })
    expect(hit({ view: { ...VIEW, x: 1e-9 }, dir: { x: -1, y: 0 } })).toMatchObject({ x: 0 })
  })
  it('꼭지점: 옆 변까지 남은 거리가 그 변의 20% 이하', () => {
    expect(hit({ card: { ...CARD, x: 600, y: 500 }, dir: unit(1, 0.3) })).toEqual({ kind: 'edge', x: 800, y: 640, corner: true })
  })
  it('꼭지점 아님: 옆 변이 멂', () => {
    expect(hit({ card: { ...CARD, x: 600 }, dir: unit(1, 0.3) })).toEqual({ kind: 'edge', x: 800, y: 160, corner: false })
  })
  it('수직 성분 0.12 이하 = 꼭지점 판정 안 함', () => {
    expect(hit({ card: { ...CARD, x: 600, y: 600 }, dir: unit(1, 0.1) })).toMatchObject({ kind: 'edge', corner: false, y: 624 })
  })
  it('이미 끝을 넘은 카드 = 끝 안쪽으로 되돌림(다른 영역은 안 맞춤)', () => {
    expect(hit({ card: { ...CARD, x: 900 } })).toMatchObject({ kind: 'edge', x: 800 }) // 끝에서 던진 것과 같은 자리
    expect(hit({ card: { ...CARD, x: 900 }, areas: [zone('z', 1100, 100, 300, 300)] })).toMatchObject({ kind: 'edge', x: 800 })
  })
  it('화면 밖 구역은 무시 = 카메라 끝', () => {
    expect(hit({ areas: [zone('z', 1100, 100, 300, 300)] })).toMatchObject({ kind: 'edge', x: 800 })
  })
  it('구역이 카메라 끝보다 먼저 닿음 = 그 구역, 들어간 벽 = 왼쪽', () => {
    expect(hit({ areas: [zone('z', 600, 50, 300, 300)] })).toEqual({ kind: 'area', id: 'z', areaKind: 'zone', side: 'l', tilt: 0, inside: false })
  })
  it('들어간 벽 = 위(비스듬히 아래로), tilt = 오른쪽', () => {
    expect(hit({ card: { x: 150, y: 100, w: 100, h: 100 }, dir: unit(0.3, 0.954), areas: [zone('z', 100, 500, 400, 200)] })).toEqual({ kind: 'area', id: 'z', areaKind: 'zone', side: 't', tilt: 1, inside: false })
  })
  it('뒤에 있는 구역은 안 감', () => {
    expect(hit({ dir: { x: -1, y: 0 }, areas: [zone('z', 400, 100, 200, 200)] })).toMatchObject({ kind: 'edge' })
  })
  it('FL-B2: 걸쳐만 있는 구역(가운데는 밖) = 가운데가 그쪽으로 갈 때만', () => {
    const areas = [zone('z', 250, 0, 400, 400)] // 카드 100~300이 구역 왼쪽 벽(250)에 걸침, 가운데 200은 밖
    expect(hit({ areas, dir: { x: -1, y: 0 } })).toMatchObject({ kind: 'edge' }) // 반대쪽으로 = 지나감
    expect(hit({ areas, dir: { x: 0, y: 1 } })).toMatchObject({ kind: 'edge' }) // 벽을 따라 = 지나감
    expect(hit({ areas, dir: { x: 1, y: 0 } })).toEqual({ kind: 'area', id: 'z', areaKind: 'zone', side: 'l', tilt: 0, inside: false }) // 구역 쪽으로 = 넘는 벽
    expect(hit({ areas, dir: unit(0.1, -0.995) })).toMatchObject({ kind: 'edge' }) // 거의 위로: 가운데가 왼쪽 벽에 닿기 전에 구역 위로 벗어남
    expect(hit({ areas, dir: unit(0.3, -0.954) })).toMatchObject({ kind: 'area', id: 'z', side: 'l' }) // 비스듬히 위로: 가운데가 왼쪽 벽을 넘어 들어감
  })
  it('안에서 던짐 = 가운데 점이 든 구역, 쪽 = 방향의 큰 축', () => {
    expect(hit({ dir: unit(0.6, -0.8), areas: [zone('z', 50, 50, 400, 400)] })).toEqual({ kind: 'area', id: 'z', areaKind: 'zone', side: 't', tilt: 1, inside: true })
  })
  it('구역·위치 영역 겹침: 안에서도 길에서도 구역 우선', () => {
    expect(hit({ areas: [spot('s', 50, 50, 400, 400), zone('z', 50, 50, 400, 400)] })).toMatchObject({ id: 'z', areaKind: 'zone', inside: true })
    expect(hit({ areas: [spot('s', 600, 0, 300, 400), zone('z', 600, 0, 300, 400)] })).toMatchObject({ id: 'z', areaKind: 'zone', inside: false })
  })
  it('위치 영역이 더 가까우면 위치 영역', () => {
    expect(hit({ areas: [zone('z', 700, 0, 200, 400), spot('s', 500, 0, 100, 400)] })).toMatchObject({ id: 's', areaKind: 'spot', side: 'l' })
  })
  it('tilt 3값: 15도 밖 = +1·-1, 안 = 0', () => {
    const areas = [zone('z', 0, 0, 600, 600)]
    expect(hit({ areas, dir: deg(20) })).toMatchObject({ side: 'r', tilt: 1 })
    expect(hit({ areas, dir: deg(-20) })).toMatchObject({ side: 'r', tilt: -1 })
    expect(hit({ areas, dir: deg(10) })).toMatchObject({ side: 'r', tilt: 0 })
  })
})

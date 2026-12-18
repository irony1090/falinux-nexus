import { describe, expect, it } from 'vitest'
import { activeLevel, childAnchor, gaugeAt, placeFirst, placeLevel, rowAt, rowsMid, sideFor, towardMenu, type LevelGeo } from './menu'

// GP3(드래그 유지 메뉴) 계산 검사
const rows = (n: number, top = 24) => Array.from({ length: n }, (_, i) => ({ top: top + i * 34, h: 34, left: 0, w: 160 }))

describe('menu GP3(드래그 유지 메뉴)', () => {
  it('오른쪽에 자리가 없으면 왼쪽으로 열림, 화면 안으로 자리 잡음', () => {
    expect(sideFor(100, 160, 400)).toBe(1)
    expect(sideFor(300, 160, 400)).toBe(-1)
    expect(placeLevel(300, 100, 160, 200, 100, -1, 400, 600)).toEqual({ left: 140, top: 8 })
    expect(placeLevel(126, 580, 160, 200, 100, 1, 400, 600)).toEqual({ left: 126, top: 392 }) // 아래 끝
  })

  it('첫 목록: 위·가로 가운데 -> 위에 자리 없으면 왼쪽 -> 왼쪽도 없으면 오른쪽', () => {
    expect(placeFirst({ x: 200, y: 300 }, 160, 120, 60, 400, 600)).toEqual({ dir: 'up', side: 1, left: 120, top: 150 })
    expect(placeFirst({ x: 390, y: 300 }, 160, 120, 60, 400, 600)).toEqual({ dir: 'up', side: -1, left: 232, top: 150 }) // 오른쪽 끝 = 밀어 넣음
    expect(placeFirst({ x: 300, y: 100 }, 160, 120, 60, 400, 600)).toEqual({ dir: 'side', side: -1, left: 114, top: 40 })
    expect(placeFirst({ x: 100, y: 100 }, 160, 120, 60, 400, 600)).toEqual({ dir: 'side', side: 1, left: 126, top: 40 })
  })

  it('위 목록: 위로 18px 넘게 옮겨야 고르기, 옆으로만은 아님', () => {
    const lv: LevelGeo = { left: 120, top: 150, w: 160, h: 120, rows: rows(3) }
    const p0 = { x: 200, y: 300 }
    expect(activeLevel([lv], { x: 200, y: 290 }, p0, 1, 'up')).toBe(-1)
    expect(activeLevel([lv], { x: 240, y: 300 }, p0, 1, 'up')).toBe(-1)
    expect(activeLevel([lv], { x: 205, y: 280 }, p0, 1, 'up')).toBe(0)
    expect(gaugeAt(lv, 0, 200, 1, 0, 200)).toBe(0) // 손가락 x에서 시작
  })

  it('줄들의 가운데 = 손가락 높이', () => {
    expect(rowsMid(rows(3))).toBe(24 + 51)
  })

  it('가운데 원 안·너무 멂·목록 쪽으로 18px 안 = 고르는 겹 없음', () => {
    const lv: LevelGeo = { left: 126, top: 0, w: 160, h: 126, rows: rows(3) }
    const p0 = { x: 100, y: 75 }
    expect(activeLevel([lv], { x: 110, y: 75 }, p0, 1)).toBe(-1) // 원 안
    expect(activeLevel([lv], { x: 100, y: 120 }, p0, 1)).toBe(-1) // 아래로만 = 목록 쪽 아님
    expect(activeLevel([lv], { x: 119, y: 75 }, p0, 1)).toBe(0)
    expect(activeLevel([lv], { x: 600, y: 75 }, p0, 1)).toBe(-1) // 420 밖
    expect(activeLevel([lv], { x: 81, y: 75 }, p0, -1)).toBe(0) // 왼쪽으로 열린 목록
  })

  it('다음 겹이 열려 있으면 그 겹 가장자리를 넘을 때 그 겹', () => {
    const a: LevelGeo = { left: 126, top: 0, w: 160, h: 126, rows: rows(3) }
    const b: LevelGeo = { left: 292, top: 40, w: 120, h: 68, rows: rows(2, 0) }
    expect(activeLevel([a, b], { x: 280, y: 75 }, { x: 100, y: 75 }, 1)).toBe(0)
    expect(activeLevel([a, b], { x: 290, y: 75 }, { x: 100, y: 75 }, 1)).toBe(1)
    expect(activeLevel([a, undefined], { x: 290, y: 75 }, { x: 100, y: 75 }, 1)).toBe(0) // 아직 안 잰 겹은 건너뜀
  })

  it('줄 판정: 위아래 2.5px 여유', () => {
    const lv: LevelGeo = { left: 0, top: 100, w: 160, h: 126, rows: rows(3) }
    expect(rowAt(lv, 100 + 24 - 2)).toBe(0)
    expect(rowAt(lv, 100 + 24 + 34 + 3)).toBe(1) // 경계 여유는 위 줄이 먼저
    expect(rowAt(lv, 100)).toBe(-1)
  })

  it('게이지: 줄 시작 +8에서 0, ▸ 자리(끝 -14)에서 1, len이면 그 거리에서 1', () => {
    const lv: LevelGeo = { left: 100, top: 0, w: 160, h: 126, rows: rows(3) }
    expect(gaugeAt(lv, 0, 108, 1)).toBe(0)
    expect(gaugeAt(lv, 0, 246, 1)).toBe(1)
    expect(gaugeAt(lv, 0, 177, 1)).toBeCloseTo(0.5)
    expect(gaugeAt(lv, 0, 148, 1, 40)).toBe(1)
    expect(gaugeAt(lv, 0, 252, -1)).toBe(0) // 왼쪽으로 열린 목록 = 오른쪽부터
    expect(gaugeAt(lv, 0, 114, -1)).toBe(1)
  })

  it('다음 겹 자리 = 줄 끝 + 6, 줄 높이 가운데', () => {
    const lv: LevelGeo = { left: 100, top: 10, w: 160, h: 126, rows: rows(3) }
    expect(childAnchor(lv, 1, 1)).toEqual({ x: 266, y: 10 + 58 + 17 })
    expect(childAnchor(lv, 1, -1)).toEqual({ x: 94, y: 10 + 58 + 17 })
  })
  // HP(12-18, REF-hold-pick.md): 첫 방향이 첫 목록 쪽인가 = 그쪽 90도 부채꼴(경계 포함)
  it('towardMenu 위 목록: 정확히 위·45도 경계(포함)까지 = 메뉴 쪽, 그 밖(옆·아래·45도 넘게 기움) = 아님', () => {
    const a = { x: 100, y: 100 }
    expect(towardMenu(a, { x: 100, y: 60 }, 1, 'up')).toBe(true) // 정확히 위
    expect(towardMenu(a, { x: 140, y: 60 }, 1, 'up')).toBe(true) // 오른쪽 위 45도 = 경계 포함
    expect(towardMenu(a, { x: 60, y: 60 }, 1, 'up')).toBe(true) // 왼쪽 위 45도 = 경계 포함
    expect(towardMenu(a, { x: 141, y: 60 }, 1, 'up')).toBe(false) // 45도를 1px 넘음
    expect(towardMenu(a, { x: 59, y: 60 }, -1, 'up')).toBe(false)
    expect(towardMenu(a, { x: 160, y: 100 }, 1, 'up')).toBe(false) // 옆
    expect(towardMenu(a, { x: 40, y: 100 }, 1, 'up')).toBe(false)
    expect(towardMenu(a, { x: 100, y: 140 }, 1, 'up')).toBe(false) // 아래
    expect(towardMenu(a, { x: 140, y: 140 }, -1, 'up')).toBe(false) // 아래 45도 (side는 위 목록에서 무관)
  })

  it('towardMenu 옆 목록: side 쪽 90도 부채꼴(경계 포함), 위·아래·반대 옆 = 아님', () => {
    const a = { x: 100, y: 100 }
    expect(towardMenu(a, { x: 140, y: 100 }, 1, 'side')).toBe(true) // 오른쪽 목록 = 오른쪽
    expect(towardMenu(a, { x: 140, y: 60 }, 1, 'side')).toBe(true) // 45도 경계 포함
    expect(towardMenu(a, { x: 140, y: 140 }, 1, 'side')).toBe(true)
    expect(towardMenu(a, { x: 140, y: 59 }, 1, 'side')).toBe(false) // 45도를 1px 넘음(위로 기욺)
    expect(towardMenu(a, { x: 100, y: 60 }, 1, 'side')).toBe(false) // 위
    expect(towardMenu(a, { x: 100, y: 140 }, 1, 'side')).toBe(false) // 아래
    expect(towardMenu(a, { x: 60, y: 100 }, 1, 'side')).toBe(false) // 반대 옆
    expect(towardMenu(a, { x: 60, y: 100 }, -1, 'side')).toBe(true) // 왼쪽 목록 = 왼쪽
    expect(towardMenu(a, { x: 60, y: 60 }, -1, 'side')).toBe(true)
    expect(towardMenu(a, { x: 140, y: 100 }, -1, 'side')).toBe(false)
    expect(towardMenu(a, { x: 100, y: 60 }, -1, 'side')).toBe(false)
  })
})

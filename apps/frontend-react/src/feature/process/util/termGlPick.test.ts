import { describe, expect, it } from 'vitest'
import { GL_AWAY_MS, GL_MAX, GL_SWAP_MS, glAllowed, isSoftGl, pickGl, type GlItem } from './termGlPick'

const NOW = 1_000_000
const item = (id: number, p: Partial<GlItem> = {}): GlItem => ({ id, visible: true, awayAt: 0, focused: false, lastOut: 0, has: false, blockedUntil: 0, ...p })
const ids = (s: Set<number>) => [...s].sort((a, b) => a - b)

describe('glAllowed(W-D1 바꿈·W-D4·W-D5)', () => {
  const ARC = 'ANGLE (Intel, Vulkan 1.4 (Intel(R) Arc(tm) Graphics), Intel open-source Mesa driver)'
  const SOFT = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)'
  it('소프트웨어 GL 이름', () => {
    expect(isSoftGl(SOFT)).toBe(true)
    expect(isSoftGl('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true)
    expect(isSoftGl('Microsoft Basic Render Driver')).toBe(true)
    expect(isSoftGl(ARC)).toBe(false)
    expect(isSoftGl('Apple GPU')).toBe(false)
  })
  it('auto = 하드웨어 GL이면 켬(PC·터치 기기 모두), 소프트웨어 GL은 끔', () => {
    expect(glAllowed('auto', ARC)).toBe(true)
    expect(glAllowed('auto', 'Adreno (TM) 740')).toBe(true)
    expect(glAllowed('auto', SOFT)).toBe(false)
  })
  it('on = 가려내기 무시, off = 항상 DOM, WebGL2가 없으면 어느 쪽이든 DOM', () => {
    expect(glAllowed('on', SOFT)).toBe(true)
    expect(glAllowed('off', ARC)).toBe(false)
    expect(glAllowed('on', null)).toBe(false)
  })
})

describe('pickGl(W-D3 누구에게 붙이나)', () => {
  it('보이는 것만, 화면 밖은 안 붙임', () => {
    expect(ids(pickGl([item(1), item(2, { visible: false }), item(3)], NOW))).toEqual([1, 3])
  })
  it('최대 8개: 포커스 -> 최근 출력 순', () => {
    const list = Array.from({ length: 10 }, (_, k) => item(k, { lastOut: k }))
    list[0].focused = true
    const got = pickGl(list, NOW)
    expect(got.size).toBe(GL_MAX)
    expect(ids(got)).toEqual([0, 3, 4, 5, 6, 7, 8, 9])
  })
  it('쓰던 것은 화면 밖으로 나가도 10초까지 그대로, 넘으면 뗌', () => {
    const a = item(1, { has: true, visible: false, awayAt: NOW - GL_AWAY_MS + 1 })
    const b = item(2, { has: true, visible: false, awayAt: NOW - GL_AWAY_MS })
    expect(ids(pickGl([a, b], NOW))).toEqual([1])
  })
  it('자리가 찼을 때: 화면 밖(유예 중)인 것의 자리를 먼저 넘겨받는다', () => {
    const list = Array.from({ length: 8 }, (_, k) => item(k, { has: true, lastOut: NOW }))
    list[5] = item(5, { has: true, visible: false, awayAt: NOW - 100, lastOut: NOW })
    expect(ids(pickGl([...list, item(9)], NOW))).toEqual([0, 1, 2, 3, 4, 6, 7, 9])
  })
  it('자리가 찼을 때: 포커스한 터미널은 가장 조용한 것의 자리를 넘겨받는다(총 8개 유지)', () => {
    const list = Array.from({ length: 8 }, (_, k) => item(k, { has: true, lastOut: NOW - k }))
    const got = pickGl([...list, item(9, { focused: true })], NOW)
    expect(ids(got)).toEqual([0, 1, 2, 3, 4, 5, 6, 9])
  })
  it('자리가 찼을 때: 포커스가 아니면 10초 넘게 더 조용한 것의 자리만', () => {
    const list = Array.from({ length: 8 }, (_, k) => item(k, { has: true, lastOut: NOW - 5000 }))
    expect(pickGl([...list, item(9, { lastOut: NOW })], NOW).has(9)).toBe(false)
    list[2] = item(2, { has: true, lastOut: NOW - GL_SWAP_MS - 1 })
    const got = pickGl([...list, item(9, { lastOut: NOW })], NOW)
    expect(got.has(9)).toBe(true)
    expect(got.has(2)).toBe(false)
  })
  it('포커스한 것의 자리는 넘겨주지 않는다', () => {
    const list = Array.from({ length: 8 }, (_, k) => item(k, { has: true, lastOut: NOW }))
    list[0] = item(0, { has: true, focused: true, lastOut: 0 })
    const got = pickGl([...list, item(9, { lastOut: NOW + 1 })], NOW + 1)
    expect(got.has(0)).toBe(true)
  })
  it('못 쓰는 동안(잃음·실패)은 고르지 않고, 시간이 지나면 다시 고른다', () => {
    const a = item(1, { blockedUntil: NOW + 1 }), b = item(2, { blockedUntil: Infinity })
    expect(ids(pickGl([a, b], NOW))).toEqual([])
    expect(ids(pickGl([a, b], NOW + 1))).toEqual([1])
  })
})

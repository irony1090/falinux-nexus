import { describe, expect, it } from 'vitest'
import { kbJudge, kbSettle, kbStrip, newKbJudge, type KbJudge } from './keyboard'

// 높이 = 삼성 인터넷 실측(2026-12-31, 펼침 704): 기본 836.6 · 전체 화면·막대 숨음 932.6 · 잠깐 797.7 · 키보드 613.7(기본)·637.7(전체 화면)
const W = 704
const step = (b: KbJudge, h: number, o: { fs?: boolean; t?: number; w?: number; touch?: boolean } = {}) => kbJudge(b, h, o.w ?? W, o.fs ?? b.fs, o.touch ?? true, o.t ?? 1e6)
const at = (h: number) => {
  const b = newKbJudge()
  step(b, h)
  return b
}

describe('kbJudge', () => {
  it('열고 닫힘', () => {
    const b = at(836.6)
    expect(step(b, 613.7)).toBe('open')
    expect(step(b, 541.7)).toBeUndefined()
    expect(step(b, 836.6)).toBe('close')
  })
  it('KB1: 기준이 높게 남아도 키보드를 내리면 닫힘', () => {
    const b = at(932.6)
    expect(step(b, 613.7)).toBe('open')
    expect(step(b, 797.7)).toBe('close')
    expect(b.base).toBe(797.7)
    expect(step(b, 836.6)).toBeUndefined()
  })
  it('여러 단계로 올라오는 키보드는 열린 채', () => {
    const b = at(836.6)
    step(b, 700)
    expect(step(b, 541.7)).toBeUndefined()
    expect(step(b, 613.7)).toBeUndefined()
    expect(b.open).toBe(true)
  })
  it('전체 화면을 끈 직후 막대가 한꺼번에 나와도 키보드가 아님', () => {
    const b = at(836.6)
    step(b, 932.6, { fs: true, t: 2e6 })
    expect(step(b, 797.7, { fs: false, t: 3e6 })).toBeUndefined()
    kbSettle(b, 797.7)
    expect(step(b, 541.7, { t: 3e6 + 2000 })).toBe('open')
  })
  it('전체 화면 직후라도 키보드는 열림', () => {
    const b = at(836.6)
    step(b, 932.6, { fs: true, t: 2e6 })
    expect(step(b, 637.7, { t: 2e6 + 300 })).toBe('open')
  })
  it('닫힌 채 멈추면 기준을 내림, 열린 동안은 그대로', () => {
    const b = at(932.6)
    step(b, 836.6)
    expect(b.base).toBe(932.6)
    kbSettle(b, 836.6)
    expect(step(b, 797.7)).toBeUndefined()
    step(b, 541.7)
    kbSettle(b, 541.7)
    expect(b.base).toBe(836.6)
  })
  it('폭이 바뀌면(펴기·회전) 기준 다시, 터치가 아니면 열림 없음', () => {
    const b = at(836.6)
    expect(step(b, 500, { w: 390 })).toBeUndefined()
    const pc = at(900)
    expect(step(pc, 500, { touch: false })).toBeUndefined()
    expect(pc.base).toBe(500)
  })
})

describe('kbStrip', () => {
  const S = 'Mozilla/5.0 (Linux; Android 10; K) SamsungBrowser/31.0 Chrome/148.0.0.0 Mobile Safari/537.36', C = 'Mozilla/5.0 (Linux; Android 10; K) Chrome/148.0.0.0 Mobile Safari/537.36'
  it('삼성 인터넷 + 전체 화면 + 열림 + 펼친 폭일 때만', () => {
    expect(kbStrip(S, true, true, W)).toBe(24)
    for (const [ua, fs, open] of [[S, false, true], [S, true, false], [C, true, true]] as const) expect(kbStrip(ua, fs, open, W)).toBe(0)
  })
  it('KB4: 접은 폭(480)은 빼지 않음', () => {
    expect(kbStrip(S, true, true, 480)).toBe(0)
  })
})

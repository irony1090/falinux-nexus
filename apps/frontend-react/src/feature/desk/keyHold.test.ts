import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOLD_FIRE_MS, HOLD_IDLE, HOLD_SHOW_MS, watchKeyHold, type HoldKey, type KeyHold } from './keyHold'

function setup() {
  const on = new Map<string, (e?: unknown) => void>()
  const add = (k: string, f: (e?: unknown) => void) => on.set(k, f)
  const doc = { visibilityState: 'visible', addEventListener: add, removeEventListener: () => {} }
  const win = { addEventListener: add, removeEventListener: () => {}, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (t: number) => clearTimeout(t) }
  const log: KeyHold[] = []
  const fired: HoldKey[] = []
  const opt = { skip: (_e: KeyboardEvent) => false, late: (_k: HoldKey) => false, cancel: () => {} }
  const stop = watchKeyHold((s) => log.push(s), { skip: (e) => opt.skip(e), fire: (k) => fired.push(k), onRelease: (k) => opt.late(k), bindCancel: (c) => (opt.cancel = c) }, win as never, doc as never)
  let prevented = 0
  const code = (k: string) => (k === 'Alt' ? 'AltLeft' : k === 'Shift' ? 'ShiftLeft' : '')
  const key = (type: 'keydown' | 'keyup', k: string, m: { code?: string; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; metaKey?: boolean; repeat?: boolean } = {}) =>
    on.get(type)!({ key: k, code: code(k), ctrlKey: false, shiftKey: k === 'Shift', altKey: k === 'Alt', metaKey: false, repeat: false, ...m, preventDefault: () => prevented++ })
  const last = () => log[log.length - 1] ?? HOLD_IDLE
  return { on, doc, log, fired, key, last, stop, opt, prevented: () => prevented }
}

describe('watchKeyHold (Alt·Shift 길게 눌러 모드 토글)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('Shift 0.2초 = 게이지, 0.8초 = 전환 + 누름 끝', () => {
    const a = setup()
    a.key('keydown', 'Shift')
    expect(a.last()).toEqual({ key: 'shift', held: true, gauge: false, used: false, ready: false })
    vi.advanceTimersByTime(HOLD_SHOW_MS)
    expect(a.last().gauge).toBe(true)
    vi.advanceTimersByTime(HOLD_FIRE_MS - HOLD_SHOW_MS - 1)
    expect(a.fired).toEqual([])
    vi.advanceTimersByTime(1)
    expect(a.fired).toEqual(['shift'])
    expect(a.last()).toEqual(HOLD_IDLE)
    a.key('keydown', 'Shift', { repeat: true }) // 계속 누르면 자동 반복 = 다시 안 셈
    vi.advanceTimersByTime(HOLD_FIRE_MS * 2)
    expect(a.fired).toEqual(['shift'])
  })

  it('0.8초 전에 떼면 취소(전환 없음)', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(500)
    a.key('keyup', 'Alt')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.fired).toEqual([])
    expect(a.last()).toEqual(HOLD_IDLE)
  })

  it('Shift+A(글자 입력)·Alt+B = 그 순간 취소, 자동 반복으로 다시 안 켜짐', () => {
    const a = setup()
    a.key('keydown', 'Shift')
    a.key('keydown', 'A', { shiftKey: true })
    expect(a.last()).toEqual(HOLD_IDLE)
    a.key('keydown', 'Shift', { repeat: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.fired).toEqual([])
    a.key('keydown', 'Alt')
    a.key('keydown', 'b', { altKey: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.fired).toEqual([])
  })

  it('수식키 조합(Ctrl+Alt·Shift+Alt·Ctrl+Shift) = 안 받음', () => {
    const a = setup()
    a.key('keydown', 'Alt', { ctrlKey: true })
    a.key('keydown', 'Shift', { ctrlKey: true })
    a.key('keydown', 'Alt', { shiftKey: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.log).toEqual([])
    expect(a.fired).toEqual([])
  })

  it('Alt 누른 채 마우스 = 게이지 취소 + 누르는 동안만 카메라(used), 떼면 끝', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(300)
    a.on.get('pointerdown')!()
    expect(a.last()).toEqual({ key: 'alt', held: true, gauge: false, used: true, ready: false })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.fired).toEqual([])
    a.key('keyup', 'Alt')
    expect(a.last()).toEqual(HOLD_IDLE)
  })

  it('Shift 누른 채 마우스(Shift+클릭) = 그냥 취소', () => {
    const a = setup()
    a.key('keydown', 'Shift')
    a.on.get('pointerdown')!()
    expect(a.last()).toEqual(HOLD_IDLE)
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.fired).toEqual([])
  })

  it('왼쪽 Alt keydown·keyup은 기본 동작을 막음(전환 뒤 뗄 때도), 오른쪽 Alt는 안 막음', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.key('keyup', 'Alt')
    expect(a.prevented()).toBe(2)
    a.key('keydown', 'Alt', { code: 'AltRight' })
    a.key('keyup', 'Alt', { code: 'AltRight' })
    expect(a.prevented()).toBe(2)
    expect(a.fired).toEqual(['alt'])
  })

  it('skip(탁자 단축키를 끈 터미널) = 안 받음', () => {
    const a = setup()
    a.opt.skip = () => true
    a.key('keydown', 'Shift')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.log).toEqual([])
    expect(a.fired).toEqual([])
  })

  it('cancel(알약 X)·창 포커스 잃음·숨음 = 끔', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    a.opt.cancel()
    expect(a.last()).toEqual(HOLD_IDLE)
    a.key('keyup', 'Alt')
    a.key('keydown', 'Shift')
    a.on.get('blur')!()
    expect(a.last()).toEqual(HOLD_IDLE)
    a.key('keyup', 'Shift')
    a.key('keydown', 'Shift')
    a.doc.visibilityState = 'hidden'
    a.on.get('visibilitychange')!()
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.last()).toEqual(HOLD_IDLE)
    expect(a.fired).toEqual([])
  })

  it('onRelease(Ctrl·입력 중 Shift) = 다 차면 ready, 떼는 순간 전환', () => {
    const a = setup()
    a.opt.late = (k) => k === 'ctrl'
    a.key('keydown', 'Control', { ctrlKey: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.last()).toEqual({ key: 'ctrl', held: true, gauge: true, used: false, ready: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS * 3) // 오래 누르고 있어도 떼기 전엔 전환 없음
    expect(a.fired).toEqual([])
    a.key('keyup', 'Control')
    expect(a.fired).toEqual(['ctrl'])
    expect(a.last()).toEqual(HOLD_IDLE)
  })

  it('onRelease: 다 차기 전에 떼면 전환 없음, 다 찬 뒤 다른 키(Ctrl+C·대문자) = 취소', () => {
    const a = setup()
    a.opt.late = () => true
    a.key('keydown', 'Control', { ctrlKey: true })
    vi.advanceTimersByTime(500)
    a.key('keyup', 'Control')
    a.key('keydown', 'Control', { ctrlKey: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.key('keydown', 'c', { ctrlKey: true })
    expect(a.last()).toEqual(HOLD_IDLE)
    a.key('keyup', 'Control')
    a.key('keydown', 'Shift')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.key('keydown', 'A', { shiftKey: true })
    a.key('keyup', 'Shift')
    expect(a.fired).toEqual([])
  })

  it('Ctrl 누른 채 휠·클릭 = 취소, Ctrl+Alt·Ctrl+Shift = 안 받음', () => {
    const a = setup()
    a.opt.late = () => true
    a.key('keydown', 'Control', { ctrlKey: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.on.get('wheel')!()
    a.key('keyup', 'Control')
    a.key('keydown', 'Control', { ctrlKey: true, altKey: true })
    a.key('keydown', 'Control', { ctrlKey: true, shiftKey: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.last()).toEqual(HOLD_IDLE)
    expect(a.fired).toEqual([])
  })

  it('한글 조합(찾음-O1): 글자 keydown 없이 compositionstart·input·keyup만 와도 취소', () => {
    for (const ev of ['compositionstart', 'input', 'keyup'] as const) {
      const a = setup()
      a.opt.late = () => true
      a.key('keydown', 'Shift')
      vi.advanceTimersByTime(HOLD_FIRE_MS)
      expect(a.last().ready).toBe(true)
      if (ev === 'keyup') a.key('keyup', 'Q', { shiftKey: true })
      else a.on.get(ev)!()
      expect(a.last()).toEqual(HOLD_IDLE)
      a.key('keyup', 'Shift')
      expect(a.fired).toEqual([])
    }
  })

  it('Alt 누른 채 마우스(used) 중엔 다른 키 keyup·input으로 안 끝남', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    a.on.get('pointerdown')!()
    a.on.get('input')!()
    a.key('keyup', 'x', { altKey: true })
    expect(a.last().used).toBe(true)
  })
})

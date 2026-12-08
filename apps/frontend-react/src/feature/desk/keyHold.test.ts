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

  it('수식키 조합(Shift+Alt·Ctrl+Shift·Ctrl 단독·오른쪽 Alt+Ctrl) = 안 받음', () => {
    const a = setup()
    a.key('keydown', 'Shift', { ctrlKey: true })
    a.key('keydown', 'Alt', { shiftKey: true })
    a.key('keyup', 'Alt', { altKey: false })
    a.key('keydown', 'Control', { ctrlKey: true }) // Ctrl 단독 길게(옛 등록 모드)는 없앰
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.key('keydown', 'Alt', { code: 'AltRight', ctrlKey: true }) // 오른쪽 Alt(한/영·AltGr)는 조합이 아님
    a.key('keydown', 'Control', { ctrlKey: true, altKey: true })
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

  it('Ctrl+Alt 함께(작업Q PQ1) = 다 차면 ready, 먼저 떼는 키에 전환. 누르는 순서 무관', () => {
    for (const first of ['Control', 'Alt'] as const) {
      const a = setup()
      a.opt.late = (k) => k === 'ctrlalt'
      if (first === 'Control') {
        a.key('keydown', 'Control', { ctrlKey: true })
        a.key('keydown', 'Alt', { ctrlKey: true })
      } else {
        a.key('keydown', 'Alt')
        vi.advanceTimersByTime(HOLD_FIRE_MS - 100) // Alt 게이지가 거의 찼어도 Ctrl이 더해지면 처음부터
        a.key('keydown', 'Control', { ctrlKey: true, altKey: true })
        vi.advanceTimersByTime(150)
        expect(a.fired).toEqual([]) // 카메라 모드(Alt)는 안 켜짐
      }
      expect(a.last()).toMatchObject({ key: 'ctrlalt', held: true, ready: false })
      vi.advanceTimersByTime(HOLD_FIRE_MS)
      expect(a.last()).toEqual({ key: 'ctrlalt', held: true, gauge: true, used: false, ready: true })
      a.key('keydown', 'Control', { ctrlKey: true, altKey: true, repeat: true }) // 자동 반복은 그대로
      vi.advanceTimersByTime(HOLD_FIRE_MS * 3) // 오래 누르고 있어도 떼기 전엔 전환 없음
      expect(a.fired).toEqual([])
      a.key('keyup', first === 'Control' ? 'Alt' : 'Control', first === 'Control' ? { ctrlKey: true, altKey: false } : { altKey: true })
      expect(a.fired).toEqual(['ctrlalt'])
      expect(a.last()).toEqual(HOLD_IDLE)
      a.key('keyup', first, { altKey: false }) // 남은 키를 떼도 아무 일 없음
      expect(a.fired).toEqual(['ctrlalt'])
    }
  })

  it('Ctrl+Alt: 다 차기 전에 떼면 전환 없음, 차는 중·다 찬 뒤 다른 키(Ctrl+Alt+B) = 취소(그 키는 안 막음)', () => {
    const a = setup()
    a.opt.late = () => true
    const combo = () => (a.key('keydown', 'Control', { ctrlKey: true }), a.key('keydown', 'Alt', { ctrlKey: true }))
    const release = () => (a.key('keyup', 'Alt', { ctrlKey: true, altKey: false }), a.key('keyup', 'Control'))
    combo()
    vi.advanceTimersByTime(500)
    release()
    combo()
    vi.advanceTimersByTime(400)
    const before = a.prevented()
    a.key('keydown', 'b', { code: 'KeyB', ctrlKey: true, altKey: true })
    expect(a.prevented()).toBe(before) // 터미널이 받을 키
    expect(a.last()).toEqual(HOLD_IDLE)
    a.key('keydown', 'Alt', { ctrlKey: true, repeat: true }) // 수식키 자동 반복으로 다시 안 켜짐
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    release()
    combo()
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.last().ready).toBe(true)
    a.key('keydown', 'ArrowRight', { code: 'ArrowRight', ctrlKey: true, altKey: true })
    release()
    a.key('keydown', 'Shift')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.key('keydown', 'A', { shiftKey: true })
    a.key('keyup', 'Shift')
    expect(a.fired).toEqual([])
  })

  it('Ctrl+Alt 누른 채 휠·클릭·Shift 더함 = 취소', () => {
    for (const cancel of ['wheel', 'pointerdown', 'shift'] as const) {
      const a = setup()
      a.opt.late = () => true
      a.key('keydown', 'Control', { ctrlKey: true })
      a.key('keydown', 'Alt', { ctrlKey: true })
      vi.advanceTimersByTime(HOLD_FIRE_MS)
      if (cancel === 'shift') a.key('keydown', 'Shift', { ctrlKey: true, altKey: true })
      else a.on.get(cancel)!()
      expect(a.last()).toEqual(HOLD_IDLE)
      a.key('keyup', 'Alt', { ctrlKey: true, altKey: false })
      expect(a.fired).toEqual([])
    }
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
      // Ctrl+Alt 조합도 같음(작업Q)
      a.key('keydown', 'Control', { ctrlKey: true })
      a.key('keydown', 'Alt', { ctrlKey: true })
      vi.advanceTimersByTime(HOLD_FIRE_MS)
      expect(a.last().ready).toBe(true)
      if (ev === 'keyup') a.key('keyup', 'Q', { ctrlKey: true, altKey: true })
      else a.on.get(ev)!()
      expect(a.last()).toEqual(HOLD_IDLE)
      a.key('keyup', 'Alt', { ctrlKey: true, altKey: false })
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

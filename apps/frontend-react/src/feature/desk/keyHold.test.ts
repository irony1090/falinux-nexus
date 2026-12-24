import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOLD_FIRE_MS, HOLD_IDLE, HOLD_SHOW_MS, TAP_GAP_MS, watchKeyHold, type HoldKey, type KeyHold } from './keyHold'

type Mod = { code?: string; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; metaKey?: boolean; repeat?: boolean }

function setup() {
  const on = new Map<string, (e?: unknown) => void>()
  const add = (k: string, f: (e?: unknown) => void) => on.set(k, f)
  const doc = { visibilityState: 'visible', addEventListener: add, removeEventListener: () => {} }
  const win = { addEventListener: add, removeEventListener: () => {}, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (t: number) => clearTimeout(t) }
  const log: KeyHold[] = []
  const fired: HoldKey[] = []
  const asked: string[] = [] // chord가 물은 키
  const opt = { skip: (_e: KeyboardEvent) => false, chord: (_e: KeyboardEvent) => false, cancel: () => {} }
  const stop = watchKeyHold(
    (s) => log.push(s),
    { keys: () => ({ move: 'AltLeft', sel: 'Control', foot: 'none' }), skip: (e) => opt.skip(e), fire: (k) => fired.push(k), chord: (e) => (asked.push(e.code), opt.chord(e)), bindCancel: (c) => (opt.cancel = c) },
    win as never,
    doc as never,
  )
  let prevented = 0, stopped = 0
  const code = (k: string) => (k === 'Alt' ? 'AltLeft' : k === 'Control' ? 'ControlLeft' : '')
  // 시각 = 가짜 타이머의 Date.now()(advanceTimersByTime으로 같이 감)
  const key = (type: 'keydown' | 'keyup', k: string, m: Mod = {}) =>
    on.get(type)!({
      key: k, code: code(k), ctrlKey: type === 'keydown' && k === 'Control', shiftKey: false, altKey: type === 'keydown' && k === 'Alt', metaKey: false, repeat: false, timeStamp: Date.now(), ...m,
      preventDefault: () => prevented++, stopImmediatePropagation: () => stopped++,
    })
  const tap = (k: string, ms = 60) => {
    key('keydown', k)
    vi.advanceTimersByTime(ms)
    key('keyup', k)
  }
  const last = () => log[log.length - 1] ?? HOLD_IDLE
  return { on, doc, log, fired, asked, key, tap, last, stop, opt, prevented: () => prevented, stopped: () => stopped }
}
const arrow = { code: 'ArrowRight', altKey: true }

describe('watchKeyHold 길게 누름(Alt = 이동 모드, Ctrl = 선택 모드)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('Alt 0.2초 = 게이지, 0.8초 = 전환 + 누름 끝', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    expect(a.last()).toEqual({ key: 'move', held: true, gauge: false, used: false, ready: false })
    vi.advanceTimersByTime(HOLD_SHOW_MS)
    expect(a.last().gauge).toBe(true)
    vi.advanceTimersByTime(HOLD_FIRE_MS - HOLD_SHOW_MS - 1)
    expect(a.fired).toEqual([])
    vi.advanceTimersByTime(1)
    expect(a.fired).toEqual(['move'])
    expect(a.last()).toEqual(HOLD_IDLE)
    a.key('keydown', 'Alt', { repeat: true }) // 계속 누르면 자동 반복 = 다시 안 셈
    vi.advanceTimersByTime(HOLD_FIRE_MS * 2)
    expect(a.fired).toEqual(['move'])
  })

  it('Ctrl(CM8) = 다 차면 ready, 뗄 때 전환. 오래 누르고 있어도 떼기 전엔 전환 없음', () => {
    const a = setup()
    a.key('keydown', 'Control')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.last()).toEqual({ key: 'sel', held: true, gauge: true, used: false, ready: true })
    a.key('keydown', 'Control', { repeat: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS * 3)
    expect(a.fired).toEqual([])
    a.key('keyup', 'Control')
    expect(a.fired).toEqual(['sel'])
    expect(a.last()).toEqual(HOLD_IDLE)
  })

  it('0.8초 전에 떼면 취소(전환 없음)', () => {
    for (const k of ['Alt', 'Control']) {
      const a = setup()
      a.key('keydown', k)
      vi.advanceTimersByTime(500)
      a.key('keyup', k)
      vi.advanceTimersByTime(HOLD_FIRE_MS)
      expect(a.fired).toEqual([])
      expect(a.last()).toEqual(HOLD_IDLE)
    }
  })

  it('Alt+B·Ctrl+C(글자 입력) = 그 순간 취소 + 그 키는 안 막음, 자동 반복으로 다시 안 켜짐', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    const before = a.prevented()
    a.key('keydown', 'b', { code: 'KeyB', altKey: true })
    expect(a.prevented()).toBe(before) // 터미널이 받을 키
    expect(a.last()).toEqual(HOLD_IDLE)
    a.key('keydown', 'Alt', { repeat: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.key('keyup', 'Alt')
    a.key('keydown', 'Control')
    vi.advanceTimersByTime(HOLD_FIRE_MS) // 다 찬 뒤에도 글자를 치면 취소
    a.key('keydown', 'c', { code: 'KeyC', ctrlKey: true })
    a.key('keyup', 'Control')
    expect(a.fired).toEqual([])
    expect(a.stopped()).toBe(0)
  })

  it('수식키 조합(Shift 단독·Shift+Alt·Ctrl+Shift·Ctrl+Alt·오른쪽 Alt·Meta) = 안 받음', () => {
    const a = setup()
    a.key('keydown', 'Shift', { shiftKey: true }) // Shift 길게(옛 선택 모드 키)는 없앰(CM8)
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.key('keyup', 'Shift')
    a.key('keydown', 'Alt', { shiftKey: true })
    a.key('keydown', 'Control', { shiftKey: true })
    a.key('keydown', 'Alt', { code: 'AltRight' }) // 오른쪽 Alt = 한/영·AltGr
    a.key('keydown', 'Alt', { metaKey: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.log).toEqual([])
    // Ctrl+Alt 함께(옛 위치 판 키, CM2에서 없앰): 어느 쪽을 먼저 눌러도 둘째 키에서 취소
    for (const [first, second] of [['Control', 'Alt'], ['Alt', 'Control']]) {
      a.key('keydown', first)
      a.key('keydown', second, { ctrlKey: true, altKey: true })
      expect(a.last()).toEqual(HOLD_IDLE)
      vi.advanceTimersByTime(HOLD_FIRE_MS)
      a.key('keyup', second)
      a.key('keyup', first)
    }
    expect(a.fired).toEqual([])
  })

  it('Alt 누른 채 마우스 = 게이지 취소 + 누르는 동안만 간이 이동 모드(used), 떼면 끝', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(300)
    a.on.get('pointerdown')!({ type: 'pointerdown', pointerId: 1 })
    expect(a.last()).toEqual({ key: 'move', held: true, gauge: false, used: true, ready: false })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.fired).toEqual([])
    a.key('keyup', 'Alt')
    expect(a.last()).toEqual(HOLD_IDLE)
  })

  it('Ctrl 누른 채 클릭·휠(Ctrl+클릭·Ctrl+휠) = 그냥 취소, 다 찬 뒤에도', () => {
    for (const ev of ['pointerdown', 'wheel']) {
      for (const wait of [0, HOLD_FIRE_MS]) {
        const a = setup()
        a.key('keydown', 'Control')
        vi.advanceTimersByTime(wait)
        a.on.get(ev)!({ type: ev, pointerId: 1 })
        expect(a.last()).toEqual(HOLD_IDLE)
        vi.advanceTimersByTime(HOLD_FIRE_MS)
        a.key('keyup', 'Control')
        expect(a.fired).toEqual([])
      }
    }
  })

  it('왼쪽 Alt keydown·keyup은 기본 동작을 막음(전환 뒤 뗄 때도), 오른쪽 Alt·Ctrl은 안 막음', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.key('keyup', 'Alt')
    expect(a.prevented()).toBe(2)
    a.key('keydown', 'Alt', { code: 'AltRight' })
    a.key('keyup', 'Alt', { code: 'AltRight' })
    a.tap('Control')
    expect(a.prevented()).toBe(2)
    expect(a.fired).toEqual(['move'])
  })

  it('skip(탁자 단축키를 끈 터미널) = 안 받음, 두 번 누름도', () => {
    const a = setup()
    a.opt.skip = () => true
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.key('keyup', 'Alt')
    a.tap('Alt')
    a.tap('Alt')
    expect(a.log).toEqual([])
    expect(a.fired).toEqual([])
  })

  it('cancel(알약 X)·창 포커스 잃음·숨음 = 끔', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    a.opt.cancel()
    expect(a.last()).toEqual(HOLD_IDLE)
    a.key('keyup', 'Alt')
    a.key('keydown', 'Control')
    a.on.get('blur')!()
    expect(a.last()).toEqual(HOLD_IDLE)
    a.key('keyup', 'Control')
    a.key('keydown', 'Control')
    a.doc.visibilityState = 'hidden'
    a.on.get('visibilitychange')!()
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.last()).toEqual(HOLD_IDLE)
    expect(a.fired).toEqual([])
  })

  it('한글 조합(찾음-O1): 글자 keydown 없이 compositionstart·input·keyup만 와도 취소', () => {
    for (const ev of ['compositionstart', 'input', 'keyup'] as const) {
      const a = setup()
      a.key('keydown', 'Control')
      vi.advanceTimersByTime(HOLD_FIRE_MS)
      expect(a.last().ready).toBe(true)
      if (ev === 'keyup') a.key('keyup', 'Q', { ctrlKey: true })
      else a.on.get(ev)!()
      expect(a.last()).toEqual(HOLD_IDLE)
      a.key('keyup', 'Control')
      expect(a.fired).toEqual([])
    }
  })

  it('Alt 누른 채 마우스(used) 중엔 다른 키 keyup·input으로 안 끝남', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    a.on.get('pointerdown')!({ type: 'pointerdown', pointerId: 1 })
    a.on.get('input')!()
    a.key('keyup', 'x', { altKey: true })
    expect(a.last().used).toBe(true)
  })
})

describe('watchKeyHold 끄는 도중(⑥ 시험 K10)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('누르고 있는 동안 새로 누른 Ctrl·Alt = 길게·두 번 다 안 셈, 떼고 나면 다시 셈', () => {
    const a = setup()
    a.on.get('pointerdown')!({ type: 'pointerdown', pointerId: 7 })
    a.key('keydown', 'Control')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.key('keyup', 'Control')
    a.tap('Control')
    a.tap('Control')
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.key('keyup', 'Alt')
    expect(a.log).toEqual([])
    expect(a.fired).toEqual([])
    a.on.get('pointerup')!({ pointerId: 7 })
    a.tap('Control')
    a.tap('Control')
    expect(a.fired).toEqual(['sel'])
  })

  it('Alt를 먼저 누르고 끌기 = 간이 이동 모드, 끄는 중 Alt 자동 반복으로 안 끝남', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    a.on.get('pointerdown')!({ type: 'pointerdown', pointerId: 1 })
    a.key('keydown', 'Alt', { repeat: true })
    expect(a.last()).toMatchObject({ key: 'move', held: true, used: true })
    a.on.get('pointerup')!({ pointerId: 1 })
    a.key('keyup', 'Alt')
    expect(a.last()).toEqual(HOLD_IDLE)
  })

  it('창 포커스를 잃으면 누름 기억도 비움(pointerup을 못 받은 경우)', () => {
    const a = setup()
    a.on.get('pointerdown')!({ type: 'pointerdown', pointerId: 3 })
    a.on.get('blur')!()
    a.tap('Alt')
    a.tap('Alt')
    expect(a.fired).toEqual(['move'])
  })
})

describe('watchKeyHold 두 번 누름(CM2a)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('그 키만 짧게 두 번 = 둘째를 뗄 때 전환(Alt·Ctrl)', () => {
    for (const [k, name] of [['Alt', 'move'], ['Control', 'sel']] as const) {
      const a = setup()
      a.tap(k)
      expect(a.fired).toEqual([])
      vi.advanceTimersByTime(TAP_GAP_MS - 1)
      a.key('keydown', k)
      expect(a.fired).toEqual([]) // 누르는 순간이 아니라 뗄 때(뒤에 글자가 오면 Alt+B)
      vi.advanceTimersByTime(60)
      a.key('keyup', k)
      expect(a.fired).toEqual([name])
      expect(a.last()).toEqual(HOLD_IDLE)
      a.tap(k) // 전환한 탭은 다음 두 번 누름의 첫 탭이 아님
      expect(a.fired).toEqual([name])
    }
  })

  it('간격이 TAP_GAP_MS를 넘으면 안 셈(둘째 탭이 새 첫 탭)', () => {
    const a = setup()
    a.tap('Alt')
    vi.advanceTimersByTime(TAP_GAP_MS + 1)
    a.tap('Alt')
    expect(a.fired).toEqual([])
    vi.advanceTimersByTime(100)
    a.tap('Alt')
    expect(a.fired).toEqual(['move'])
  })

  it('사이에 다른 키·마우스·글자 입력이 끼면 안 셈(Alt+B, Alt+F를 연달아 쳐도 안 켜짐)', () => {
    const a = setup()
    for (const c of ['KeyB', 'KeyF', 'KeyB']) {
      a.key('keydown', 'Alt')
      a.key('keydown', c, { code: c, altKey: true })
      a.key('keyup', c, { code: c, altKey: true })
      a.key('keyup', 'Alt')
      vi.advanceTimersByTime(50)
    }
    for (const between of ['key', 'pointerdown', 'wheel', 'input'] as const) {
      a.tap('Alt')
      if (between === 'key') a.key('keydown', 'x', { code: 'KeyX' })
      else a.on.get(between)!({ type: between, pointerId: 1 })
      if (between === 'pointerdown') a.on.get('pointerup')!({ pointerId: 1 })
      vi.advanceTimersByTime(50)
      a.tap('Alt')
      vi.advanceTimersByTime(TAP_GAP_MS + 1)
    }
    expect(a.fired).toEqual([])
  })

  it('둘째 누름에 글자가 오면(탭 뒤 Alt+B) 전환 없음', () => {
    const a = setup()
    a.tap('Alt')
    a.key('keydown', 'Alt')
    a.key('keydown', 'b', { code: 'KeyB', altKey: true })
    a.key('keyup', 'Alt')
    expect(a.fired).toEqual([])
  })

  it('게이지가 뜬 누름(0.2초 넘김)은 탭이 아님: 첫째든 둘째든', () => {
    const a = setup()
    a.tap('Alt', HOLD_SHOW_MS + 50)
    a.tap('Alt')
    expect(a.fired).toEqual([])
    vi.advanceTimersByTime(TAP_GAP_MS + 1)
    a.tap('Alt')
    a.tap('Alt', HOLD_SHOW_MS + 50)
    expect(a.fired).toEqual([])
  })

  it('서로 다른 키(Alt 뒤 Ctrl)는 두 번 누름이 아님', () => {
    const a = setup()
    a.tap('Alt')
    a.tap('Control')
    expect(a.fired).toEqual([])
    a.tap('Control')
    expect(a.fired).toEqual(['sel'])
  })
})

describe('watchKeyHold 간이 이동 모드의 키(CM4a chord)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('Alt만 0.2초 넘게 누른 뒤 화살표 = 탁자가 가져감(막고 끊음) + 누름이 간이 이동 모드로 이어짐, 0.8초에 전환 없음', () => {
    const a = setup()
    a.opt.chord = (e) => e.code === 'ArrowRight'
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(HOLD_SHOW_MS)
    const before = a.prevented()
    a.key('keydown', 'ArrowRight', arrow)
    expect(a.asked).toEqual(['ArrowRight'])
    expect(a.prevented()).toBe(before + 1)
    expect(a.stopped()).toBe(1)
    expect(a.last()).toEqual({ key: 'move', held: true, gauge: false, used: true, ready: false })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.fired).toEqual([])
    a.key('keyup', 'ArrowRight', arrow)
    a.key('keydown', 'ArrowRight', arrow) // 누른 채 이어서
    expect(a.stopped()).toBe(2)
    a.key('keyup', 'Alt')
    expect(a.last()).toEqual(HOLD_IDLE)
    a.tap('Alt') // 화살표를 쓴 누름은 탭이 아님
    expect(a.fired).toEqual([])
  })

  it('0.2초 전의 빠른 Alt+화살표 = 묻지 않고 취소만(그 키는 터미널·입력칸이 받음)', () => {
    const a = setup()
    a.opt.chord = () => true
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(HOLD_SHOW_MS - 1)
    const before = a.prevented()
    a.key('keydown', 'ArrowLeft', { code: 'ArrowLeft', altKey: true })
    expect(a.asked).toEqual([])
    expect(a.prevented()).toBe(before)
    expect(a.stopped()).toBe(0)
    expect(a.last()).toEqual(HOLD_IDLE)
    a.key('keydown', 'ArrowLeft', { code: 'ArrowLeft', altKey: true }) // 취소된 누름은 Alt를 뗐다 누르기 전까지 안 받음
    expect(a.asked).toEqual([])
  })

  it('마우스를 쓴 뒤(used)면 0.2초 전이어도 받음', () => {
    const a = setup()
    a.opt.chord = () => true
    a.key('keydown', 'Alt')
    a.on.get('pointerdown')!({ type: 'pointerdown', pointerId: 1 })
    a.key('keydown', 'ArrowRight', arrow)
    expect(a.stopped()).toBe(1)
    expect(a.last().used).toBe(true)
  })

  it('chord가 안 받는 키(Alt+B) = 취소, 그 키는 안 막음', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(HOLD_SHOW_MS)
    const before = a.prevented()
    a.key('keydown', 'b', { code: 'KeyB', altKey: true })
    expect(a.asked).toEqual(['KeyB'])
    expect(a.prevented()).toBe(before)
    expect(a.stopped()).toBe(0)
    expect(a.last()).toEqual(HOLD_IDLE)
  })

  it('Ctrl을 누르는 중에는 묻지 않음', () => {
    const a = setup()
    a.opt.chord = () => true
    a.key('keydown', 'Control')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.key('keydown', 'ArrowRight', { code: 'ArrowRight', ctrlKey: true })
    expect(a.asked).toEqual([])
    expect(a.last()).toEqual(HOLD_IDLE)
  })
})

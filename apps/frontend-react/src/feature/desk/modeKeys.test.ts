import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layered, pick } from '@/feature/settings/settings.util'
import { HOLD_FIRE_MS, HOLD_IDLE, HOLD_SHOW_MS, watchKeyHold, type KeyHold } from './keyHold'
import { assignKey, deskKeysText, isModeKey, isMoveArrow, judgeKey, keysClash, type ModeKeys } from './modeKeys'

const NO = { altKey: false, ctrlKey: false, shiftKey: false, metaKey: false }

describe('모드 키 등록', () => {
  it('받는 키 · 안내 · 거절', () => {
    for (const c of ['AltLeft', 'ControlLeft', 'ControlRight']) expect(judgeKey(c)).toEqual({ key: c, note: '' })
    for (const c of ['F1', 'F10', 'Insert', 'Pause', 'ScrollLock']) expect(judgeKey(c)).toMatchObject({ key: c, note: expect.stringContaining('터미널') })
    expect(judgeKey('ShiftLeft')).toMatchObject({ key: 'ShiftLeft', note: expect.stringContaining('쌍자음') })
    for (const c of ['MetaLeft', 'CapsLock', 'AltRight', 'Lang1', 'F11', 'F12']) expect(judgeKey(c)).toEqual({ err: expect.stringContaining('운영체제') })
    for (const c of ['KeyA', 'Digit1', 'Space', 'Enter', 'Tab', 'Backspace', 'ArrowUp', '', 'none']) expect(judgeKey(c)).toEqual({ err: expect.stringContaining('입력할 때') })
  })
  it('다른 모드가 쓰는 키 = 맞바꿈(좌우 Ctrl 모두와 왼쪽 Ctrl도 겹침)', () => {
    const init: ModeKeys = { move: 'AltLeft', sel: 'Control' }
    expect(assignKey(init, 'move', 'F8')).toEqual({ patch: { move: 'F8' }, swapped: false })
    expect(assignKey(init, 'move', 'ControlLeft')).toEqual({ patch: { move: 'ControlLeft', sel: 'AltLeft' }, swapped: true })
    expect(assignKey(init, 'sel', 'ControlRight')).toEqual({ patch: { sel: 'ControlRight' }, swapped: false })
    expect(assignKey({ move: 'none', sel: 'none' }, 'move', 'none').swapped).toBe(false)
    expect(keysClash({ move: 'none', sel: 'none' })).toBe(false)
    expect(keysClash({ move: 'ControlLeft', sel: 'ControlRight' })).toBe(false)
    expect(keysClash({ move: 'ControlLeft', sel: 'Control' })).toBe(true)
  })
  it('설정 두 겹: 기본 = 왼쪽 Alt·Ctrl, 모르는 값은 버림', () => {
    expect(layered({}, {})).toMatchObject({ moveKey: 'AltLeft', selKey: 'Control' })
    expect(layered({ moveKey: 'F8' }, { moveKey: 'F9', selKey: 'none' })).toMatchObject({ moveKey: 'F8', selKey: 'none' })
    expect(pick({ moveKey: 'KeyA', selKey: 3 })).toEqual({})
    expect(['none', 'F10', 'F11', 'F0'].map(isModeKey)).toEqual([true, true, false, false])
  })
  it('간이 이동 화살표 = 이동 모드 키 말고 다른 수식키 없이', () => {
    const e = (m = {}) => ({ code: 'ArrowUp', ...NO, ...m })
    expect([isMoveArrow('AltLeft', e({ altKey: true })), isMoveArrow('AltLeft', e({ altKey: true, ctrlKey: true })), isMoveArrow('F8', e()), isMoveArrow('F8', e({ altKey: true })), isMoveArrow('Control', e({ ctrlKey: true })), isMoveArrow('none', e())]).toEqual([true, false, true, false, true, false])
  })
  it('터미널 머리 띠 안내', () => {
    expect(deskKeysText({ move: 'AltLeft', sel: 'Control' })).toBe('왼쪽 Alt·Ctrl 길게·두 번, 왼쪽 Alt+화살표')
    expect(deskKeysText({ move: 'none', sel: 'F8' })).toBe('F8 길게·두 번')
    expect(deskKeysText({ move: 'none', sel: 'none' })).toBe('')
  })
})

describe('바꾼 모드 키로 길게·두 번', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())
  function setup(keys: ModeKeys, opt: { plain?: boolean; chord?: boolean } = {}) {
    const on = new Map<string, (e?: unknown) => void>()
    const add = (k: string, f: (e?: unknown) => void) => on.set(k, f)
    const win = { addEventListener: add, removeEventListener: () => {}, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (t: number) => clearTimeout(t) }
    let s: KeyHold = HOLD_IDLE, stopped = 0
    const fired: string[] = []
    watchKeyHold((n) => (s = n), { keys: () => keys, plain: () => !!opt.plain, chord: () => !!opt.chord, fire: (k) => fired.push(k) }, win as never, { visibilityState: 'visible', addEventListener: add } as never)
    const ev = (type: string, code: string, m = {}) =>
      on.get(type)!({ type, code, key: code.startsWith('Control') ? 'Control' : code, ...NO, ctrlKey: code.startsWith('Control'), repeat: false, timeStamp: Date.now(), preventDefault: () => {}, stopImmediatePropagation: () => stopped++, ...m })
    return { ev, fired, mouse: () => on.get('pointerdown')!({ type: 'pointerdown', pointerId: 1 }), state: () => s, stopped: () => stopped }
  }

  it('F키 = 다 차면 바로 전환, 자동 반복까지 터미널로 안 보냄. 바꾼 뒤 옛 키(Alt)는 안 받음', () => {
    const a = setup({ move: 'F8', sel: 'Control' })
    a.ev('keydown', 'F8')
    a.ev('keydown', 'F8', { repeat: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.fired).toEqual(['move'])
    expect(a.stopped()).toBe(2)
    a.ev('keyup', 'F8')
    a.ev('keydown', 'AltLeft', { altKey: true })
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect(a.fired).toEqual(['move'])
    a.ev('keydown', 'F8', { ctrlKey: true }) // Ctrl+F8 = 그대로 지나감
    expect(a.stopped()).toBe(2)
  })
  it('이동 모드 키 = Ctrl: 뗄 때 전환, 다 찬 뒤 마우스를 쓰면 전환 없이 간이 이동', () => {
    const a = setup({ move: 'ControlLeft', sel: 'AltLeft' })
    a.ev('keydown', 'ControlLeft')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    expect([a.fired.length, a.state().ready]).toEqual([0, true])
    a.mouse()
    expect(a.state()).toMatchObject({ key: 'move', used: true, ready: false })
    a.ev('keyup', 'ControlLeft')
    expect(a.fired).toEqual([])
    a.ev('keydown', 'ControlRight')
    expect(a.state()).toEqual(HOLD_IDLE)
  })
  it('이동 모드 키 = Ctrl: 디렉토리 칸의 Ctrl+누름(plain)은 간이 이동이 아님', () => {
    const a = setup({ move: 'Control', sel: 'none' }, { plain: true })
    a.ev('keydown', 'ControlLeft')
    a.mouse()
    expect(a.state()).toEqual(HOLD_IDLE)
  })
  it('다 찬 Ctrl에 화살표(chord) = 뗄 때 전환 없음', () => {
    const a = setup({ move: 'Control', sel: 'none' }, { chord: true })
    a.ev('keydown', 'ControlLeft')
    vi.advanceTimersByTime(HOLD_FIRE_MS)
    a.ev('keydown', 'ArrowRight', { ctrlKey: true })
    a.ev('keyup', 'ArrowRight', { ctrlKey: true })
    a.ev('keyup', 'ControlLeft', { ctrlKey: false })
    expect(a.fired).toEqual([])
  })
  it('사용 안 함 = 아무 키도 안 받음', () => {
    const a = setup({ move: 'none', sel: 'none' })
    for (const c of ['AltLeft', 'ControlLeft']) (a.ev('keydown', c), vi.advanceTimersByTime(HOLD_SHOW_MS * 5), a.ev('keyup', c))
    expect(a.fired).toEqual([])
  })
})

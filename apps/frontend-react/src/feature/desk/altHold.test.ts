import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ALT_SHOW_MS, watchAltHold, type AltHold } from './altHold'

function setup() {
  const on = new Map<string, (e?: unknown) => void>()
  const add = (k: string, f: (e?: unknown) => void) => on.set(k, f)
  const doc = { visibilityState: 'visible', addEventListener: add, removeEventListener: () => {} }
  const win = { addEventListener: add, removeEventListener: () => {}, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (t: number) => clearTimeout(t) }
  const log: AltHold[] = []
  const opt = { skip: (_e: KeyboardEvent) => false, cancel: () => {} }
  const stop = watchAltHold((s) => log.push(s), { skip: (e) => opt.skip(e), bindCancel: (c) => (opt.cancel = c) }, win as never, doc as never)
  let prevented = 0
  const key = (type: 'keydown' | 'keyup', k: string, m: { code?: string; ctrlKey?: boolean; shiftKey?: boolean; metaKey?: boolean; repeat?: boolean } = {}) =>
    on.get(type)!({ key: k, code: k === 'Alt' ? 'AltLeft' : '', ctrlKey: false, shiftKey: false, metaKey: false, repeat: false, ...m, preventDefault: () => prevented++ })
  const last = () => log[log.length - 1] ?? { held: false, shown: false }
  return { on, doc, log, key, last, stop, opt, prevented: () => prevented }
}

describe('watchAltHold (Alt 누르는 동안 카메라 모드)', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('Alt 누름 = 바로 held, 0.2초 뒤 shown, 떼면 둘 다 꺼짐', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    expect(a.last()).toEqual({ held: true, shown: false })
    vi.advanceTimersByTime(ALT_SHOW_MS)
    expect(a.last()).toEqual({ held: true, shown: true })
    a.key('keyup', 'Alt')
    expect(a.last()).toEqual({ held: false, shown: false })
    expect(a.prevented()).toBe(2) // Windows 메뉴 포커스 막기
  })

  it('짧게 눌렀다 떼면 화면 표시 없음', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(100)
    a.key('keyup', 'Alt')
    vi.advanceTimersByTime(500)
    expect(a.log.some((s) => s.shown)).toBe(false)
  })

  it('Alt+다른 키(터미널 Alt+B) = 취소, 자동 반복으로 다시 안 켜짐', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    a.key('keydown', 'b')
    expect(a.last()).toEqual({ held: false, shown: false })
    a.key('keydown', 'Alt', { repeat: true })
    vi.advanceTimersByTime(500)
    expect(a.last()).toEqual({ held: false, shown: false })
  })

  it('Ctrl·Shift·Meta와 같이 = 제외(Ctrl+Alt 카드 이동)', () => {
    const a = setup()
    a.key('keydown', 'Alt', { ctrlKey: true })
    a.key('keydown', 'Alt', { shiftKey: true })
    a.key('keydown', 'Alt', { metaKey: true })
    expect(a.log).toEqual([])
    a.key('keydown', 'Alt')
    a.key('keydown', 'Control', { ctrlKey: true })
    expect(a.last()).toEqual({ held: false, shown: false })
  })

  it('오른쪽 Alt(한/영·AltGr) = 안 받고 기본 동작도 안 막음', () => {
    const a = setup()
    a.key('keydown', 'Alt', { code: 'AltRight' })
    a.key('keyup', 'Alt', { code: 'AltRight' })
    expect(a.log).toEqual([])
    expect(a.prevented()).toBe(0)
  })

  it('skip(탁자 단축키를 끈 터미널) = 안 받음', () => {
    const a = setup()
    a.opt.skip = () => true
    a.key('keydown', 'Alt')
    expect(a.log).toEqual([])
  })

  it('cancel(알약 X) = 끄고, 누른 채 자동 반복으로 다시 안 켜짐', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(ALT_SHOW_MS)
    a.opt.cancel()
    expect(a.last()).toEqual({ held: false, shown: false })
    a.key('keydown', 'Alt', { repeat: true })
    expect(a.last()).toEqual({ held: false, shown: false })
    a.key('keyup', 'Alt')
    a.key('keydown', 'Alt')
    expect(a.last()).toEqual({ held: true, shown: false })
  })

  it('창이 포커스를 잃거나 숨으면 끔(Alt+Tab)', () => {
    const a = setup()
    a.key('keydown', 'Alt')
    a.on.get('blur')!()
    expect(a.last()).toEqual({ held: false, shown: false })
    a.key('keydown', 'Alt')
    vi.advanceTimersByTime(ALT_SHOW_MS)
    a.doc.visibilityState = 'hidden'
    a.on.get('visibilitychange')!()
    expect(a.last()).toEqual({ held: false, shown: false })
  })
})

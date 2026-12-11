import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FlingMotion } from './fling'
import { attachGestures, sizeAccel, wheelAccel, wheelGain, type GestureHandlers, type GestureOptions } from './gesture'

// GP1(판정 엔진) 상태 기계 검사. DOM 없이 가짜 요소로: closest는 쉼표 목록 중 `[속성]`·태그 이름 꼴만 본다
class FakeEl {
  tag = ''
  scrollTop = 0
  scrollHeight = 0
  clientHeight = 0
  offsetHeight = 0
  constructor(public attrs: Record<string, string> = {}, public parent?: FakeEl) {}
  closest(sel: string) {
    const parts = sel.split(',').map((x) => x.trim())
    const hit = (e: FakeEl) => parts.some((s) => {
      const a = /^\[([\w-]+)\]$/.exec(s)?.[1]
      return a ? a in e.attrs : /^\w+$/.test(s) && s === e.tag
    })
    for (let e: FakeEl | undefined = this; e; e = e.parent) if (hit(e)) return e
    return null
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 0, height: this.offsetHeight }
  }
  getAttribute(n: string) {
    return this.attrs[n] ?? null
  }
}

type Ev = { pointerId: number; clientX: number; clientY: number; target: unknown; pointerType: string; button: number; altKey?: boolean; timeStamp?: number; preventDefault(): void; stopPropagation(): void }
function setup(opt: GestureOptions = {}, holdResult = true, q = 1) {
  const on = new Map<string, (e: Ev) => void>()
  // capture 리스너는 'k:c'로 따로 둔다(휠-C 거품·capture 둘 다 다는 휠)
  const host = { addEventListener: (k: string, f: (e: Ev) => void, o?: boolean | { capture?: boolean }) => on.set(o === true || (typeof o === 'object' && o.capture) ? `${k}:c` : k, f), removeEventListener: () => {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100 * q }), setPointerCapture: () => {}, contains: () => true, offsetWidth: 100 }
  const log: string[] = [], zooms: number[] = [], ends: { x: number; y: number }[] = [], drops: (FlingMotion | undefined)[] = []
  const size: { res: 'size' | 'end' | undefined; at?: { x: number; y: number } } = { res: 'size' } // TR1: sizeStart가 돌려줄 값 · TR2: 받은 첫 손가락 자리
  const h: GestureHandlers = {
    down: (dbl) => log.push(dbl ? 'down2' : 'down'),
    release: () => log.push('release'),
    pressStart: (id, _t, _a, _touch, dbl) => log.push(`pressStart${dbl ? '2' : ''}:${id ?? '-'}`),
    pressEnd: () => log.push('pressEnd'),
    hold: (id) => (log.push(`hold:${id ?? '-'}`), holdResult),
    holdMove: (at) => log.push(`holdMove:${at.x},${at.y}`),
    holdEnd: (at, cancel) => log.push(`holdEnd:${at.x},${at.y}${cancel ? ':cancel' : ''}`),
    lift: (id) => log.push(`lift:${id}`),
    dragMove: () => log.push('dragMove'),
    drop: (m) => (drops.push(m), log.push('drop')),
    tap: (id) => log.push(`tap:${id ?? '-'}`),
    dblTap: (id) => log.push(`dblTap:${id ?? '-'}`),
    pan: (dx, dy) => log.push(q === 1 ? 'pan' : `pan:${dx},${dy}`),
    panEnd: (v) => (ends.push(v), log.push('panEnd')),
    zoom: (f) => (zooms.push(f), log.push('zoom')),
    resizeStart: (id, c) => log.push(`resizeStart:${id}:${c}`),
    resizeMove: (dx, dy) => log.push(`resizeMove:${dx},${dy}`),
    resizeEnd: () => log.push('resizeEnd'),
    sizeStart: (id, at) => (log.push(`sizeStart:${id ?? '-'}`), (size.at = at), size.res),
    rectMove: (a, b, pick) => log.push(`${pick ? 'pick' : 'rect'}:${b.x - a.x},${b.y - a.y}`),
    rectEnd: (a, b, cancel, pick) => log.push(`${pick ? 'pick' : 'rect'}End:${b.x - a.x},${b.y - a.y}${cancel ? ':cancel' : ''}`),
  }
  attachGestures(host as unknown as HTMLElement, h, opt)
  const ev = (x: number, y: number, target: unknown, id = 1): Ev => ({ pointerId: id, clientX: x, clientY: y, target, pointerType: 'touch', button: 0, preventDefault: () => {}, stopPropagation: () => {} })
  const fire = (k: string, e: Ev) => on.get(k)!(e)
  const card = new FakeEl({ 'data-board-item': 'c1' })
  const bg = new FakeEl()
  return {
    log, card, bg, zooms, ends, drops, fire, size,
    down: (x: number, y: number, t: unknown = card, id = 1) => fire('pointerdown', ev(x, y, t, id)),
    move: (x: number, y: number, t: unknown = card, id = 1) => fire('pointermove', ev(x, y, t, id)),
    up: (x: number, y: number, t: unknown = card, id = 1) => fire('pointerup', ev(x, y, t, id)),
  }
}

describe('gesture GP1(판정 엔진)', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] })
    ;(globalThis as Record<string, unknown>).window = globalThis
    ;(globalThis as Record<string, unknown>).Element = FakeEl
  })
  afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()))
  const hold = { canHold: () => true }

  // 제스처-1(두 손가락 = 어디서든 탁자)
  it('첫 손가락은 카드, 둘째는 data-board-ui 위 = 탁자 확대', () => {
    const g = setup()
    const ui = new FakeEl({ 'data-board-ui': '' }, g.card)
    g.down(10, 10)
    g.down(50, 10, ui, 2)
    g.move(60, 10, ui, 2)
    vi.advanceTimersByTime(50) // 한 손가락만 움직이는 핀치 = 그 손가락 첫 움직임부터 PINCH_SAMPLE_MS 뒤 판정
    g.move(70, 10, ui, 2)
    expect(g.log).toContain('zoom')
    g.up(70, 10, ui, 2)
    g.up(10, 10)
    expect(g.log.at(-1)).toBe('release')
    expect(g.log).not.toContain('tap:c1')
  })
  it('두 손가락 다 data-board-ui 위 = 둘째가 닿을 때 보드가 둘 다 가져감', () => {
    const g = setup()
    const ui = new FakeEl({ 'data-board-ui': '' }, g.card)
    g.down(10, 10, ui)
    expect(g.log).toEqual([])
    g.down(50, 10, ui, 2)
    g.move(60, 10, ui, 2)
    vi.advanceTimersByTime(50)
    g.move(70, 10, ui, 2)
    expect(g.log.slice(0, 2)).toEqual(['down', 'zoom'])
    g.up(70, 10, ui, 2)
    g.up(10, 10, ui)
    expect(g.log.at(-1)).toBe('release')
  })
  it('data-board-ui 위 한 손가락을 뗀 뒤의 새 한 손가락 = 확대 아님', () => {
    const g = setup()
    const ui = new FakeEl({ 'data-board-ui': '' }, g.card)
    g.down(10, 10, ui)
    g.up(10, 10, ui)
    g.down(50, 10, ui, 2)
    g.move(70, 10, ui, 2)
    expect(g.log).toEqual([])
  })

  it('E1 탭: N 전에 움직이지 않고 떼면 탭, hold 없음', () => {
    const g = setup(hold)
    g.down(10, 10)
    vi.advanceTimersByTime(300)
    g.up(10, 10)
    vi.advanceTimersByTime(1000)
    expect(g.log).toEqual(['down', 'pressStart:c1', 'tap:c1', 'release'])
  })

  it('E3 드래그 유지: N 지나면 hold, 움직임·뗌은 holdMove·holdEnd, 탭 없음', () => {
    const g = setup(hold)
    g.down(10, 10)
    vi.advanceTimersByTime(600)
    g.move(60, 20)
    g.up(60, 20)
    expect(g.log).toEqual(['down', 'pressStart:c1', 'hold:c1', 'holdMove:60,20', 'holdEnd:60,20', 'release'])
  })

  it('holdMs 옵션 = 조절 패널 값', () => {
    const g = setup({ ...hold, holdMs: () => 900 })
    g.down(0, 0, g.bg)
    vi.advanceTimersByTime(700)
    expect(g.log).not.toContain('hold:-')
    vi.advanceTimersByTime(200)
    expect(g.log).toContain('hold:-')
  })

  it('메뉴 없는 보드(canHold 없음)·메뉴 빈 자리(hold false) = 오래 눌러도 탭', () => {
    const a = setup()
    a.down(10, 10)
    vi.advanceTimersByTime(2000)
    a.up(10, 10)
    expect(a.log).toEqual(['down', 'pressStart:c1', 'tap:c1', 'release'])
    const b = setup(hold, false)
    b.down(10, 10)
    vi.advanceTimersByTime(2000)
    b.up(10, 10)
    expect(b.log).toEqual(['down', 'pressStart:c1', 'hold:c1', 'tap:c1', 'release'])
  })

  it('E2 끌기: N 전에 8px 넘게 움직이면 화면 이동, 지시자 닫힘, 그 뒤 hold 없음', () => {
    const g = setup(hold)
    g.down(10, 10)
    g.move(30, 10)
    vi.advanceTimersByTime(1000)
    g.up(30, 10)
    expect(g.log).toEqual(['down', 'pressStart:c1', 'pressEnd', 'pan', 'panEnd', 'release'])
  })

  it('이동·크기 상태 항목(carry) = 누르고 움직이면 바로 끌기(400ms 없음)', () => {
    const g = setup({ ...hold, carry: (id) => id === 'c1' })
    g.down(10, 10)
    g.move(30, 10)
    g.up(30, 10)
    expect(g.log).toEqual(['down', 'pressStart:c1', 'pressEnd', 'lift:c1', 'dragMove', 'drop', 'release'])
  })

  it('FL-3: 끌기를 뗄 때 최근 구간 움직임을 drop에 넘김', () => {
    const g = setup({ ...hold, carry: (id) => id === 'c1' })
    g.down(10, 10)
    g.move(30, 10) // 끌기 시작 = 기록 처음
    for (let i = 1; i <= 5; i++) (vi.advanceTimersByTime(16), g.move(30 + i * 40, 10))
    g.up(230, 10)
    const m = g.drops[0]!
    expect(m.v).toBeCloseTo(2.5) // 200px / 80ms
    expect(m.dir).toEqual({ x: 1, y: 0 })
    expect(m.turn).toBe(0)
    expect(m.dist).toBe(220) // 누른 곳 10 -> 놓은 곳 230
  })

  it('FL-B3: 속도는 이벤트가 생긴 시각(timeStamp)으로 잼 — 몰려서·늦게 처리돼도 같음', () => {
    const g = setup({ ...hold, carry: (id) => id === 'c1' })
    const ev = (x: number, t: number) => ({ pointerId: 1, clientX: x, clientY: 10, target: g.card, pointerType: 'touch', button: 0, timeStamp: t, preventDefault: () => {}, stopPropagation: () => {} })
    g.fire('pointerdown', ev(10, 1000))
    g.fire('pointermove', ev(30, 1010))
    for (let i = 1; i <= 5; i++) g.fire('pointermove', ev(30 + i * 40, 1010 + i * 16)) // 처리 시계는 그대로 = 한꺼번에 처리됨
    vi.advanceTimersByTime(500) // 뗀 것을 한참 뒤에 처리 — 이벤트 시각으로는 마지막 움직임 바로 뒤
    g.fire('pointerup', ev(230, 1092))
    expect(g.drops[0]!.v).toBeCloseTo(2.5) // 200px / 80ms
    // 이벤트 시각으로 60ms 멈췄다 뗌 = 속도 0(처리 시계와 무관)
    g.fire('pointerdown', ev(10, 2000))
    g.fire('pointermove', ev(30, 2010))
    for (let i = 1; i <= 5; i++) g.fire('pointermove', ev(30 + i * 40, 2010 + i * 16))
    g.fire('pointerup', ev(230, 2090 + 60))
    expect(g.drops[1]!.v).toBe(0)
  })

  it('FL-3: 멈췄다 떼면 속도 0, 취소면 측정값 없음', () => {
    const g = setup({ ...hold, carry: (id) => id === 'c1' })
    g.down(10, 10)
    g.move(30, 10)
    for (let i = 1; i <= 5; i++) (vi.advanceTimersByTime(16), g.move(30 + i * 40, 10))
    vi.advanceTimersByTime(60)
    g.up(230, 10)
    expect(g.drops[0]!.v).toBe(0)
    g.down(10, 10)
    g.move(30, 10)
    for (let i = 1; i <= 5; i++) (vi.advanceTimersByTime(16), g.move(30 + i * 40, 10))
    g.fire('pointercancel', { pointerId: 1, clientX: 230, clientY: 10, target: g.card, pointerType: 'touch', button: 0, preventDefault: () => {}, stopPropagation: () => {} })
    expect(g.drops[1]).toBeUndefined()
    expect(g.drops).toHaveLength(2)
  })

  it('C4 Q8: carry에 누른 요소를 넘김(다른 항목으로 넘길지 사용처가 자리로 판단)', () => {
    const seen: unknown[] = []
    const g = setup({ ...hold, carry: (id, t) => (seen.push(t), id === 'c1') })
    g.down(10, 10)
    g.move(30, 10)
    g.up(30, 10)
    expect(seen[0]).not.toBeNull()
    expect(g.log).toContain('lift:c1')
  })

  it('크기 손잡이(이동·크기 상태 모서리 점) = 누르는 순간 크기 조절', () => {
    const g = setup(hold), handle = new FakeEl({ 'data-board-resize': 'c1', 'data-board-corner': 'se' })
    g.down(10, 10, handle)
    g.move(12, 10, handle)
    g.up(12, 10, handle)
    expect(g.log).toEqual(['down', 'resizeStart:c1:se', 'resizeMove:2,0', 'resizeEnd', 'release'])
  })

  it('CH1 꼭짓점 zone: 8px 넘게 움직이면 크기 조절(누른 곳부터 거리), 안 움직이고 떼면 바탕 탭', () => {
    const g = setup(hold), zone = new FakeEl({ 'data-board-resize': 'c1', 'data-board-corner': 'nw', 'data-board-zone': '' })
    g.down(10, 10, zone)
    g.move(30, 14, zone)
    g.move(40, 14, zone)
    g.up(40, 14, zone)
    expect(g.log).toEqual(['down', 'pressStart:-', 'pressEnd', 'resizeStart:c1:nw', 'resizeMove:20,4', 'resizeMove:30,4', 'resizeEnd', 'release'])
    const t = setup(hold)
    t.down(10, 10, zone)
    t.up(10, 10, zone)
    expect(t.log).toEqual(['down', 'pressStart:-', 'tap:-', 'release'])
  })

  it('E4 두 번 탭: 두 번째 누름 지시자, 끌면 확대, 끌지 않고 떼면 dblTap(DE2), 세 번째는 다시 첫 탭', () => {
    const g = setup(hold)
    g.down(10, 10)
    g.up(10, 10)
    g.down(15, 12)
    g.up(15, 12)
    g.down(15, 12)
    g.up(15, 12)
    expect(g.log).toEqual(['down', 'pressStart:c1', 'tap:c1', 'release', 'down2', 'pressStart2:c1', 'pressEnd', 'dblTap:c1', 'release', 'down', 'pressStart:c1', 'tap:c1', 'release'])
    const z = setup(hold)
    z.down(10, 10)
    z.up(10, 10)
    z.down(10, 10)
    z.move(10, 40)
    z.up(10, 40)
    expect(z.log.slice(4)).toEqual(['down2', 'pressStart2:c1', 'pressEnd', 'zoom', 'release'])
  })

  it('두 번 탭 끌기 방향: 아래로 끌면 첫 프레임부터 확대(배율 > 1)', () => {
    const g = setup(hold)
    g.down(10, 10)
    g.up(10, 10)
    g.down(10, 10)
    g.move(10, 30)
    g.move(10, 40)
    g.up(10, 40)
    expect(g.zooms.length).toBe(2)
    expect(g.zooms.every((f) => f > 1)).toBe(true)
  })

  it('두 번 탭 판정 시간·거리 밖이면 새 첫 탭', () => {
    const g = setup({ ...hold, dblMs: () => 200 })
    g.down(10, 10)
    g.up(10, 10)
    vi.advanceTimersByTime(250)
    g.down(10, 10)
    g.up(10, 10)
    g.down(100, 100)
    g.up(100, 100)
    expect(g.log.filter((x) => x.startsWith('tap'))).toHaveLength(3)
  })

  // SB1(스크롤 칸 안 버튼 끌기): 운영 보드 유저 목록 줄 = 버튼
  const list = (over: boolean) => {
    const sc = new FakeEl({ 'data-board-scroll': '' })
    Object.assign(sc, { scrollTop: 50, scrollHeight: over ? 300 : 100, clientHeight: 100, offsetHeight: 100 })
    const btn = new FakeEl({}, sc)
    btn.tag = 'button'
    return { sc, btn }
  }

  it('SB1 넘치는 스크롤 칸 안 버튼: 끌면 그 칸 스크롤(보드 이동 없음), 탭은 버튼에 맡김', () => {
    const g = setup(hold), { sc, btn } = list(true)
    g.down(10, 60, btn)
    g.move(10, 30, btn)
    g.up(10, 30, btn)
    expect(sc.scrollTop).toBe(80)
    expect(g.log).not.toContain('pan')
    expect(g.log.some((x) => x.startsWith('tap'))).toBe(false)
    const t = setup(hold)
    t.down(10, 60, btn)
    t.up(10, 60, btn)
    expect(t.log.some((x) => x.startsWith('tap') || x.startsWith('pressStart'))).toBe(false)
  })

  it('SB1 안 넘치는 칸 안 버튼 = 그대로 보드가 안 잡음', () => {
    const g = setup(hold), { sc, btn } = list(false)
    g.down(10, 60, btn)
    g.move(10, 30, btn)
    g.up(10, 30, btn)
    expect(sc.scrollTop).toBe(50)
    expect(g.log).toEqual([])
  })
})

describe('gesture GT1(탁자 위 창 안 보드)', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] })
    ;(globalThis as Record<string, unknown>).window = globalThis
    ;(globalThis as Record<string, unknown>).Element = FakeEl
  })
  afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()))

  it('안쪽 보드(data-board-host) 소속 누름은 무시', () => {
    const g = setup()
    const inner = new FakeEl({ 'data-board-item': 'x' }, new FakeEl({ 'data-board-host': '' }))
    g.down(10, 10, inner)
    g.move(40, 40, inner)
    g.up(40, 40, inner)
    expect(g.log).toEqual([])
  })

  it('부모가 2배로 확대돼 있으면 화면 px를 2로 나눠 보드 px로', () => {
    const g = setup({}, true, 2)
    g.down(0, 0, g.bg)
    g.move(40, 0, g.bg)
    expect(g.log).toContain('pan:20,0')
  })

  // 관성 튕김 막기(2026-12-04): 두 손가락 중 하나를 먼저 떼고 바로 나머지도 떼면 관성 없음
  const speed = (v: { x: number; y: number } | undefined) => Math.hypot(v?.x ?? 0, v?.y ?? 0)
  it('핀치 중 한 손가락을 먼저 떼고 몇 ms 안에 나머지도 뗌 = 관성 0', () => {
    const g = setup()
    g.down(10, 10, g.bg)
    g.down(50, 10, g.bg, 2)
    vi.advanceTimersByTime(16)
    g.move(80, 10, g.bg, 2)
    g.up(10, 10, g.bg)
    for (let i = 1; i <= 5; i++) (vi.advanceTimersByTime(16), g.move(80 + i * 20, 10, g.bg, 2))
    g.up(180, 10, g.bg, 2)
    expect(g.log).toContain('panEnd')
    expect(speed(g.ends.at(-1))).toBe(0)
  })
  it('핀치 뒤 남은 손가락으로 150ms 넘게 끌어 튕김 = 관성 있음', () => {
    const g = setup()
    g.down(10, 10, g.bg)
    g.down(50, 10, g.bg, 2)
    g.up(10, 10, g.bg)
    for (let i = 1; i <= 12; i++) (vi.advanceTimersByTime(16), g.move(50 + i * 20, 10, g.bg, 2))
    g.up(290, 10, g.bg, 2)
    expect(speed(g.ends.at(-1))).toBeGreaterThan(500)
  })
  it('한 손가락 끌기: 기록이 20ms보다 짧으면 속도 0, 길면 속도 있음', () => {
    const g = setup()
    g.down(10, 10, g.bg)
    vi.advanceTimersByTime(5)
    g.move(30, 10, g.bg)
    vi.advanceTimersByTime(5)
    g.move(40, 10, g.bg)
    g.up(40, 10, g.bg)
    expect(speed(g.ends.at(-1))).toBe(0)
    vi.advanceTimersByTime(500)
    g.down(10, 10, g.bg)
    for (let i = 1; i <= 4; i++) (vi.advanceTimersByTime(10), g.move(10 + i * 15, 10, g.bg))
    g.up(70, 10, g.bg)
    expect(speed(g.ends.at(-1))).toBeGreaterThan(500)
  })

  // 휠-B(탁자 끌기): 휠 버튼·Alt+왼쪽 = 카드 몸통(data-board-ui)·글자 칸 위에서도 화면 이동
  const mouse = (x: number, y: number, target: unknown, button: number, altKey = false): Ev =>
    ({ pointerId: 9, clientX: x, clientY: y, target, pointerType: 'mouse', button, altKey, preventDefault: () => {}, stopPropagation: () => {} })
  it('휠 버튼 끌기 = 카드 몸통 위에서도 화면 이동, 떼도 탭 없음', () => {
    const g = setup({ canHold: () => true })
    const ui = new FakeEl({ 'data-board-ui': '' }, g.card)
    g.fire('pointerdown', mouse(10, 10, ui, 1))
    g.fire('pointermove', mouse(30, 10, ui, 1))
    g.fire('pointerup', mouse(30, 10, ui, 1))
    expect(g.log).toEqual(['down', 'pan', 'panEnd', 'release'])
  })
  it('Alt+왼쪽 끌기 = 글 편집 칸 위에서도 화면 이동 / Alt 없으면 보드가 안 받음', () => {
    const g = setup()
    const ta = new FakeEl({}, g.card)
    ta.tag = 'textarea'
    g.fire('pointerdown', mouse(10, 10, ta, 0, true))
    g.fire('pointermove', mouse(30, 10, ta, 0, true))
    g.fire('pointerup', mouse(30, 10, ta, 0, true))
    expect(g.log).toEqual(['down', 'pan', 'panEnd', 'release'])
    g.log.length = 0
    g.fire('pointerdown', mouse(10, 10, ta, 0))
    g.fire('pointermove', mouse(30, 10, ta, 0))
    expect(g.log).toEqual([])
  })

  // 휠-A(Ctrl+휠 양): 마우스 휠 한 칸은 Ctrl이 있어도 같은 배율, 작은 값(터치패드 핀치)만 크게
  it('wheelGain: Ctrl+마우스 휠 = 그냥 휠, 터치패드 핀치만 큰 배율', () => {
    const plain = wheelGain({ ctrlKey: false, deltaMode: 0, deltaY: 100 })
    expect(wheelGain({ ctrlKey: true, deltaMode: 0, deltaY: 100 })).toBe(plain)
    expect(wheelGain({ ctrlKey: true, deltaMode: 0, deltaY: -120 })).toBe(plain)
    expect(wheelGain({ ctrlKey: true, deltaMode: 1, deltaY: 3 })).toBe(plain)
    expect(wheelGain({ ctrlKey: true, deltaMode: 0, deltaY: 4.5 })).toBeGreaterThan(plain)
    // Q5(40 경계): 값이 커질수록 한 번 확대량이 줄지 않음
    let prev = 0
    for (let d = 0.5; d <= 300; d += 0.5) {
      const amt = d * wheelGain({ ctrlKey: true, deltaMode: 0, deltaY: d })
      expect(amt).toBeGreaterThanOrEqual(prev - 1e-12)
      prev = amt
    }
  })

  // 휠-C(카드 위 Ctrl+휠): capture 단계에서 먼저 받아 탁자 확대(카드 안 요소가 휠을 멈춰도)
  const wheel = (target: unknown, ctrlKey: boolean, altKey = false) => {
    const e = { target, ctrlKey, altKey, deltaMode: 0, deltaY: 100, deltaX: 0, timeStamp: 0, clientX: 10, clientY: 10, stopped: false, preventDefault: () => {}, stopPropagation: () => void (e.stopped = true) }
    return e
  }
  it('Ctrl+휠: 카드 안에서는 capture에서 확대하고 멈춤 / 창 안·Ctrl 없음은 capture가 안 받음', () => {
    const g = setup()
    const inner = new FakeEl({}, new FakeEl({ 'data-board-ui': '' }, g.card))
    const e1 = wheel(inner, true)
    g.fire('wheel:c', e1 as unknown as Ev)
    expect(g.zooms).toHaveLength(1)
    expect(e1.stopped).toBe(true)
    const win = new FakeEl({}, new FakeEl({ 'data-board-window': '' }))
    const e2 = wheel(win, true)
    g.fire('wheel:c', e2 as unknown as Ev)
    const e3 = wheel(inner, false)
    g.fire('wheel:c', e3 as unknown as Ev)
    expect(g.zooms).toHaveLength(1)
    expect(e2.stopped || e3.stopped).toBe(false)
  })
  it('Alt+휠: 카드 안에서도 탁자 확대, 양은 그냥 휠과 같음', () => {
    const g = setup()
    const inner = new FakeEl({}, new FakeEl({ 'data-board-ui': '' }, g.card))
    const e = wheel(inner, false, true)
    g.fire('wheel:c', e as unknown as Ev)
    expect(e.stopped).toBe(true)
    expect(g.zooms[0]).toBeCloseTo(1 / 1.08) // 한 칸만 = 약 8%(WA1)
  })
  // 작업 9 휠 가속(WA1~WA3)
  it('휠 가속: 한 칸 = 8%, 빠르게 연달아 = 점점 커져 최대 30%, 방향 바뀜·쉼 = 처음부터', () => {
    const a = wheelAccel()
    expect(Math.exp(a(100, 0))).toBeCloseTo(1.08)
    expect(Math.exp(a(100, 1000))).toBeCloseTo(1.08) // 1초에 한 칸 = 그대로
    const fast = wheelAccel(), steps = [0, 30, 60, 90, 120, 150].map((t) => fast(100, t))
    steps.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(steps[i]))
    expect(Math.exp(steps[5])).toBeCloseTo(1.3)
    expect(Math.exp(fast(-100, 170))).toBeCloseTo(1 / 1.08) // 방향 바뀜
    const rest = wheelAccel()
    ;[0, 30, 60, 90].forEach((t) => rest(100, t))
    expect(Math.exp(rest(100, 400))).toBeCloseTo(1.08) // 0.25초 넘게 쉼
  })
  it('WT2: Ctrl+마우스 휠 한 칸이 53으로 와도 가속 규칙(핀치 아님)', () => {
    const g = setup()
    const inner = new FakeEl({}, new FakeEl({ 'data-board-ui': '' }, g.card))
    g.fire('wheel:c', { ...wheel(inner, true), deltaY: 53 } as unknown as Ev)
    expect(g.zooms[0]).toBeCloseTo(Math.exp(-53 * Math.log(1.08) / 100))
  })
  it('터치패드 핀치(작은 Ctrl+휠)는 가속 없이 그대로', () => {
    const g = setup()
    const inner = new FakeEl({}, new FakeEl({ 'data-board-ui': '' }, g.card))
    const e = { ...wheel(inner, true), deltaY: 4 }
    g.fire('wheel:c', e as unknown as Ev)
    expect(g.zooms[0]).toBeCloseTo(Math.exp(-4 * wheelGain({ ctrlKey: true, deltaMode: 0, deltaY: 4 })))
  })
  // Q6(두 손가락 끌기 관성): 두 손가락으로 끌다 거의 같이 뗌 = 가운데 점 속도로 관성 / Q7(확대 중 관성): 배율이 바뀌던 중이면 0
  it('두 손가락으로 끌다 같이 뗌 = 관성 있음', () => {
    const g = setup()
    g.down(10, 10, g.bg)
    g.down(50, 10, g.bg, 2)
    for (let i = 1; i <= 6; i++) {
      vi.advanceTimersByTime(16)
      g.move(10 + i * 20, 10, g.bg)
      g.move(50 + i * 20, 10, g.bg, 2)
    }
    g.up(130, 10, g.bg)
    vi.advanceTimersByTime(30)
    g.up(170, 10, g.bg, 2)
    expect(speed(g.ends.at(-1))).toBeGreaterThan(500)
  })
  // Q8(판정 고정)·Q9(확대 중 이동): 처음 움직임으로 이동만/확대·축소만을 정하고 다 뗄 때까지 고정
  it('벌리기로 시작 = 확대·축소만(이동 없음), 같이 떼도 관성 0', () => {
    const g = setup()
    g.down(10, 10, g.bg)
    g.down(50, 10, g.bg, 2)
    for (let i = 1; i <= 6; i++) {
      vi.advanceTimersByTime(16)
      g.move(10 - i * 5, 10, g.bg)
      g.move(50 + i * 25, 10, g.bg, 2) // 가운데 점도 오른쪽으로 감
    }
    g.up(-20, 10, g.bg)
    vi.advanceTimersByTime(30)
    g.up(200, 10, g.bg, 2)
    expect(g.zooms.length).toBeGreaterThan(0)
    expect(g.log).not.toContain('pan')
    expect(speed(g.ends.at(-1))).toBe(0)
  })
  it('나란히 끌기로 시작 = 이동만, 뒤에 손가락 사이가 벌어져도 확대 없음', () => {
    const g = setup()
    g.down(10, 10, g.bg)
    g.down(50, 10, g.bg, 2)
    for (let i = 1; i <= 3; i++) {
      vi.advanceTimersByTime(16)
      g.move(10 + i * 20, 10, g.bg)
      g.move(50 + i * 20, 10, g.bg, 2)
    }
    for (let i = 1; i <= 3; i++) {
      vi.advanceTimersByTime(16)
      g.move(70 - i * 20, 10, g.bg)
      g.move(110 + i * 20, 10, g.bg, 2)
    }
    expect(g.log).toContain('pan')
    expect(g.zooms).toEqual([])
  })
  it('판정 전(DECIDE_PX 16 안) 움직임은 화면을 안 움직이고, 정해지는 순간 시작부터의 움직임을 한 번에', () => {
    const g = setup()
    g.down(10, 10, g.bg)
    g.down(50, 10, g.bg, 2)
    vi.advanceTimersByTime(16)
    g.move(14, 10, g.bg)
    g.move(54, 10, g.bg, 2)
    expect(g.log).toEqual(['down', 'pressStart:-', 'pressEnd'])
    vi.advanceTimersByTime(16)
    g.move(28, 10, g.bg)
    g.move(68, 10, g.bg, 2)
    expect(g.log).toEqual(['down', 'pressStart:-', 'pressEnd', 'pan'])
  })
  it('핀치 시작 뒤 첫 움직임이 늦게 와도 반쪽 상태(한 손가락만 움직임)로 판정하지 않음', () => {
    const g = setup()
    g.down(10, 10, g.bg)
    g.down(50, 10, g.bg, 2)
    vi.advanceTimersByTime(60)
    g.move(40, 10, g.bg) // 나란히 끌기의 반쪽: 이것만 보면 거리 변화(30) > 가운데 점(15)
    vi.advanceTimersByTime(10)
    g.move(80, 10, g.bg, 2)
    expect(g.log).toContain('pan')
    expect(g.zooms).toEqual([])
  })
})

// 카메라 모드(12-05, REF-camera-mode.md): 카드 위도 바탕 누름, 탭 = 아무 일 없음, 두 번 탭 끌기 = 세로면 확대·아니면 영역
describe('gesture 카메라 모드', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] })
    ;(globalThis as Record<string, unknown>).window = globalThis
    ;(globalThis as Record<string, unknown>).Element = FakeEl
  })
  afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()))
  const cam = (o: GestureOptions = {}) => ({ camera: () => true, canHold: () => true, ...o })
  const dbl = (g: ReturnType<typeof setup>, t: unknown) => {
    g.down(50, 50, t)
    g.up(50, 50, t)
    g.down(50, 50, t)
  }

  it('카드 몸통(data-board-ui) 위 탭 = 보드가 가져가되 탭·고르기 없음', () => {
    const g = setup(cam())
    const body = new FakeEl({ 'data-board-ui': '' }, g.card)
    g.down(10, 10, body)
    g.up(10, 10, body)
    expect(g.log).toEqual(['down', 'pressStart:-', 'pressEnd', 'release'])
  })

  it('카메라 모드 누름 뒤 click은 먹음(터치 탭이 카드 단추를 누르지 않게)', () => {
    const g = setup(cam())
    const btn = new FakeEl({}, g.card)
    g.down(10, 10, btn)
    g.up(10, 10, btn)
    let eaten = 0
    g.fire('click:c', { ...{ pointerId: 1, clientX: 10, clientY: 10, target: btn, pointerType: 'touch', button: 0 }, preventDefault: () => eaten++, stopPropagation: () => eaten++ })
    expect(eaten).toBe(2)
  })

  it('Alt 누른 마우스 = Alt 끌기보다 카메라 모드 먼저(두 번 누르기 옆 끌기 = 영역)', () => {
    const g = setup(cam())
    const m = (k: string, x: number) => g.fire(k, { pointerId: 1, clientX: x, clientY: 50, target: g.card, pointerType: 'mouse', button: 0, altKey: true, preventDefault: () => {}, stopPropagation: () => {} })
    m('pointerdown', 50)
    m('pointerup', 50)
    m('pointerdown', 50)
    m('pointermove', 80)
    m('pointerup', 80)
    expect(g.log.some((x) => x.startsWith('rectEnd'))).toBe(true)
  })

  it('카드 위 끌기 = 화면 이동(카드 끌기·스크롤 아님)', () => {
    const g = setup(cam({ carry: () => true }))
    const body = new FakeEl({ 'data-board-ui': '' }, g.card)
    g.down(10, 10, body)
    g.move(40, 10, body)
    g.up(40, 10, body)
    expect(g.log).toContain('pan')
    expect(g.log.some((x) => x.startsWith('lift'))).toBe(false)
  })

  it('카드 밖 data-board-ui(창·손잡이) = 가져가지 않음', () => {
    const g = setup(cam())
    const chrome = new FakeEl({ 'data-board-ui': '' })
    g.down(10, 10, chrome)
    expect(g.log).toEqual([])
  })

  it('두 번 탭 후 옆으로 끌기 = 영역 그리기(확대 없음), 뗄 때 rectEnd', () => {
    const g = setup(cam())
    dbl(g, g.card)
    g.move(68, 55)
    g.move(150, 120)
    g.up(150, 120)
    expect(g.zooms).toEqual([])
    expect(g.log).toContain('rect:18,5')
    expect(g.log).toContain('rectEnd:100,70')
    expect(g.log.some((x) => x.startsWith('dblTap'))).toBe(false)
  })

  it('두 번 탭 후 세로(35° 안)로 끌기 = 확대, 그 뒤 옆으로 가도 확대 고정', () => {
    const g = setup(cam())
    dbl(g, g.card)
    g.move(53, 67)
    g.move(120, 70)
    g.up(120, 70)
    expect(g.zooms.length).toBe(2)
    expect(g.log.some((x) => x.startsWith('rect'))).toBe(false)
  })

  it('판정 전(DECIDE_PX 16 안)은 아무것도 안 함', () => {
    const g = setup(cam())
    dbl(g, g.card)
    g.move(57, 55)
    expect(g.zooms).toEqual([])
    expect(g.log.some((x) => x.startsWith('rect') || x === 'pan')).toBe(false)
  })

  it('[영역] 켜짐 = 한 번 끌기로 영역', () => {
    const g = setup(cam({ rectArmed: () => true }))
    g.down(10, 10)
    g.move(60, 40)
    g.up(60, 40)
    expect(g.log).toContain('rectEnd:50,30')
    expect(g.log).not.toContain('pan')
  })

  it('길게 누르기 = 탁자 메뉴(카드 위여도 바탕 메뉴)', () => {
    const g = setup(cam())
    g.down(10, 10)
    vi.advanceTimersByTime(500)
    expect(g.log).toContain('hold:-')
  })

  it('그냥 휠도 카드 안 스크롤 칸보다 먼저 탁자 확대', () => {
    const g = setup(cam())
    const sc = new FakeEl({ 'data-board-scroll': '' }, g.card)
    let stopped = false
    const e = { target: sc, ctrlKey: false, altKey: false, deltaY: 100, deltaX: 0, deltaMode: 0, clientX: 0, clientY: 0, preventDefault: () => {}, stopPropagation: () => (stopped = true) }
    g.fire('wheel:c', e as unknown as Ev)
    expect(stopped).toBe(true)
    expect(g.zooms.length).toBe(1)
  })

  it('카메라 모드가 아니면 두 번 탭 옆 끌기 = 지금처럼 확대', () => {
    const g = setup({ canHold: () => true })
    dbl(g, g.card)
    g.move(80, 52)
    g.up(80, 52)
    expect(g.zooms.length).toBe(1)
    expect(g.log.some((x) => x.startsWith('rect'))).toBe(false)
  })
})

// 선택 모드(12-06, REF-select-mode.md): 카드 안 누름을 전부 가져감, 탭 = tap(id), 머리 띠(carry) 끌기 = 끌기, 그 밖 끌기 = 고르기 사각형
describe('gesture 선택 모드', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] })
    ;(globalThis as Record<string, unknown>).window = globalThis
    ;(globalThis as Record<string, unknown>).Element = FakeEl
  })
  afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()))
  // 머리 띠만 잡힘(탁자 canGrab)
  const sel = (o: GestureOptions = {}): GestureOptions => ({ select: () => true, canHold: () => true, carry: (_id, t) => !!(t as unknown as FakeEl | null)?.closest('[data-head]'), ...o })

  it('카드 몸통(data-board-ui) 탭 = tap(그 카드), 두 번 눌러도 두 번 탭 아님', () => {
    const g = setup(sel())
    const body = new FakeEl({ 'data-board-ui': '' }, g.card)
    g.down(10, 10, body)
    g.up(10, 10, body)
    g.down(10, 10, body)
    g.up(10, 10, body)
    expect(g.log).toEqual(['down', 'pressStart:c1', 'tap:c1', 'release', 'down', 'pressStart:c1', 'tap:c1', 'release'])
  })

  it('선택 모드 누름 뒤 click은 먹음', () => {
    const g = setup(sel())
    const btn = new FakeEl({}, g.card)
    g.down(10, 10, btn)
    g.up(10, 10, btn)
    let eaten = 0
    g.fire('click:c', { ...{ pointerId: 1, clientX: 10, clientY: 10, target: btn, pointerType: 'touch', button: 0 }, preventDefault: () => eaten++, stopPropagation: () => eaten++ })
    expect(eaten).toBe(2)
  })

  it('바탕 탭 = tap(-), 바탕 끌기 = 고르기 사각형(화면 이동 아님)', () => {
    const g = setup(sel())
    g.down(10, 10, g.bg)
    g.up(10, 10, g.bg)
    g.down(10, 10, g.bg)
    g.move(40, 30, g.bg)
    g.up(60, 50, g.bg)
    expect(g.log).toEqual(['down', 'pressStart:-', 'tap:-', 'release', 'down', 'pressStart:-', 'pressEnd', 'pick:30,20', 'pickEnd:30,20', 'release'])
  })

  it('카드 몸통 끌기 = 고르기 사각형(카드 끌기·스크롤 아님)', () => {
    const g = setup(sel())
    const body = new FakeEl({ 'data-board-ui': '', 'data-board-scroll': '' }, g.card)
    body.scrollHeight = 500
    body.clientHeight = 100
    g.down(10, 10, body)
    g.move(10, 60, body)
    g.up(10, 60, body)
    expect(g.log).toContain('pick:0,50')
    expect(g.log.some((x) => x === 'pan' || x.startsWith('lift'))).toBe(false)
  })

  it('머리 띠 끌기 = 카드 끌기(lift -> drop), 탭은 tap', () => {
    const g = setup(sel())
    const head = new FakeEl({ 'data-head': '' }, g.card)
    g.down(10, 10, head)
    g.move(40, 10, head)
    g.up(40, 10, head)
    expect(g.log).toEqual(['down', 'pressStart:c1', 'pressEnd', 'lift:c1', 'dragMove', 'drop', 'release'])
  })

  it('바탕을 누르고 있으면 hold(메뉴), 카드는 메뉴가 없으면 떼어서 tap', () => {
    const g = setup(sel())
    g.down(10, 10, g.bg)
    vi.advanceTimersByTime(450)
    g.up(10, 10, g.bg)
    expect(g.log).toContain('hold:-')
    const n = setup(sel(), false)
    n.down(10, 10)
    vi.advanceTimersByTime(450)
    n.up(10, 10)
    expect(n.log).toEqual(['down', 'pressStart:c1', 'hold:c1', 'tap:c1', 'release'])
  })

  it('카드 밖 data-board-ui(창·손잡이) = 가져가지 않음', () => {
    const g = setup(sel())
    g.down(10, 10, new FakeEl({ 'data-board-ui': '' }))
    expect(g.log).toEqual([])
  })

  it('카메라 모드가 같이 켜지면(Alt 누르는 중) 카메라가 먼저', () => {
    const g = setup(sel({ camera: () => true }))
    g.down(10, 10)
    g.move(40, 10)
    g.up(40, 10)
    expect(g.log).toContain('pan')
    expect(g.log.some((x) => x.startsWith('pick'))).toBe(false)
  })

  it('두 손가락 = 화면 이동·확대(사각형 아님)', () => {
    const g = setup(sel())
    g.down(10, 10, g.bg, 1)
    g.down(60, 10, g.bg, 2)
    g.move(10, 40, g.bg, 1)
    g.move(60, 40, g.bg, 2)
    g.up(10, 40, g.bg, 1)
    g.up(60, 40, g.bg, 2)
    expect(g.log).toContain('pan')
    expect(g.log.some((x) => x.startsWith('pick') || x.startsWith('tap'))).toBe(false)
  })
})

// 기본 모드 두 번 탭 끌기(dblRect, M1(들어가는 법)): 옆 = 고르기 사각형, 위아래 = 확대
describe('gesture 두 번 탭 옆 끌기 = 고르기', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] })
    ;(globalThis as Record<string, unknown>).window = globalThis
    ;(globalThis as Record<string, unknown>).Element = FakeEl
  })
  afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()))
  const dbl = (g: ReturnType<typeof setup>, t: unknown) => {
    g.down(50, 50, t)
    g.up(50, 50, t)
    g.down(50, 50, t)
  }

  it('옆으로 = 고르기 사각형(확대·두 번 탭 없음)', () => {
    const g = setup({ dblRect: () => true, canHold: () => true })
    dbl(g, g.bg)
    g.move(68, 55, g.bg)
    g.move(150, 120, g.bg)
    g.up(150, 120, g.bg)
    expect(g.zooms).toEqual([])
    expect(g.log).toContain('pick:18,5')
    expect(g.log).toContain('pickEnd:100,70')
    expect(g.log.some((x) => x.startsWith('dblTap'))).toBe(false)
  })

  it('위아래(35° 안) = 확대, 그 뒤 옆으로 가도 확대 고정', () => {
    const g = setup({ dblRect: () => true })
    dbl(g, g.bg)
    g.move(52, 70, g.bg)
    g.move(120, 90, g.bg)
    g.up(120, 90, g.bg)
    expect(g.zooms.length).toBe(2)
    expect(g.log.some((x) => x.startsWith('pick'))).toBe(false)
  })

  it('경계 35°: 세로에서 30° 비스듬히 = 확대, 40° = 사각형(12-08 20° -> 35°)', () => {
    const at = (deg: number) => [50 + 20 * Math.sin((deg * Math.PI) / 180), 50 + 20 * Math.cos((deg * Math.PI) / 180)] as const
    const z = setup({ dblRect: () => true })
    dbl(z, z.bg)
    z.move(...at(30), z.bg)
    expect(z.zooms.length).toBe(1)
    expect(z.log.some((x) => x.startsWith('pick'))).toBe(false)
    const r = setup({ dblRect: () => true, canHold: () => true })
    dbl(r, r.bg)
    r.move(...at(40), r.bg)
    expect(r.zooms).toEqual([])
    expect(r.log.some((x) => x.startsWith('pick:'))).toBe(true)
  })

  it('16px 전에는 정하지 않음, 끌지 않고 떼면 dblTap', () => {
    const g = setup({ dblRect: () => true })
    dbl(g, g.bg)
    g.move(59, 50, g.bg)
    expect(g.log.some((x) => x.startsWith('pick') || x === 'zoom')).toBe(false)
    g.up(59, 50, g.bg)
    expect(g.log).toContain('dblTap:-')
  })

  it('카메라 모드의 두 번 탭 옆 끌기는 그대로 영역(고르기 아님)', () => {
    const g = setup({ dblRect: () => true, camera: () => true })
    dbl(g, g.bg)
    g.move(90, 52, g.bg)
    g.up(90, 52, g.bg)
    expect(g.log).toContain('rectEnd:40,2')
    expect(g.log.some((x) => x.startsWith('pick'))).toBe(false)
  })

  // TR1(끌기 중 둘째 손가락 = 크기 조절, REF-card-touch.md)
  describe('TR1 두 손가락 크기 조절', () => {
    const hold = { canHold: () => true }
    const drag = () => {
      const g = setup({ ...hold, carry: (id) => id === 'c1' })
      g.down(100, 100)
      g.move(120, 100) // 8px 넘음 = 듦
      g.log.length = 0
      return g
    }
    const slow = () => vi.advanceTimersByTime(200) // 가속 없는 빠르기(1:1)

    it('둘째 손가락이 닿으면 sizeStart, 축마다 16px 문턱을 넘은 만큼만 크기가 바뀜', () => {
      const g = drag()
      g.down(200, 220, g.bg, 2)
      expect(g.log).toEqual(['sizeStart:c1'])
      slow(); g.move(210, 220, g.bg, 2) // 가로 10 = 문턱 안
      slow(); g.move(230, 220, g.bg, 2) // 가로 30 = 문턱을 뺀 14
      slow(); g.move(230, 250, g.bg, 2) // 세로 30 = 14, 가로는 그대로
      expect(g.log.slice(1)).toEqual(['resizeMove:0,0', 'resizeMove:14,0', 'resizeMove:14,14'])
    })

    it('TR2: sizeStart는 첫 손가락 자리를 받음(고정할 쪽은 사용처가 고름)', () => {
      const g = drag() // 첫 손가락 (120,100)
      g.down(200, 220, g.bg, 2)
      expect(g.size.at).toEqual({ x: 120, y: 100 })
    })

    it('크기 조절 중 첫 손가락이 움직여도 항목은 안 옮겨지고(dragMove 없음) 간격만 바뀜', () => {
      const g = drag()
      g.down(200, 220, g.bg, 2)
      slow(); g.move(230, 220, g.bg, 2)
      slow(); g.move(110, 100) // 첫 손가락을 왼쪽으로 10 = 간격 10 늘어남
      expect(g.log).toEqual(['sizeStart:c1', 'resizeMove:14,0', 'resizeMove:24,0'])
    })

    it('둘째 손가락이 왼쪽 위에 닿았으면 왼쪽·위로 벌릴 때 커짐', () => {
      const g = drag() // 첫 손가락 (120,100)
      g.down(40, 40, g.bg, 2)
      slow(); g.move(10, 40, g.bg, 2) // 왼쪽으로 30
      slow(); g.move(10, 70, g.bg, 2) // 아래로 30 = 간격이 줄어듦
      expect(g.log.slice(1)).toEqual(['resizeMove:14,0', 'resizeMove:14,-14'])
    })

    it('둘째 손가락을 떼면 크기 조절 끝 -> 첫 손가락을 8px 넘게 움직이면 그 자리에서 다시 듦', () => {
      const g = drag()
      g.down(200, 220, g.bg, 2)
      slow(); g.move(240, 220, g.bg, 2)
      g.up(240, 220, g.bg, 2)
      expect(g.log).toEqual(['sizeStart:c1', 'resizeMove:24,0', 'resizeEnd'])
      g.move(124, 100) // 4px = 아직
      expect(g.log.length).toBe(3)
      g.move(140, 100)
      g.up(140, 100)
      expect(g.log.slice(3)).toEqual(['lift:c1', 'dragMove', 'drop', 'release'])
    })

    it('크기 조절 뒤 그대로 떼면 탭·놓기 없이 끝, 다시 둘째 손가락을 대면 또 크기 조절', () => {
      const g = drag()
      g.down(200, 220, g.bg, 2)
      g.up(200, 220, g.bg, 2)
      g.down(200, 220, g.bg, 3)
      g.up(200, 220, g.bg, 3)
      g.up(120, 100)
      expect(g.log).toEqual(['sizeStart:c1', 'resizeEnd', 'sizeStart:c1', 'resizeEnd', 'release'])
    })

    it('크기 조절 중 첫 손가락을 먼저 떼면 크기 조절 끝, 남은 손가락은 아무 일 없음', () => {
      const g = drag()
      g.down(200, 220, g.bg, 2)
      g.up(120, 100)
      g.move(300, 300, g.bg, 2)
      g.up(300, 300, g.bg, 2)
      expect(g.log).toEqual(['sizeStart:c1', 'resizeEnd', 'release'])
    })

    it("sizeStart가 'end'면 끌기만 끝남(크기 조절·놓기 신호 없음)", () => {
      const g = drag()
      g.size.res = 'end'
      g.down(200, 220, g.bg, 2)
      g.move(260, 260, g.bg, 2)
      g.move(160, 100)
      g.up(260, 260, g.bg, 2)
      g.up(160, 100)
      expect(g.log).toEqual(['sizeStart:c1', 'release'])
    })

    it('sizeStart가 없다고 하면 끌기 그대로: 둘째 손가락은 항목을 가로채지 않고, 끄는 손가락을 떼면 놓임', () => {
      const g = drag()
      g.size.res = undefined
      g.down(200, 220, g.bg, 2)
      g.move(260, 260, g.bg, 2) // 예전엔 이 손가락 자리로 항목이 튐
      g.move(130, 100)
      g.up(130, 100)
      g.up(260, 260, g.bg, 2)
      expect(g.log).toEqual(['sizeStart:c1', 'dragMove', 'drop', 'release'])
    })

    it('마우스 끌기에는 없음', () => {
      const g = setup({ ...hold, carry: (id) => id === 'c1' })
      const ev = (k: string, x: number, id: number, type: string) => g.fire(k, { pointerId: id, clientX: x, clientY: 100, target: g.card, pointerType: type, button: 0, preventDefault: () => {}, stopPropagation: () => {} })
      ev('pointerdown', 100, 1, 'mouse')
      ev('pointermove', 120, 1, 'mouse')
      ev('pointerdown', 200, 2, 'touch')
      expect(g.log.some((x) => x.startsWith('sizeStart'))).toBe(false)
    })

    it('가속: 느리면 1:1, 빠르면 최대 2배', () => {
      const a = sizeAccel()
      expect(a(10, 5, 0)).toEqual({ x: 10, y: 5 }) // 10px/120ms
      const b = sizeAccel()
      let out = 0
      for (let i = 0; i < 10; i++) out = b(30, 0, i * 16).x // 16ms마다 30px = 약 1.9px/ms
      expect(out).toBeCloseTo(60)
      const c = sizeAccel()
      for (let i = 0; i < 10; i++) out = c(12, 0, i * 16).x // 0.75px/ms = 가운데
      expect(out).toBeGreaterThan(12)
      expect(out).toBeLessThan(24)
    })
  })
})

// TD1(터치 헤더 바로 끌기): 브라우저가 누름 대상을 옮긴 터치를 보드가 쥔 동안 touchmove를 막고 카드 안으로 안 보냄
describe('TD1 옮겨진 터치 누름', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', () => 0)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    vi.stubGlobal('window', { setTimeout, clearTimeout })
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] })
  })
  afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()))
  type Tv = { cancelable: boolean; prevented: boolean; stopped: boolean; preventDefault(): void; stopPropagation(): void }
  const tv = (cancelable = true): Tv => ({ cancelable, prevented: false, stopped: false, preventDefault() { this.prevented = true }, stopPropagation() { this.stopped = true } })
  class El extends FakeEl {
    contains(o: unknown) {
      for (let e = o as FakeEl | undefined; e; e = e.parent) if (e === this) return true
      return false
    }
  }
  // under = 손가락 자리의 요소(elementFromPoint), 이벤트의 target = 브라우저가 고른 요소
  function make(under: () => El | null) {
    vi.stubGlobal('Element', El)
    const on = new Map<string, (e: unknown) => void>()
    const host = {
      addEventListener: (k: string, f: (e: unknown) => void, o?: boolean | { capture?: boolean }) => on.set(o === true || (typeof o === 'object' && o.capture) ? `${k}:c` : k, f), removeEventListener: () => {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100 }), setPointerCapture: () => {}, contains: () => true, offsetWidth: 100, ownerDocument: { elementFromPoint: under, defaultView: { addEventListener: (k: string, f: (e: unknown) => void) => on.set(`${k}:c`, f), removeEventListener: () => {} } }, // 터치 리스너는 창에 달림
    }
    const log: string[] = []
    const h = {
      down: () => {}, release: () => {}, pressStart: () => {}, pressEnd: () => {}, hold: () => false, holdMove: () => {}, holdEnd: () => {},
      lift: (id: string) => log.push(`lift:${id}`), dragMove: () => log.push('dragMove'), drop: () => log.push('drop'), tap: (id?: string) => log.push(`tap:${id ?? '-'}`),
      pan: () => log.push('pan'), panEnd: () => {}, zoom: () => {}, resizeStart: () => {}, resizeMove: () => {}, resizeEnd: () => {},
    } as unknown as GestureHandlers
    attachGestures(host as unknown as HTMLElement, h, { carry: () => true })
    const pe = (x: number, y: number, target: unknown, id = 1) => ({ pointerId: id, clientX: x, clientY: y, target, pointerType: 'touch', button: 0, preventDefault: () => {}, stopPropagation: () => {} })
    const fire = (k: string, e: unknown) => on.get(k)!(e)
    const touch = (k: 'touchstart' | 'touchmove', cancelable = true) => {
      const e = tv(cancelable)
      fire(`${k}:c`, e)
      return e
    }
    return { log, fire, pe, touch }
  }
  const card = new El({ 'data-board-item': 'c1' })
  const head = new El({}, card) // 손가락 자리 = 머리 띠
  const term = new El({ 'data-board-ui': '' }, card) // 브라우저가 고른 곳 = 터미널(쓸기 칸)

  it('옮겨진 누름을 끄는 동안: touchstart는 멈추기만, touchmove는 막고 멈춤. 떼면 그대로 둠', () => {
    const g = make(() => head)
    g.fire('pointerdown', g.pe(10, 10, term))
    const s = g.touch('touchstart')
    expect([s.prevented, s.stopped]).toEqual([false, true]) // click은 살림(막지 않음), 터미널 쓸기 처리만 못 받게
    g.fire('pointermove', g.pe(40, 10, term))
    expect(g.log).toEqual(['lift:c1', 'dragMove'])
    const m = g.touch('touchmove')
    expect([m.prevented, m.stopped]).toEqual([true, true])
    expect(g.touch('touchmove', false).prevented).toBe(false) // 못 막는 이벤트는 건드리지 않음
    g.fire('pointerup', g.pe(40, 10, term))
    const after = g.touch('touchmove')
    expect([after.prevented, after.stopped]).toEqual([false, false])
  })
  it('옮겨지지 않은 누름(손가락 자리 = 대상)은 건드리지 않음', () => {
    const g = make(() => head)
    g.fire('pointerdown', g.pe(10, 10, head))
    g.fire('pointermove', g.pe(40, 10, head))
    const s = g.touch('touchstart'), m = g.touch('touchmove')
    expect([s.stopped, m.prevented, m.stopped]).toEqual([false, false, false])
  })
  it('옮겨졌어도 보드가 안 가져간 누름(손가락 자리가 data-board-ui)은 건드리지 않음', () => {
    const g = make(() => term)
    g.fire('pointerdown', g.pe(10, 10, head)) // 손가락은 터미널 위, 브라우저가 머리 띠로 옮김 -> 보드는 터미널 누름으로 보고 무시
    const s = g.touch('touchstart'), m = g.touch('touchmove')
    expect([s.stopped, m.prevented, m.stopped]).toEqual([false, false, false])
    expect(g.log).toEqual([])
  })
  it('취소(pointercancel)·다음 누름에서 기록이 남지 않음', () => {
    const g = make(() => head)
    g.fire('pointerdown', g.pe(10, 10, term))
    g.fire('pointercancel', g.pe(10, 10, term))
    expect(g.touch('touchmove').prevented).toBe(false)
    g.fire('pointerdown', g.pe(10, 10, head, 2)) // 다음 누름은 안 옮겨짐
    g.fire('pointermove', g.pe(40, 10, head, 2))
    expect(g.touch('touchmove').prevented).toBe(false)
  })
})


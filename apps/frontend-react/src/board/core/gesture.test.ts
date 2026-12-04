import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { attachGestures, type GestureHandlers, type GestureOptions } from './gesture'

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

type Ev = { pointerId: number; clientX: number; clientY: number; target: unknown; pointerType: string; button: number; preventDefault(): void; stopPropagation(): void }
function setup(opt: GestureOptions = {}, holdResult = true, q = 1) {
  const on = new Map<string, (e: Ev) => void>()
  const host = { addEventListener: (k: string, f: (e: Ev) => void) => on.set(k, f), removeEventListener: () => {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100 * q }), setPointerCapture: () => {}, contains: () => true, offsetWidth: 100 }
  const log: string[] = [], zooms: number[] = []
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
    drop: () => log.push('drop'),
    tap: (id) => log.push(`tap:${id ?? '-'}`),
    dblTap: (id) => log.push(`dblTap:${id ?? '-'}`),
    pan: (dx, dy) => log.push(q === 1 ? 'pan' : `pan:${dx},${dy}`),
    panEnd: () => log.push('panEnd'),
    zoom: (f) => (zooms.push(f), log.push('zoom')),
    resizeStart: (id, c) => log.push(`resizeStart:${id}:${c}`),
    resizeMove: (dx, dy) => log.push(`resizeMove:${dx},${dy}`),
    resizeEnd: () => log.push('resizeEnd'),
  }
  attachGestures(host as unknown as HTMLElement, h, opt)
  const ev = (x: number, y: number, target: unknown, id = 1): Ev => ({ pointerId: id, clientX: x, clientY: y, target, pointerType: 'touch', button: 0, preventDefault: () => {}, stopPropagation: () => {} })
  const fire = (k: string, e: Ev) => on.get(k)!(e)
  const card = new FakeEl({ 'data-board-item': 'c1' })
  const bg = new FakeEl()
  return {
    log, card, bg, zooms,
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
})

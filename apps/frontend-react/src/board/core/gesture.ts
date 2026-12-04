import { flingStart, flingStep, type Inertia } from './motion'
import { closestIn, foreign, screenScale } from './scale'
import type { Pt } from './types'

// 포인터 입력 -> 동작 신호. 시작 동작 E1(탭)~E5(핀치·휠) = vault REF-util-board-gesture-def.md 0·1절
// 누름 -> N 전에 뗌 = 탭 / N 전에 8px 넘게 움직임 = 화면 이동(이동·크기 상태 항목은 끌기) / N 동안 누르고 있음 = 드래그 유지(hold)
// DOM 표시 속성: data-board-item(항목) · data-board-resize(크기 손잡이, data-board-corner = 모서리, + data-board-zone = 8px 움직인 뒤에야 크기·그 전엔 바탕 누름) · data-board-ui(보드가 무시)
//   · data-board-scroll(안에서 스크롤 먼저) · data-board-tap(누르면 집기 없이 탭만, 예: 카드 안 링크 글귀)
// 이동·크기 상태 항목(carry) 안의 글자 입력칸·버튼 = 탭은 그 칸, 8px 넘게 끌면 항목 끌기(수정 상태의 제목 칸, 2026-11-16). 글 편집(contenteditable)은 늘 브라우저
// 두 번 탭 끌기(R4): 탭 직후 같은 자리를 다시 눌러 세로로 끌면 확대(아래)/축소(위), 끌지 않고 떼면 dblTap(DE2)

export interface GestureHandlers {
  down(dbl: boolean): void // 누르는 순간(관성·애니메이션 멈춤). dbl = 두 번 탭 후보(앞 탭에 이어 누름)
  release(): void // 손가락·버튼이 모두 떨어짐(어떤 동작이었든 마지막에)
  pressStart(id: string | undefined, target: Element | null, at: Pt, touch: boolean, dbl: boolean): void // 누름 지시자를 띄울 때. dbl = 두 번째 누름(확대 끌기 안내)
  pressEnd(zoom?: boolean): void // 누름이 탭·hold 아닌 것으로 끝남(화면 이동·핀치·취소·두 번째 누름). zoom = 두 번째 누름을 끌어 확대 끌기로 넘어감
  hold(id: string | undefined, target: Element | null, at: Pt): boolean // N 지남. true = 메뉴가 열림(뗄 때까지 holdMove·holdEnd)
  holdMove(at: Pt): void
  holdEnd(at: Pt, cancel: boolean): void
  lift(id: string, at: Pt, target: Element | null): void // 끌기 시작(carry 항목만)
  dragMove(at: Pt): void
  drop(): void
  tap(id: string | undefined, target: Element | null, at: Pt, client?: Pt): void // client = 브라우저 화면 좌표(뗀 자리)
  dblTap?(id: string | undefined, target: Element | null, at: Pt, client: Pt): void // DE2: 두 번째 누름을 끌지 않고 뗌(client = 브라우저 화면 좌표)
  pan(dx: number, dy: number): void
  panEnd(v: Pt): void // 끌기를 뗄 때 속도(px/s), 멈췄다 떼면 0 (R2 관성)
  zoom(factor: number, at: Pt): void
  wheel?(d: Pt, ctrl: boolean, at: Pt): boolean // true = 처리함(기본 확대 안 함). 자석 모드 휠 이동(M5)
  resizeStart(id: string, corner: string | undefined, at: Pt): void // at = 누른 곳(GR2 잡기 표시 자리)
  resizeMove(dx: number, dy: number): void // 누른 곳부터 끈 거리(화면 px)
  resizeEnd(): void
}

export interface GestureOptions {
  holdMs?(): number // 드래그 유지 시간(N). 기본 HOLD_MS
  dblMs?(): number // 두 번 탭 판정 시간. 기본 DBL_MS
  canHold?(id: string | undefined, target: Element | null): boolean // false = 오래 눌러도 탭(로그인 보드). 없으면 false
  carry?(id: string, target: Element | null): boolean // true = 누르고 움직이면 바로 끌기(이동·크기 상태 항목)
  liftSlop?(id: string, target: Element | null): number // 그 항목은 이만큼(px) 움직여야 끌기 시작(기본 = MOVE_TOL). 그 전엔 누름 그대로(떼면 탭)
  inertia?(): Inertia | undefined // 스크롤 칸 관성(보드 관성과 같은 값)
  isolateScroll?(): boolean // false = 스크롤 칸 끝에서 남은 끌기·휠을 보드로 넘김(자석 화면). 기본 true
  panFromControls?(): boolean // true = 버튼 등 컨트롤 위에서(글자 입력칸 제외) 시작한 끌기도 보드 이동(자석 가입 화면). 탭은 그대로 그 컨트롤에
}

export const HOLD_MS = 400 // E3(드래그 유지) N(2026-11-15 사용자 600 -> 400)
export const DBL_MS = 300 // 두 번 탭 판정
const DBL_TOL = 40 // 두 번째 누름이 첫 탭에서 이 안이면 두 번 탭 후보(px)
const DTZOOM_GAIN = 0.01 // 두 번 탭 끌기: 1px당 log 배율
const VEL_WINDOW = 80, STILL_MS = 50 // 뗄 때 속도 = 최근 80ms, 50ms 이상 멈췄다 떼면 0
const MOVE_TOL = 8
export const WHEEL_GAIN = 0.0022
const TRACKPAD_GAIN = 0.01, LINE_PX = 16
// 입력칸·버튼 등은 브라우저 기본 동작에 맡긴다(가입 폼 카드, H5)
// 늘 브라우저에 맡김(글 편집·스크롤 칸) / 컨트롤 = panFromControls면 끌기만 보드가 가져감
const NATIVE = 'textarea, [contenteditable=""], [contenteditable="true"], [data-board-ui]'
const CONTROL = 'input, select, button, a[href], label'
// 글자 입력칸: 누르기·끌기 = 브라우저(끌어서 글자 선택, 2026-11-14 사용자). 휠은 그대로 보드
const TEXT = 'input:not([type]), input[type=text], input[type=search], input[type=email], input[type=password], input[type=url], input[type=tel], input[type=number]'

// DQ11: 카드 안 이미지·글자 위 오른쪽 클릭 = 브라우저 메뉴(복사). 글자 = 누른 점이 글자 줄 사각형 안
const textUnder = (x: number, y: number) => {
  const d = document as Document & { caretPositionFromPoint?(x: number, y: number): { offsetNode: Node } | null }
  const node = d.caretPositionFromPoint?.(x, y)?.offsetNode ?? document.caretRangeFromPoint?.(x, y)?.startContainer
  if (!node || node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) return false
  const r = document.createRange()
  r.selectNodeContents(node)
  return [...r.getClientRects()].some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)
}
const copyable = (e: MouseEvent) => {
  const t = e.target instanceof Element ? e.target : null
  return !!t?.closest('[data-board-item]') && (!!t.closest('img') || textUnder(e.clientX, e.clientY))
}
const canScroll = (sc: HTMLElement, dy: number) => (dy < 0 ? sc.scrollTop > 0 : sc.scrollTop + sc.clientHeight < sc.scrollHeight - 1)

type Mode = 'idle' | 'press' | 'pan' | 'drag' | 'resize' | 'pinch' | 'dtzoom' | 'hold'

export function attachGestures(el: HTMLElement, h: GestureHandlers, opt: GestureOptions = {}): () => void {
  // GT1: 표시 속성은 이 보드 안에서만 찾는다(창 안 보드가 창 바깥의 data-board-ui·항목을 자기 것으로 보지 않게)
  const attr = (t: EventTarget | null, name: string) => closestIn(el, t, `[${name}]`)?.getAttribute(name) ?? undefined
  const isNative = (t: EventTarget | null) => !!closestIn(el, t, NATIVE)
  const isControl = (t: EventTarget | null) => !!closestIn(el, t, CONTROL)
  const isText = (t: EventTarget | null) => !!closestIn(el, t, TEXT)
  // 실제로 넘치는 스크롤 칸만(안 넘치는 카드 본문 위 끌기는 보드 이동 그대로)
  const scrollerOf = (t: EventTarget | null) => {
    const sc = closestIn(el, t, '[data-board-scroll]') as HTMLElement | null
    return sc && sc.scrollHeight > sc.clientHeight + 1 ? sc : null
  }
  // 보드 기준 레이아웃 px(확대된 부모 안이면 화면 px를 그 배율로 나눔, GT1)
  const local = (e: { clientX: number; clientY: number }): Pt => {
    const b = el.getBoundingClientRect(), q = screenScale(el)
    return { x: (e.clientX - b.left) / q, y: (e.clientY - b.top) / q }
  }
  const pts = new Map<number, Pt>()
  const spare = new Map<number, Pt>() // 보드가 안 가져간 터치(입력칸·컨트롤·data-board-ui 위). 둘째 손가락이 오면 같이 가져감(제스처-1)
  let mode: Mode = 'idle'
  let start: Pt = { x: 0, y: 0 }, last: Pt = { x: 0, y: 0 }
  let itemId: string | undefined
  let target: Element | null = null
  let scroller: HTMLElement | null = null
  let timer = 0
  let pinch = { d: 1, m: { x: 0, y: 0 } }
  let lastTap = { t: -Infinity, at: { x: 0, y: 0 } }
  let dtCandidate = false // 이번 누름이 두 번 탭 후보
  let fromControl = false // 이번 누름이 컨트롤 위에서 시작
  let carryCtl = false // 이동·크기 상태 항목 안의 글자 입력칸·컨트롤 위 = 탭은 그 칸, 끌면 항목 끌기
  let zone: { id: string; corner?: string } | undefined // CH1 꼭짓점 zone 누름(움직이면 크기, 탭·hold = 바탕)
  let downType = '' // 마지막 누름의 포인터 종류(터치 길게 누르기 메뉴는 늘 막음)
  let scrollK = 1 // 스크롤 칸의 화면 px / 레이아웃 px(보드 배율): 손가락과 내용이 같이 움직이게
  let scrolled = false // 이번 끌기가 스크롤 칸을 움직임 -> 뗄 때 보드 관성 없음
  const isolate = () => opt.isolateScroll?.() ?? true
  // 스크롤 칸 관성(2026-11-14 사용자): 칸 안에서만 미끄러지고 끝에 닿거나 다시 누르면 멈춤. 멈추려고 누른 탭은 클릭으로 안 보냄
  let coast = 0
  let stopTap = false // 이번 누름이 관성을 멈춤 -> 그대로 떼면 탭·클릭 없음
  const stopCoast = () => {
    const was = coast !== 0
    cancelAnimationFrame(coast)
    coast = 0
    return was
  }
  const coastScroll = (sc: HTMLElement, vy: number, k: number) => {
    let v = flingStart({ x: 0, y: vy }, opt.inertia?.())
    if (!v) return
    let t = performance.now()
    const step = (now: number) => {
      const r = flingStep(v!, (now - t) / 1000, opt.inertia?.())
      t = now
      const before = sc.scrollTop
      sc.scrollTop -= r.d.y / k
      if (!r.v || sc.scrollTop === before) return void (coast = 0)
      v = r.v
      coast = requestAnimationFrame(step)
    }
    coast = requestAnimationFrame(step)
  }
  const eatClick = () => {
    const on = (e: Event) => (e.preventDefault(), e.stopPropagation())
    el.addEventListener('click', on, { capture: true, once: true })
    window.setTimeout(() => el.removeEventListener('click', on, { capture: true }), 400)
  }
  let samples: { t: number; p: Pt }[] = []
  const sample = (p: Pt) => {
    const t = performance.now()
    samples.push({ t, p })
    while (samples.length > 2 && t - samples[0].t > VEL_WINDOW) samples.shift()
  }
  const velocity = (): Pt => {
    const t = performance.now(), a = samples[0], b = samples[samples.length - 1]
    if (!a || !b || a === b || t - b.t > STILL_MS) return { x: 0, y: 0 }
    const dt = (b.t - a.t) / 1000
    return dt > 0 ? { x: (b.p.x - a.p.x) / dt, y: (b.p.y - a.p.y) / dt } : { x: 0, y: 0 }
  }

  // 누름을 탭·hold 아닌 것으로 끝냄(지시자 닫힘)
  const clearPress = (zoom = false) => {
    if (timer) clearTimeout(timer)
    timer = 0
    if (mode === 'press') h.pressEnd(zoom)
  }
  const two = () => {
    const [a, b] = [...pts.values()]
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
  }

  // 제스처-1(두 손가락 = 어디서든 탁자): 터치가 둘이 되면 어디를 눌렀든 둘 다 보드가 가져가 확대·이동.
  // 보드 리스너(el)는 React(루트)보다 먼저 받으므로 여기서 멈추면 카드 안 요소(이미지 등)는 둘째 손가락을 못 받는다.
  // 먼저 누른 손가락을 쥔 요소는 포인터 잡기를 잃는다(lostpointercapture) -> 그 요소는 그때 자기 끌기를 버려야 한다
  const takeTwo = (e: PointerEvent, p: Pt) => {
    const fresh = pts.size === 0
    for (const [id, q] of spare) {
      try { el.setPointerCapture(id) } catch { continue } // 이미 뗀 손가락
      pts.set(id, q)
    }
    spare.clear()
    if (pts.size !== 1) return false
    el.setPointerCapture(e.pointerId)
    e.stopPropagation()
    if (fresh) h.down(false)
    else clearPress()
    pts.set(e.pointerId, p)
    mode = 'pinch'
    pinch = two()
    return true
  }
  // 작게 볼 때 터치는 브라우저가 누름 대상을 가까운 버튼으로 옮겨 준다(찾음-F5-3(작게 볼 때 터치로 카드 끌기)) -> 손가락 자리의 요소로 되돌림
  const touchTarget = (e: PointerEvent): EventTarget | null => {
    const doc = el.ownerDocument
    if (!doc || e.pointerType !== 'touch' || !(e.target instanceof Element)) return e.target
    const under = doc.elementFromPoint(e.clientX, e.clientY)
    return under && el.contains(under) && !e.target.contains(under) ? under : e.target
  }

  const onDown = (e0: PointerEvent) => {
    if (foreign(el, e0.target)) return // 안쪽 창 보드의 입력
    const e = { pointerId: e0.pointerId, pointerType: e0.pointerType, button: e0.button, clientX: e0.clientX, clientY: e0.clientY, target: touchTarget(e0) }
    if (pts.size === 0 && spare.size === 0) stopTap = stopCoast()
    downType = e.pointerType
    if (e.pointerType === 'touch') {
      const p = local(e)
      if (pts.size + spare.size === 1 && (pts.size === 0 || mode === 'press' || mode === 'pan' || mode === 'idle') && takeTwo(e0, p)) return
      spare.set(e.pointerId, p) // 보드가 아래에서 가져가면 지움
    }
    if (isNative(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return
    const tid = attr(e.target, 'data-board-item')
    carryCtl = pts.size === 0 && (isText(e.target) || isControl(e.target)) && !!tid && !!opt.carry?.(tid, e.target instanceof Element ? e.target : null)
    if (isText(e.target) && !carryCtl) return
    const ctl = isControl(e.target) || carryCtl
    const ctlScroll = ctl && pts.size === 0 && !!scrollerOf(e.target) // SB1: 넘치는 스크롤 칸 안 컨트롤 = 끌면 그 칸 스크롤, 탭은 컨트롤
    if (ctl && (pts.size > 0 || !(opt.panFromControls?.() || carryCtl || ctlScroll))) return
    // 컨트롤 위: 움직이기 전엔 잡지 않아 탭(포커스·클릭)은 컨트롤이 받는다
    if (!ctl) el.setPointerCapture(e.pointerId)
    fromControl = ctl
    const p = local(e)
    const dbl = pts.size === 0 && performance.now() - lastTap.t < (opt.dblMs?.() ?? DBL_MS) && Math.hypot(p.x - lastTap.at.x, p.y - lastTap.at.y) < DBL_TOL
    if (pts.size === 0) h.down(dbl)
    pts.set(e.pointerId, p)
    spare.delete(e.pointerId)
    if (pts.size === 2) {
      if (mode === 'press' || mode === 'pan' || mode === 'idle') {
        clearPress()
        mode = 'pinch'
        pinch = two()
      }
      return
    }
    if (pts.size > 2) return
    start = last = p
    samples = [{ t: performance.now(), p }]
    dtCandidate = dbl
    const rid = attr(e.target, 'data-board-resize')
    zone = rid && attr(e.target, 'data-board-zone') !== undefined ? { id: rid, corner: attr(e.target, 'data-board-corner') } : undefined
    if (rid && !zone) {
      mode = 'resize'
      h.resizeStart(rid, attr(e.target, 'data-board-corner'), p)
      return
    }
    itemId = attr(e.target, 'data-board-item')
    target = e.target instanceof Element ? e.target : null
    scroller = scrollerOf(e.target)
    scrolled = false
    scrollK = scroller ? scroller.getBoundingClientRect().height / (scroller.offsetHeight || 1) / screenScale(el) || 1 : 1
    mode = 'press'
    if (ctl || stopTap) return
    h.pressStart(itemId, target, p, e.pointerType !== 'mouse', dtCandidate)
    if (dtCandidate) return // 두 번째 누름 = 확대 끌기 후보만(hold 없음)
    if (!opt.canHold?.(itemId, target)) return
    const id = itemId, tg = target
    timer = window.setTimeout(() => {
      timer = 0
      if (mode !== 'press') return
      if (!h.hold(id, tg, last)) return // 메뉴 없음 = 그대로 누름(떼면 탭)
      mode = 'hold'
      navigator.vibrate?.(15)
    }, opt.holdMs?.() ?? HOLD_MS)
  }

  // 스크롤 칸 위에서 시작한 끌기 = 그 칸 스크롤만. 끝에 닿아도·비스듬해도 보드엔 안 넘김(2026-11-14 사용자, 관성도 없음)
  const panBy = (dx: number, dy: number) => {
    if (scroller) {
      const before = scroller.scrollTop
      scroller.scrollTop -= dy / scrollK
      if (scroller.scrollTop !== before) scrolled = true
      if (isolate()) return
      dy += (scroller.scrollTop - before) * scrollK
    }
    if (dx || dy) h.pan(dx, dy)
  }

  const onMove = (e: PointerEvent) => {
    if (spare.has(e.pointerId)) spare.set(e.pointerId, local(e))
    if (!pts.has(e.pointerId)) return
    const p = local(e)
    pts.set(e.pointerId, p)
    if (mode === 'pinch') {
      if (pts.size < 2) return
      const n = two()
      h.zoom(n.d / pinch.d, n.m)
      h.pan(n.m.x - pinch.m.x, n.m.y - pinch.m.y)
      pinch = n
      return
    }
    if (mode === 'press') {
      last = p
      const far = Math.hypot(p.x - start.x, p.y - start.y)
      if (far < MOVE_TOL) return
      const lifts = !!itemId && !dtCandidate && !zone && (!fromControl || carryCtl) && !!opt.carry?.(itemId, target)
      if (lifts && far < (opt.liftSlop?.(itemId!, target) ?? 0)) return
      clearPress(dtCandidate && !fromControl)
      if (fromControl) el.setPointerCapture(e.pointerId)
      if (dtCandidate && !fromControl) {
        mode = 'dtzoom'
        h.zoom(Math.exp((p.y - start.y) * DTZOOM_GAIN), start) // 아래 = 확대(첫 프레임도 아래 줄과 같은 부호, 옛 부호 반대 = 첫 프레임 축소·위 꺾쇠 번쩍)
        return
      }
      if (zone && !fromControl) {
        mode = 'resize'
        h.resizeStart(zone.id, zone.corner, start)
        h.resizeMove(p.x - start.x, p.y - start.y)
        return
      }
      if (lifts && itemId) {
        mode = 'drag'
        h.lift(itemId, start, target)
        h.dragMove(p)
        return
      }
      mode = 'pan'
      sample(p)
      panBy(p.x - start.x, p.y - start.y)
      return
    }
    if (mode === 'dtzoom') h.zoom(Math.exp((p.y - last.y) * DTZOOM_GAIN), start) // 아래 = 확대, 위 = 축소(2026-11-13 사용자)
    else if (mode === 'pan') {
      sample(p)
      panBy(p.x - last.x, p.y - last.y)
    }
    else if (mode === 'drag') h.dragMove(p)
    else if (mode === 'hold') h.holdMove(p)
    else if (mode === 'resize') h.resizeMove(p.x - start.x, p.y - start.y)
    last = p
  }

  const end = (e: PointerEvent, cancel: boolean) => {
    spare.delete(e.pointerId)
    if (!pts.has(e.pointerId)) return
    pts.delete(e.pointerId)
    if (mode === 'pinch') {
      if (pts.size === 1) {
        mode = 'pan'
        scroller = null
        last = [...pts.values()][0]
        samples = [{ t: performance.now(), p: last }]
      } else if (pts.size === 0) {
        mode = 'idle'
        h.release()
      }
      return
    }
    if (pts.size > 0) return
    if (mode === 'press' && stopTap) {
      clearPress()
      if (fromControl) eatClick()
    } else if (mode === 'press' && (cancel || fromControl || dtCandidate)) {
      clearPress() // 두 번째 누름을 끌지 않고 뗌 = dblTap만(E4 + DE2)
      if (dtCandidate && !cancel && !fromControl) h.dblTap?.(itemId, target, start, { x: e.clientX, y: e.clientY })
      lastTap = { t: -Infinity, at: start } // 세 번째 누름이 다시 후보가 되지 않게
    } else if (mode === 'press') {
      if (timer) clearTimeout(timer)
      timer = 0
      h.tap(itemId, target, start, { x: e.clientX, y: e.clientY })
      lastTap = { t: performance.now(), at: start }
    } else if (mode === 'hold') h.holdEnd(last, cancel)
    else if (mode === 'pan') {
      const v = velocity()
      h.panEnd(cancel || scrolled || (scroller && isolate()) ? { x: 0, y: 0 } : v)
      if (scroller && isolate() && !cancel) coastScroll(scroller, v.y, scrollK)
    }
    else if (mode === 'drag') h.drop()
    else if (mode === 'resize') h.resizeEnd()
    mode = 'idle'
    h.release()
  }
  const onUp = (e: PointerEvent) => end(e, false)
  const onCancel = (e: PointerEvent) => end(e, true)
  const dropSpare = (e: PointerEvent) => void spare.delete(e.pointerId) // 보드 밖(창 등)에서 뗀 손가락도 지움

  const onWheel = (e: WheelEvent) => {
    if (foreign(el, e.target)) return
    stopCoast()
    if (isNative(e.target) && !e.ctrlKey) return // 입력칸 위 휠은 보드가 처리(입력칸은 스크롤 안 함)
    const sc = scrollerOf(e.target)
    if (sc && !e.ctrlKey && canScroll(sc, e.deltaY)) return
    if (sc && !e.ctrlKey && isolate()) return void e.preventDefault() // 스크롤 칸 끝의 휠 = 아무것도 안 함(보드로 안 넘김). 핀치(ctrl+휠)는 보드
    e.preventDefault()
    const k = e.deltaMode === 1 ? LINE_PX : 1
    if (h.wheel?.({ x: e.deltaX * k, y: e.deltaY * k }, e.ctrlKey, local(e))) return
    h.zoom(Math.exp(-e.deltaY * k * (e.ctrlKey ? TRACKPAD_GAIN : WHEEL_GAIN)), local(e))
  }
  // 입력칸 길게 눌러 붙여넣기 메뉴는 살림. 마우스 오른쪽 클릭은 카드 안 이미지·글자 위만(DQ11), 터치 길게 누르기는 막음(E3와 겹침)
  const noMenu = (e: MouseEvent) => {
    if (foreign(el, e.target)) return
    if (isNative(e.target) || isControl(e.target)) return
    if (downType === 'mouse' && copyable(e)) return
    e.preventDefault()
  }

  el.addEventListener('pointerdown', onDown)
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onCancel)
  el.addEventListener('wheel', onWheel, { passive: false })
  el.addEventListener('contextmenu', noMenu)
  const win = el.ownerDocument?.defaultView // 단위 시험의 가짜 요소엔 없음
  win?.addEventListener('pointerup', dropSpare, true)
  win?.addEventListener('pointercancel', dropSpare, true)
  return () => {
    win?.removeEventListener('pointerup', dropSpare, true)
    win?.removeEventListener('pointercancel', dropSpare, true)
    clearPress()
    stopCoast()
    el.removeEventListener('pointerdown', onDown)
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerup', onUp)
    el.removeEventListener('pointercancel', onCancel)
    el.removeEventListener('wheel', onWheel)
    el.removeEventListener('contextmenu', noMenu)
  }
}

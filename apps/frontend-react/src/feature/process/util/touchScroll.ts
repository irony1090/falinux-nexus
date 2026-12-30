import type { Terminal } from '@xterm/xterm'
import { screenEl } from './xtermDom'

const TAP_SLOP = 10       // px — 이보다 덜 움직이면 탭(포커스·키보드)으로 둔다
const VELOCITY_WINDOW = 100   // ms — 손 뗄 때 속도를 이 구간으로 잰다
const FRICTION = 0.95     // 관성: 16ms마다 속도에 곱한다
const MIN_SPEED = 0.05    // px/ms — 이보다 느리면 관성을 멈춘다
const TERM_GAIN = 2       // 터미널로 넘기는 양 = 손가락 이동 × 이 값(크기 고정 상자는 손가락 그대로) — 팝업-4(터치 스크롤 배율), Q48 실기기로 정함
const HOLD_MS = 400       // 작업G: 움직이지 않고 이만큼 누르면 마우스 끌기(Android 길게 누름 메뉴 약 500ms보다 먼저)
const MARK = 36           // 마우스 끌기 표시 원 지름(px)

// 터미널 화면을 쓸어 스크롤하게 한다(지킴-9(터치 스크롤)) → vault REF-term-touch.md 안 나(쓸어서 스크롤). 반환 = 해제 함수.
// 손가락 이동은 화면 px라 탁자 배율로 나눠 배치 px로 바꾼다(새-6(배율)).
// 세로 이동은 scrollBox()면 el 상자 스크롤을 먼저 쓰고, 남은 양을 터미널에 넘긴다:
// 정상 화면 = scrollLines로 스크롤백 / alt 화면·마우스 모드 = 휠 이벤트(xterm이 화살표 키·휠 보고로 PC 휠과 같게 처리).
// 정상 화면에 휠 이벤트를 못 쓰는 이유: 그 경로(VS Code 스크롤 요소)는 옛 wheelDeltaY를 읽는데 스크립트로 만든 이벤트는 늘 0이다.
// 가로 이동도 scrollBox()면 여기서 상자를 스크롤한다. 재발 방지(PF8): 터미널 카드에서 브라우저에 맡기면(touch-action: pan-x) 먼저 옆으로 움직인
// 첫 손가락을 브라우저가 가져가(pointercancel) 두 손가락 확대·축소가 끊긴다 → vault REF-agent-place.md "PF8"
// scrollBox()가 false일 때 el을 건드리면 안 된다: overflow hidden이어도 scrollTop은 바뀌어 화면이 밀린다.
// 작업G(터치로 터미널 안 끌기): 앱이 마우스 모드면 길게 누른 뒤 끌기 = 합성 mousedown·mousemove·mouseup(herdr 분할선 끌기 등). 마우스 모드가 아니면 길게 눌러도 지금처럼
export const bindTouchScroll = (el: HTMLElement, getTerm: () => Terminal | undefined, scrollBox: () => boolean): (() => void) => {
  let active = false
  let dragging = false
  let side = false   // 이번 쓸기 = 가로(처음 방향으로 고정)
  let left = 0   // 가로 쓸기 중 상자 자리(scrollLeft 반올림이 쌓이지 않게 소수로 듦)
  let startX = 0, startY = 0, startT = 0, lastX = 0, lastY = 0
  let samples: { t: number; at: number }[] = []   // at = 쓸기 방향의 손가락 자리
  let target: Element | null = null
  let raf = 0
  let rest = 0   // 한 줄이 안 되는 px(정상 화면 scrollLines용)
  let hold = 0   // 길게 누르기 타이머
  let mdrag: Element | null = null   // 마우스 끌기 중 = 합성 마우스 이벤트를 보내는 곳
  let mark: HTMLElement | null = null

  const stopInertia = () => {
    cancelAnimationFrame(raf)
    raf = 0
  }

  // 탁자 배율(transform) = 화면에 보이는 폭 / 배치 폭
  const scale = () => {
    const w = el.offsetWidth
    return w > 0 ? el.getBoundingClientRect().width / w || 1 : 1
  }

  const scroll = (screenDy: number) => {
    let dy = screenDy / scale()
    if (scrollBox()) {
      const before = el.scrollTop
      el.scrollTop = before + dy
      // 끝에 닿았을 때만 남은 양을 넘긴다 — scrollTop 정수 반올림 찌꺼기가 쌓여 스크롤백이 먼저 움직이지 않게
      const atEdge = el.scrollTop <= 0 || el.scrollTop >= el.scrollHeight - el.clientHeight - 1
      dy = atEdge ? dy - (el.scrollTop - before) : 0
    }
    const term = getTerm()
    if (dy === 0 || !term?.element) return
    dy *= TERM_GAIN
    if (term.buffer.active.type === 'normal' && term.modes.mouseTrackingMode === 'none') {
      const cell = (screenEl(term.element)?.clientHeight ?? 0) / term.rows
      if (!(cell > 0)) return
      rest += dy
      const lines = Math.trunc(rest / cell)
      rest -= lines * cell
      if (lines) term.scrollLines(lines)
      return
    }
    const t = target?.isConnected ? target : screenEl(term.element)
    t?.dispatchEvent(new WheelEvent('wheel', {
      deltaY: dy, deltaMode: WheelEvent.DOM_DELTA_PIXEL,
      clientX: lastX, clientY: lastY,   // 마우스 모드 앱에 보고되는 위치
      bubbles: true, cancelable: true,
    }))
  }

  const scrollSide = (screenDx: number) => {
    left = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, left + screenDx / scale()))
    el.scrollLeft = left
  }

  const clearHold = () => {
    clearTimeout(hold)
    hold = 0
  }
  const mouse = (type: string, t: Element, buttons: number) => t.dispatchEvent(new MouseEvent(type, {
    clientX: lastX, clientY: lastY, button: 0, buttons, bubbles: true, cancelable: true, view: window,
  }))
  const putMark = () => {
    if (!mark) {
      mark = document.createElement('div')
      mark.setAttribute('data-term-touch-drag', '')
      Object.assign(mark.style, {
        position: 'fixed', zIndex: '2000', width: `${MARK}px`, height: `${MARK}px`, borderRadius: '50%', pointerEvents: 'none',
        border: '2px solid rgba(255,255,255,.85)', background: 'rgba(255,255,255,.2)', boxShadow: '0 0 0 1px rgba(0,0,0,.4)',
      })
      document.body.appendChild(mark)
    }
    mark.style.left = `${lastX - MARK / 2}px`
    mark.style.top = `${lastY - MARK / 2}px`
  }
  // 길게 누름이 찼다: 앱이 마우스 모드일 때만 끌기 시작
  const startDrag = () => {
    hold = 0
    const term = getTerm()
    if (!active || dragging || !term?.element || term.modes.mouseTrackingMode === 'none') return
    const t = target?.isConnected ? target : screenEl(term.element)
    if (!t) return
    mdrag = t
    navigator.vibrate?.(15)
    putMark()
    const had = document.activeElement
    mouse('mousedown', t, 1)
    // xterm은 mousedown에서 입력칸에 포커스를 준다 -> 닫혀 있던 키보드가 끌기 중에 뜨지 않게 원래대로(작업F와 같은 이유)
    const now = document.activeElement
    if (now !== had && now instanceof HTMLElement && term.element.contains(now)) now.blur()
  }
  const endDrag = () => {
    if (!mdrag) return
    mouse('mouseup', mdrag, 0)
    mdrag = null
    mark?.remove()
    mark = null
  }
  // 끄는 동안 Android 길게 누름 메뉴·글자 선택이 끼어들지 않게
  const eat = (e: Event) => {
    if (!mdrag) return
    e.preventDefault()
    e.stopPropagation()
  }

  const onStart = (e: TouchEvent) => {
    stopInertia()
    clearHold()
    endDrag()
    const p = e.touches[0]
    target = e.target instanceof Element ? e.target : null
    // 스크롤바는 자체 pointer 드래그(touch-action: none)가 맡는다
    // 탁자 카메라 모드(data-board-cam)면 쓸기는 탁자 이동이라 터미널은 스크롤하지 않음(REF-camera-mode)
    active = e.touches.length === 1 && !!p && !target?.closest('.scrollbar') && !el.closest('[data-board-cam]')
    if (!active || !p) return
    dragging = side = false
    rest = 0
    startX = lastX = p.clientX
    startY = lastY = p.clientY
    startT = e.timeStamp
    hold = window.setTimeout(startDrag, HOLD_MS)
  }

  const onMove = (e: TouchEvent) => {
    const p = e.touches[0]
    if (!active || !p || e.touches.length !== 1) {
      active = false
      clearHold()
      endDrag()
      return
    }
    if (mdrag) {
      if (e.cancelable) e.preventDefault()
      lastX = p.clientX
      lastY = p.clientY
      putMark()
      mouse('mousemove', mdrag, 1)
      return
    }
    if (!dragging) {
      const dx = p.clientX - startX, dy = p.clientY - startY
      if (Math.hypot(dx, dy) < TAP_SLOP) return
      clearHold()
      side = Math.abs(dx) > Math.abs(dy)
      if (side && !scrollBox()) {   // 옆으로 스크롤할 상자가 없음
        active = false
        return
      }
      dragging = true
      left = el.scrollLeft
      samples = [{ t: startT, at: side ? startX : startY }]
      lastX = p.clientX   // 탭 판정 거리만큼 튀지 않게 여기서부터 잰다
      lastY = p.clientY
    }
    if (e.cancelable) e.preventDefault()   // 쓸기 뒤 click(포커스) 막음
    const dx = lastX - p.clientX, dy = lastY - p.clientY
    lastX = p.clientX
    lastY = p.clientY
    samples.push({ t: e.timeStamp, at: side ? p.clientX : p.clientY })
    samples = samples.filter(s => s.t >= e.timeStamp - VELOCITY_WINDOW)
    if (side) scrollSide(dx)
    else scroll(dy)
  }

  const onEnd = (e: TouchEvent) => {
    clearHold()
    if (mdrag) {
      active = false
      return endDrag()
    }
    const fling = active && dragging && e.type === 'touchend'
    active = false
    if (!fling) return
    const recent = samples.filter(s => s.t >= e.timeStamp - VELOCITY_WINDOW)
    const first = recent[0], last = recent[recent.length - 1]
    if (!first || !last || last.t <= first.t) return
    let v = (first.at - last.at) / (last.t - first.t)   // px/ms, 양수 = 아래(뒤쪽 출력)·오른쪽으로
    if (Math.abs(v) < MIN_SPEED) return
    let prev = performance.now()
    const step = (now: number) => {
      const dt = now - prev
      prev = now
      if (side) scrollSide(v * dt)
      else scroll(v * dt)
      v *= FRICTION ** (dt / 16)
      raf = Math.abs(v) >= MIN_SPEED ? requestAnimationFrame(step) : 0
    }
    raf = requestAnimationFrame(step)
  }

  el.addEventListener('touchstart', onStart, { passive: true })
  el.addEventListener('touchmove', onMove, { passive: false })
  el.addEventListener('touchend', onEnd)
  el.addEventListener('touchcancel', onEnd)
  el.addEventListener('contextmenu', eat, true)
  el.addEventListener('selectstart', eat, true)
  return () => {
    stopInertia()
    clearHold()
    endDrag()
    el.removeEventListener('contextmenu', eat, true)
    el.removeEventListener('selectstart', eat, true)
    el.removeEventListener('touchstart', onStart)
    el.removeEventListener('touchmove', onMove)
    el.removeEventListener('touchend', onEnd)
    el.removeEventListener('touchcancel', onEnd)
  }
}

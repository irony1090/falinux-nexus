import { screenEl, termBoxOf } from './xtermDom'

// 탁자 배율에서 xterm 마우스 자리 보정(새-6(배율), vault REF-react-rework-board.md R1(배율과 xterm)·"배율 시험").
// xterm은 화면 px(clientX - rect.left, 배율 적용됨)을 글자 칸 폭(배치 px, 배율 미적용)으로 나눠 칸을 구한다 -> 배율 s에서 s배 어긋남.
// window capture 단계에서 터미널 안(또는 터미널에서 시작한 끌기)의 마우스 이벤트 clientX/Y를 배치 px 기준으로 고쳐 준다.
// 이벤트를 새로 만들지 않고 값만 덮어써서 기본 동작·preventDefault가 그대로다. 배율은 요소에서 직접 구한다(화면 폭 / 배치 폭)
const TYPES = ['mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'wheel', 'contextmenu', 'auxclick'] as const

let bound = false
export function bindScaleMouse() {
  if (bound) return
  bound = true
  let dragged: HTMLElement | null = null // 누름이 시작된 터미널 화면(밖으로 끌고 나가도 같은 기준)
  const fix = (e: MouseEvent) => {
    let screen = screenEl(termBoxOf(e.target))
    if (e.type === 'mousedown') dragged = screen
    else if (!screen && (e.buttons || e.type === 'mouseup')) screen = dragged
    if (e.type === 'mouseup') dragged = null
    // Ctrl+휠은 탁자 확대·축소(보드가 원래 자리를 써야 함)
    if (!screen || !screen.offsetWidth || (e.type === 'wheel' && e.ctrlKey)) return
    // 가로·세로 따로: WebGL 화면은 가로로만 더 늘어나 있을 수 있다(termGl.ts V1(가로 늘림))
    const r = screen.getBoundingClientRect()
    const kx = r.width / screen.offsetWidth, ky = screen.offsetHeight ? r.height / screen.offsetHeight : kx
    if (!(kx > 0) || !(ky > 0) || (Math.abs(kx - 1) < 0.001 && Math.abs(ky - 1) < 0.001)) return
    Object.defineProperty(e, 'clientX', { value: r.left + (e.clientX - r.left) / kx, configurable: true })
    Object.defineProperty(e, 'clientY', { value: r.top + (e.clientY - r.top) / ky, configurable: true })
  }
  TYPES.forEach((t) => window.addEventListener(t, fix as EventListener, true))
}

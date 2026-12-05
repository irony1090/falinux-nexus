// Alt 누르는 동안 카메라 모드(12-05, vault REF-camera-mode.md "Alt 누르는 동안 카메라 모드")
// held = 누르고 있는 동안(마우스 동작이 카메라 모드 규칙) / shown = Alt만 SHOW_MS 넘게 눌러 화면 표시(파란 알약·테두리)
export interface AltHold { held: boolean; shown: boolean }
export const ALT_SHOW_MS = 200

type Target = Pick<Window, 'addEventListener' | 'removeEventListener' | 'setTimeout' | 'clearTimeout'>
type Doc = Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>

export interface AltHoldOpt {
  skip?(e: KeyboardEvent): boolean // true = 이 Alt는 안 받음(탁자 단축키를 끈 터미널)
  bindCancel?(cancel: () => void): void // 지금 누름을 끔(알약 X). 다시 켜려면 Alt를 뗐다 누름
}

// 반환 = 해제 함수. set은 바뀔 때만 부름
export function watchAltHold(set: (s: AltHold) => void, opt: AltHoldOpt = {}, win: Target = window, doc: Doc = document): () => void {
  let held = false, shown = false, timer = 0
  const put = (h: boolean, s: boolean) => {
    if (h === held && s === shown) return
    held = h
    shown = s
    set({ held, shown })
  }
  const off = () => {
    win.clearTimeout(timer)
    timer = 0
    put(false, false)
  }
  const down = (e: KeyboardEvent) => {
    // Q-A(터미널의 Alt): 다른 키를 같이 누르면(Alt+B·Alt+F 등) 그 순간 취소 / Q-C(다른 조합): Ctrl·Shift·Meta가 같이면 제외(Ctrl+Alt = 카드 이동)
    // 왼쪽 Alt만: 오른쪽 Alt는 한/영·AltGr로 쓰는 자판이 있어 막으면 그 기능이 망가짐
    if (e.key !== 'Alt' || e.code !== 'AltLeft' || e.ctrlKey || e.shiftKey || e.metaKey || opt.skip?.(e)) return off()
    e.preventDefault() // Windows: Alt만 눌렀다 떼면 브라우저 메뉴로 포커스가 감
    if (e.repeat || held) return // 취소 뒤 자동 반복으로 다시 켜지지 않게
    put(true, false)
    timer = win.setTimeout(() => put(true, true), ALT_SHOW_MS)
  }
  const up = (e: KeyboardEvent) => {
    if (e.code !== 'AltLeft') return
    e.preventDefault()
    off()
  }
  // Q-D(창 전환): Alt+Tab 등으로 포커스를 잃으면 keyup이 안 올 수 있음
  const hide = () => doc.visibilityState === 'hidden' && off()
  opt.bindCancel?.(off)
  win.addEventListener('keydown', down, true)
  win.addEventListener('keyup', up, true)
  win.addEventListener('blur', off)
  doc.addEventListener('visibilitychange', hide)
  return () => {
    off()
    win.removeEventListener('keydown', down, true)
    win.removeEventListener('keyup', up, true)
    win.removeEventListener('blur', off)
    doc.removeEventListener('visibilitychange', hide)
  }
}

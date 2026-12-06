// 키 길게 눌러 모드 토글(12-06, vault REF-select-mode.md "키 토글"): Alt = 카메라 모드, Shift = 선택 모드
// G1(게이지 시간): HOLD_SHOW_MS 뒤 게이지 보임, HOLD_FIRE_MS에 fire(전환). 그 전에 떼면 취소
// G2(누르는 동안 마우스): Alt를 누른 채 마우스를 쓰면 게이지 취소 + 누르는 동안만 카메라(used), 떼면 끝. Shift는 그냥 취소
export type HoldKey = 'alt' | 'shift'
// held = 누르는 중(전환·취소 전) / gauge = 게이지 보임 / used = Alt를 누른 채 마우스를 씀(일시 카메라 모드)
export interface KeyHold { key: HoldKey | null; held: boolean; gauge: boolean; used: boolean }
export const HOLD_SHOW_MS = 200, HOLD_FIRE_MS = 800
export const HOLD_IDLE: KeyHold = { key: null, held: false, gauge: false, used: false }

type Target = Pick<Window, 'addEventListener' | 'removeEventListener' | 'setTimeout' | 'clearTimeout'>
type Doc = Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>

export interface KeyHoldOpt {
  skip?(e: KeyboardEvent): boolean // true = 이 키는 안 받음(탁자 단축키를 끈 터미널)
  fire?(key: HoldKey): void // HOLD_FIRE_MS 동안 그 키만 누름 = 모드 토글
  bindCancel?(cancel: () => void): void // 지금 누름을 끔(알약 X). 다시 켜려면 뗐다 누름
}

// 왼쪽 Alt만(오른쪽 Alt = 한/영·AltGr). 다른 수식키가 같이면 안 받음(Ctrl+Alt = 카드 이동, Shift+Alt 등)
const keyOf = (e: KeyboardEvent): HoldKey | null =>
  e.key === 'Alt' && e.code === 'AltLeft' && !e.ctrlKey && !e.shiftKey && !e.metaKey ? 'alt'
    : e.key === 'Shift' && !e.ctrlKey && !e.altKey && !e.metaKey ? 'shift' : null

// 반환 = 해제 함수. set은 바뀔 때만 부름
export function watchKeyHold(set: (s: KeyHold) => void, opt: KeyHoldOpt = {}, win: Target = window, doc: Doc = document): () => void {
  let s = HOLD_IDLE, show = 0, fire = 0
  const put = (n: KeyHold) => {
    if (n.key === s.key && n.held === s.held && n.gauge === s.gauge && n.used === s.used) return
    s = n
    set(s)
  }
  const stopTimers = () => {
    win.clearTimeout(show)
    win.clearTimeout(fire)
    show = fire = 0
  }
  const off = () => {
    stopTimers()
    put(HOLD_IDLE)
  }
  const down = (e: KeyboardEvent) => {
    // 다른 키를 같이 누르면(Alt+B·Shift+A = 글자 입력) 그 순간 취소
    const k = keyOf(e)
    if (!k || opt.skip?.(e)) return off()
    if (k === 'alt') e.preventDefault() // Windows: Alt만 눌렀다 떼면 브라우저 메뉴로 포커스가 감
    if (e.repeat || s.key) return // 자동 반복: 취소·전환 뒤 뗄 때까지 다시 안 켜짐
    put({ key: k, held: true, gauge: false, used: false })
    show = win.setTimeout(() => put({ ...s, gauge: true }), HOLD_SHOW_MS)
    fire = win.setTimeout(() => {
      off() // 전환한 누름은 끝(held도 풂: 끈 모드가 떼기 전까지 일시 모드로 남지 않게)
      opt.fire?.(k)
    }, HOLD_FIRE_MS)
  }
  const up = (e: KeyboardEvent) => {
    if (e.code === 'AltLeft') e.preventDefault() // 전환 뒤 뗄 때도 메뉴 포커스를 막음
    if ((s.key === 'alt' && e.code === 'AltLeft') || (s.key === 'shift' && e.key === 'Shift')) off()
  }
  const use = () => {
    if (!s.key) return
    if (s.key !== 'alt') return off()
    stopTimers()
    put({ ...s, gauge: false, used: true })
  }
  // 창 전환(Alt+Tab 등)으로 포커스를 잃으면 keyup이 안 올 수 있음
  const hide = () => doc.visibilityState === 'hidden' && off()
  opt.bindCancel?.(off)
  win.addEventListener('keydown', down, true)
  win.addEventListener('keyup', up, true)
  win.addEventListener('pointerdown', use, true)
  win.addEventListener('wheel', use, true)
  win.addEventListener('blur', off)
  doc.addEventListener('visibilitychange', hide)
  return () => {
    off()
    win.removeEventListener('keydown', down, true)
    win.removeEventListener('keyup', up, true)
    win.removeEventListener('pointerdown', use, true)
    win.removeEventListener('wheel', use, true)
    win.removeEventListener('blur', off)
    doc.removeEventListener('visibilitychange', hide)
  }
}

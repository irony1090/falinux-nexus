// 키 길게 눌러 모드 토글(12-06, vault REF-select-mode.md "키 토글"): Alt = 카메라 모드, Shift = 선택 모드, Ctrl+Alt 함께 = 위치 판(작업Q, REF-cam-spots.md — Ctrl 단독은 없앰)
// G1(게이지 시간): HOLD_SHOW_MS 뒤 게이지 보임, HOLD_FIRE_MS에 fire(전환). 그 전에 떼면 취소
// G2(누르는 동안 마우스): Alt를 누른 채 마우스를 쓰면 게이지 취소 + 누르는 동안만 카메라(used), 떼면 끝. Shift는 그냥 취소
export type HoldKey = 'alt' | 'shift' | 'ctrlalt'
// held = 누르는 중(전환·취소 전) / gauge = 게이지 보임 / used = Alt를 누른 채 마우스를 씀(일시 카메라 모드) / ready = 다 참, 떼면 전환
export interface KeyHold { key: HoldKey | null; held: boolean; gauge: boolean; used: boolean; ready: boolean }
export const HOLD_SHOW_MS = 200, HOLD_FIRE_MS = 800
export const HOLD_IDLE: KeyHold = { key: null, held: false, gauge: false, used: false, ready: false }

type Target = Pick<Window, 'addEventListener' | 'removeEventListener' | 'setTimeout' | 'clearTimeout'>
type Doc = Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>

export interface KeyHoldOpt {
  skip?(e: KeyboardEvent): boolean // true = 이 키는 안 받음(탁자 단축키를 끈 터미널)
  fire?(key: HoldKey): void // HOLD_FIRE_MS 동안 그 키만 누름 = 모드 토글
  // true = 이 누름은 다 차도 바로 전환하지 않고 뗄 때 전환(OQ8(입력 중 길게 누르기): 다 찬 뒤 글자를 쳐도 전환되지 않게). 누르기 시작할 때 한 번 물음. 조합은 둘 중 먼저 떼는 키에 전환
  onRelease?(key: HoldKey, e: KeyboardEvent): boolean
  bindCancel?(cancel: () => void): void // 지금 누름을 끔(알약 X). 다시 켜려면 뗐다 누름
}

const isKey = (k: HoldKey, e: KeyboardEvent) => (k === 'ctrlalt' ? e.key === 'Control' || e.code === 'AltLeft' : k === 'alt' ? e.code === 'AltLeft' : e.key === 'Shift')

// 반환 = 해제 함수. set은 바뀔 때만 부름
export function watchKeyHold(set: (s: KeyHold) => void, opt: KeyHoldOpt = {}, win: Target = window, doc: Doc = document): () => void {
  let s = HOLD_IDLE, show = 0, fire = 0, late = false // late = 이 누름은 뗄 때 전환
  let leftAlt = false // 왼쪽 Alt가 눌려 있음(Control keydown의 altKey만으로는 어느 쪽 Alt인지 모름)
  // 왼쪽 Alt만(오른쪽 Alt = 한/영·AltGr). Ctrl+왼쪽 Alt(순서 무관, 둘째 키의 keydown) = 조합. 그 밖의 수식키 조합(Shift+Alt·Ctrl+Shift·Meta)은 안 받음
  const keyOf = (e: KeyboardEvent): HoldKey | null => {
    if (e.metaKey) return null
    const alt = e.key === 'Alt' && e.code === 'AltLeft'
    if ((alt || e.key === 'Control') && e.ctrlKey && e.altKey && leftAlt && !e.shiftKey) return 'ctrlalt'
    if (alt && !e.ctrlKey && !e.shiftKey) return 'alt'
    return e.key === 'Shift' && !e.ctrlKey && !e.altKey ? 'shift' : null
  }
  const put = (n: KeyHold) => {
    if (n.key === s.key && n.held === s.held && n.gauge === s.gauge && n.used === s.used && n.ready === s.ready) return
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
    if (e.code === 'AltLeft') leftAlt = true
    // 다른 키를 같이 누르면(Alt+B·Shift+A·Ctrl+Alt+B = 글자 입력) 그 순간 취소. 그 키는 막지 않음 = 터미널·입력칸이 그대로 받음(작업Q PQ1)
    const k = keyOf(e)
    if (!k || opt.skip?.(e)) return off()
    if (e.code === 'AltLeft') e.preventDefault() // Windows: Alt만 눌렀다 떼면 브라우저 메뉴로 포커스가 감
    if (e.repeat) return // 자동 반복: 취소·전환 뒤 뗄 때까지 다시 안 켜짐
    // Alt를 누르는 중(게이지·일시 카메라)에 Ctrl이 더해지면 조합으로 바꿔 처음부터 다시 셈. 그 밖에는 이미 세는 중이면 그대로
    if (s.key && !(k === 'ctrlalt' && s.key !== 'ctrlalt')) return
    stopTimers()
    late = !!opt.onRelease?.(k, e)
    put({ key: k, held: true, gauge: false, used: false, ready: false })
    show = win.setTimeout(() => put({ ...s, gauge: true }), HOLD_SHOW_MS)
    fire = win.setTimeout(() => {
      if (late) return put({ ...s, gauge: true, ready: true })
      off() // 전환한 누름은 끝(held도 풂: 끈 모드가 떼기 전까지 일시 모드로 남지 않게)
      opt.fire?.(k)
    }, HOLD_FIRE_MS)
  }
  const up = (e: KeyboardEvent) => {
    if (e.code === 'AltLeft') {
      leftAlt = false
      e.preventDefault() // 전환 뒤 뗄 때도 메뉴 포커스를 막음
    }
    if (!s.key) return
    if (!isKey(s.key, e)) return void (s.used || off()) // 다른 키를 뗌 = 그 키를 누른 것(한글 조합 중엔 keydown이 안 옴)
    const k = s.key, go = s.ready
    off()
    if (go) opt.fire?.(k)
  }
  const use = () => {
    if (!s.key) return
    if (s.key !== 'alt') return off()
    stopTimers()
    put({ ...s, gauge: false, used: true })
  }
  // 재발 방지(찾음-O1(한글 Shift), 12-07): 한글 조합 중엔 글자의 keydown이 안 오고 compositionstart·input·keyup만 옴 -> 글자가 들어가면 취소
  const typed = () => s.key && !s.used && off()
  // 창 전환(Alt+Tab 등)으로 포커스를 잃으면 keyup이 안 올 수 있음
  const hide = () => doc.visibilityState === 'hidden' && off()
  const blur = () => {
    leftAlt = false
    off()
  }
  opt.bindCancel?.(off)
  win.addEventListener('keydown', down, true)
  win.addEventListener('keyup', up, true)
  win.addEventListener('pointerdown', use, true)
  win.addEventListener('wheel', use, true)
  win.addEventListener('blur', blur)
  win.addEventListener('compositionstart', typed, true)
  win.addEventListener('input', typed, true)
  doc.addEventListener('visibilitychange', hide)
  return () => {
    off()
    win.removeEventListener('keydown', down, true)
    win.removeEventListener('keyup', up, true)
    win.removeEventListener('pointerdown', use, true)
    win.removeEventListener('wheel', use, true)
    win.removeEventListener('blur', blur)
    win.removeEventListener('compositionstart', typed, true)
    win.removeEventListener('input', typed, true)
    doc.removeEventListener('visibilitychange', hide)
  }
}

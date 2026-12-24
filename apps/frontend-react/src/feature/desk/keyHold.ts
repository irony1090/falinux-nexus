// 키를 길게 또는 빠르게 두 번 눌러 모드 토글(12-06 vault REF-select-mode.md "키 토글" -> 12-09 REF-move-mode.md CM2·CM8). 역할(move = 이동 모드, sel = 선택 모드, foot = 아래 알약 포커스)마다 키 하나(설정, 기본 = 왼쪽 Shift·Ctrl·왼쪽 Alt, modeKeys.ts). 아래 설명의 Alt = 이동 모드 키(뗄 때 전환하는 키 = Ctrl·Shift), Ctrl = 선택 모드 키
// G1(게이지 시간): HOLD_SHOW_MS 뒤 게이지 보임, HOLD_FIRE_MS에 fire(전환). 그 전에 떼면 취소. Ctrl은 다 찬 뒤 뗄 때 전환(CM8: Ctrl+클릭·Ctrl+끌기·Ctrl+휠을 겨누다 켜지지 않게)
// G2(누르는 동안 마우스): Alt를 누른 채 마우스를 쓰면 게이지 취소 + 누르는 동안만 간이 이동 모드(used), 떼면 끝. Ctrl은 그냥 취소
// CM2a(두 번 누름): 그 키만 짧게(게이지 전) 눌렀다 뗀 것 = 탭. 탭 뒤 TAP_GAP_MS 안에 다시 누른 탭을 뗄 때 전환
import { firesOnUp, matchKey, MODE_KEYS_INIT, onlyKey, ROLES, swallows, type ModeKeys, type ModeRole } from './modeKeys'
export type HoldKey = ModeRole
// held = 누르는 중(전환·취소 전) / gauge = 게이지 보임 / used = Alt를 누른 채 마우스·화살표를 씀(간이 이동 모드) / ready = 다 참, 떼면 전환
export interface KeyHold { key: HoldKey | null; held: boolean; gauge: boolean; used: boolean; ready: boolean }
export const HOLD_SHOW_MS = 200, HOLD_FIRE_MS = 800, TAP_GAP_MS = 350
export const HOLD_IDLE: KeyHold = { key: null, held: false, gauge: false, used: false, ready: false }

type Target = Pick<Window, 'addEventListener' | 'removeEventListener' | 'setTimeout' | 'clearTimeout'>
type Doc = Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>

export interface KeyHoldOpt {
  keys?(): ModeKeys // 누를 때마다 물음(설정이 바뀌어도 다시 등록하지 않게 = 순서 의존)
  plain?(e: Event): boolean // true = 이동 모드 키를 누른 채여도 이 누름은 원래 동작(간이 이동 모드 아님)
  skip?(e: KeyboardEvent): boolean // true = 이 키는 안 받음(탁자 단축키를 끈 터미널)
  fire?(key: HoldKey): void // 길게 누름·두 번 누름 = 모드 토글
  tap?(key: HoldKey): boolean // 짧게 한 번 누르고 뗌. true = 썼음(두 번 누름의 첫 번째로 안 셈)
  // 간이 이동 모드의 키(CM4a): Alt만 HOLD_SHOW_MS 넘게 눌렀거나 마우스를 쓴 뒤 다른 키가 오면 물음. true = 탁자가 가져감(누름은 간이 이동 모드로 이어짐)
  chord?(e: KeyboardEvent): boolean
  bindCancel?(cancel: () => void): void // 지금 누름을 끔(알약 X). 다시 켜려면 뗐다 누름
}

// 그 키 하나만(수식키 조합 Ctrl+Alt·Shift+Alt·Ctrl+Shift·Meta는 안 받음). 같은 키를 쓰는 역할이 여럿이면(저장한 키와 기본 키가 겹칠 때) ROLES 순서로 먼저인 것만
const roleOf = (keys: ModeKeys, e: KeyboardEvent): HoldKey | null => ROLES.find((r) => matchKey(keys[r], e) && onlyKey(keys[r], e)) ?? null

// 반환 = 해제 함수. set은 바뀔 때만 부름
export function watchKeyHold(set: (s: KeyHold) => void, opt: KeyHoldOpt = {}, win: Target = window, doc: Doc = document): () => void {
  let s = HOLD_IDLE, show = 0, fire = 0
  let held = '' // 지금 누름의 키(누르는 동안 설정이 바뀌어도 뗌을 알아보게)
  const keysNow = () => opt.keys?.() ?? MODE_KEYS_INIT
  let tap: { key: HoldKey; at: number } | null = null // 앞 탭(그 키만 짧게 눌렀다 뗌)과 뗀 시각. 다른 키·마우스·글자 입력이 끼면 버림
  let second = false // 이번 누름이 앞 탭에서 TAP_GAP_MS 안에 시작됨
  const pressed = new Set<number>() // 누르고 있는 포인터. 끄는 도중의 Alt·Ctrl(폴더 칸 끌기 중 Ctrl = 복사)은 모드 키로 안 셈(⑥ 시험 K10)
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
  const drop = () => {
    tap = null
    off()
  }
  const down = (e: KeyboardEvent) => {
    const keys = keysNow(), k = roleOf(keys, e)
    if (!k) {
      // 순서 의존(CM4a): 창 capture라 터미널(xterm)·카드보다 먼저 돎 -> 가져간 키는 여기서 끊어야 터미널에 안 들어감.
      // 게이지가 뜨기 전(빠른 Alt+B·Alt+←)은 묻지 않고 취소만 = 그 키는 터미널·입력칸이 그대로 받음
      if (s.key === 'move' && (s.gauge || s.used) && opt.chord?.(e)) {
        e.preventDefault()
        e.stopImmediatePropagation()
        stopTimers()
        tap = null
        return put({ ...s, gauge: false, used: true, ready: false })
      }
      return drop() // 다른 키를 같이 누르면(Alt+B·Ctrl+C·Ctrl+Alt) 그 순간 취소. 그 키는 막지 않음
    }
    if (opt.skip?.(e)) return drop()
    const code = keys[k]
    if (code === 'AltLeft' || swallows(code)) e.preventDefault() // Windows: Alt만 눌렀다 떼면 브라우저 메뉴로 포커스가 감
    if (swallows(code)) e.stopImmediatePropagation() // F키 등은 여기서 끊어야 터미널에 안 들어감(자동 반복도)
    if (e.repeat || s.key) return // 자동 반복: 취소·전환 뒤 뗄 때까지 다시 안 켜짐(Alt 누른 채 끄는 중의 자동 반복도 여기서 끝 = 간이 이동 모드 유지)
    if (pressed.size) return void (tap = null) // 끄는 도중 새로 누른 키 = 안 셈
    second = !!tap && tap.key === k && e.timeStamp - tap.at <= TAP_GAP_MS
    tap = null
    held = code
    stopTimers()
    put({ key: k, held: true, gauge: false, used: false, ready: false })
    show = win.setTimeout(() => put({ ...s, gauge: true }), HOLD_SHOW_MS)
    fire = win.setTimeout(() => {
      if (firesOnUp(code)) return put({ ...s, gauge: true, ready: true }) // 뗄 때 전환
      off() // 전환한 누름은 끝(held도 풂: 끈 모드가 떼기 전까지 간이 이동 모드로 남지 않게)
      opt.fire?.(k)
    }, HOLD_FIRE_MS)
  }
  const up = (e: KeyboardEvent) => {
    if (e.code === 'AltLeft' && Object.values(keysNow()).includes('AltLeft')) e.preventDefault() // 전환 뒤 뗄 때도 메뉴 포커스를 막음
    if (!s.key) return
    if (!matchKey(held, e)) return void (s.used || drop()) // 다른 키를 뗌 = 그 키를 누른 것(한글 조합 중엔 keydown이 안 옴)
    const k = s.key, go = s.ready, short = !s.gauge && !s.used
    off()
    if (go) return void opt.fire?.(k)
    if (!short) return
    if (opt.tap?.(k)) return
    if (second) opt.fire?.(k)
    else tap = { key: k, at: e.timeStamp }
  }
  const use = (e: Event) => {
    if (e.type === 'pointerdown') pressed.add((e as PointerEvent).pointerId)
    tap = null
    if (!s.key) return
    if (s.key !== 'move' || opt.plain?.(e)) return off()
    stopTimers()
    put({ ...s, gauge: false, used: true, ready: false })
  }
  // 재발 방지(찾음-O1(한글 Shift), 12-07): 한글 조합 중엔 글자의 keydown이 안 오고 compositionstart·input·keyup만 옴 -> 글자가 들어가면 취소
  const typed = () => {
    tap = null
    if (s.key && !s.used) off()
  }
  // 창 전환(Alt+Tab 등)으로 포커스를 잃으면 keyup이 안 올 수 있음
  const hide = () => doc.visibilityState === 'hidden' && drop()
  const lift = (e: PointerEvent) => void pressed.delete(e.pointerId)
  const blur = () => {
    pressed.clear()
    drop()
  }
  opt.bindCancel?.(off)
  win.addEventListener('keydown', down, true)
  win.addEventListener('keyup', up, true)
  win.addEventListener('pointerdown', use, true)
  win.addEventListener('wheel', use, true)
  win.addEventListener('pointerup', lift, true)
  win.addEventListener('pointercancel', lift, true)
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
    win.removeEventListener('pointerup', lift, true)
    win.removeEventListener('pointercancel', lift, true)
    win.removeEventListener('blur', blur)
    win.removeEventListener('compositionstart', typed, true)
    win.removeEventListener('input', typed, true)
    doc.removeEventListener('visibilitychange', hide)
  }
}

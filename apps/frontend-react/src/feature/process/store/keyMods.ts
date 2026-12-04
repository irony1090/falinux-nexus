import { createStore, type ReadStore } from '@/common/util/store'

// 키 줄의 Ctrl·Alt(옛 Vue keyModifier.store, vault REF-mobile-keyboard.md VK3(Ctrl 동작)). 모든 터미널이 같은 값을 본다.
// 탭 = 다음 글자 하나에만 / 누른 채 글자 입력 = 뗄 때 해제.
// 누르는 중 가상 키보드를 치면 pointercancel이 올 수 있다 -> 걸린 채 남겨 다음 글자에 적용한다(기기마다 다른 부분을 덮음)
export type Mod = 'ctrl' | 'alt'
type ModState = { armed: boolean; held: boolean; used: boolean; wasArmed: boolean }
const fresh = (): ModState => ({ armed: false, held: false, used: false, wasArmed: false })
const state: Record<Mod, ModState> = { ctrl: fresh(), alt: fresh() }

const shown = createStore<{ ctrl: boolean; alt: boolean }>({ ctrl: false, alt: false })
export const keyModsStore: ReadStore<{ ctrl: boolean; alt: boolean }> = shown
const publish = () => {
  const now = shown.get()
  if (now.ctrl !== state.ctrl.armed || now.alt !== state.alt.armed) shown.set({ ctrl: state.ctrl.armed, alt: state.alt.armed })
}

export function pressMod(m: Mod) {
  const s = state[m]
  Object.assign(s, { wasArmed: s.armed, armed: true, held: true, used: false })
  publish()
}
// 누른 채 입력했으면 해제, 걸린 상태에서 다시 탭하면 해제, 아니면 다음 글자까지 유지
export function releaseMod(m: Mod) {
  const s = state[m]
  if (!s.held) return
  s.held = false
  if (s.used || s.wasArmed) s.armed = false
  publish()
}
// 누른 것이 키 줄 가로 스크롤이었음 -> 누르기 전으로
export function cancelMod(m: Mod) {
  const s = state[m]
  if (s.used) return
  Object.assign(s, { held: false, armed: s.wasArmed })
  publish()
}
export function resetMods() {
  state.ctrl = fresh()
  state.alt = fresh()
  publish()
}

const consume = () => {
  for (const s of Object.values(state)) {
    if (!s.armed) continue
    if (s.held) s.used = true
    else s.armed = false
  }
  publish()
}

// 두벌식 자판 자리 -> 영문(한글 자판 상태에서 Ctrl+ㅊ = Ctrl+C)
const HANGUL_KEYS: Record<string, string> = Object.fromEntries([...'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔㅁㄴㅇㄹㅎㅗㅓㅏㅣㅋㅌㅊㅍㅠㅜㅡㅃㅉㄸㄲㅆㅒㅖ'].map((ch, i) => [ch, 'qwertyuiopasdfghjklzxcvbnmqwertop'[i]]))
const CTRL_SPECIAL: Record<string, number> = { '@': 0, ' ': 0, '[': 0x1b, '\\': 0x1c, ']': 0x1d, '^': 0x1e, _: 0x1f, '/': 0x1f, '-': 0x1f, '?': 0x7f }
const ctrlOf = (ch: string) => {
  if (/^[a-z]$/i.test(ch)) return String.fromCharCode(ch.toLowerCase().charCodeAt(0) & 0x1f)
  return ch in CTRL_SPECIAL ? String.fromCharCode(CTRL_SPECIAL[ch]) : ch
}

const active = () => state.ctrl.armed || state.alt.armed

// 걸린 Ctrl·Alt를 글자 하나에 적용하고 소비한다. 여러 글자(붙여넣기·자동 완성)·질의 응답은 그대로 둔다
export function applyMods(data: string): string {
  if (!active() || [...data].length !== 1) return data
  let ch = HANGUL_KEYS[data] ?? data
  if (state.ctrl.armed) ch = ctrlOf(ch)
  if (state.alt.armed) ch = '\x1b' + ch
  consume()
  return ch
}

// 방향키 등 CSI 키의 수정자 번호(xterm: 1 + Alt 2 + Ctrl 4). 없으면 1, 쓰면 소비
export function takeCsiMod() {
  const n = 1 + (state.alt.armed ? 2 : 0) + (state.ctrl.armed ? 4 : 0)
  if (n > 1) consume()
  return n
}

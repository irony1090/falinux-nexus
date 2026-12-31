// 모드 키(이동 모드·선택 모드·아래 알약 포커스)로 쓸 수 있는 키와 그 규칙(순수 함수, vault REF-shortcuts.md "A" · REF-pill-focus.md). 값 = e.code 하나, 'Control' = 좌우 Ctrl 모두(기본값), 'none' = 사용 안 함
export type ModeKey = string
export const ROLES = ['move', 'sel', 'foot'] as const // 순서 = 같은 키일 때 먼저 받는 쪽
export type ModeRole = (typeof ROLES)[number]
export type ModeKeys = Record<ModeRole, ModeKey>
export const MODE_KEYS_INIT: ModeKeys = { move: 'ShiftLeft', sel: 'Control', foot: 'AltLeft' }

const KEY_RE = /^(none|AltLeft|Control(Left|Right)?|Shift(Left|Right)|F([1-9]|10)|Insert|Pause|ScrollLock)$/
export const isModeKey = (v: unknown): v is ModeKey => typeof v === 'string' && KEY_RE.test(v)

const NAME: Record<string, string> = {
  none: '사용 안 함', AltLeft: '왼쪽 Alt', Control: 'Ctrl', ControlLeft: '왼쪽 Ctrl', ControlRight: '오른쪽 Ctrl', ShiftLeft: '왼쪽 Shift', ShiftRight: '오른쪽 Shift', ScrollLock: 'Scroll Lock',
}
export const keyName = (k: ModeKey) => NAME[k] ?? k

type Mods = Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'shiftKey' | 'metaKey'>
type Flag = keyof Mods
const FLAGS: Flag[] = ['altKey', 'ctrlKey', 'shiftKey', 'metaKey']
// 그 키를 누르는 동안 이벤트에 켜지는 수식 표시. 없음(F키·Insert 등) = 탁자가 먼저 가져가야 하는 키(터미널에 글자·이스케이프가 들어감)
const flagOf = (k: ModeKey): Flag | null => (k.startsWith('Alt') ? 'altKey' : k.startsWith('Control') ? 'ctrlKey' : k.startsWith('Shift') ? 'shiftKey' : null)
export const swallows = (k: ModeKey) => k !== 'none' && !flagOf(k)
// 다른 수식키가 같이 눌리지 않음
export const onlyKey = (k: ModeKey, e: Mods) => FLAGS.every((f) => !e[f] || f === flagOf(k))
export const matchKey = (k: ModeKey, e: Pick<KeyboardEvent, 'code' | 'key'>) => (k === 'Control' ? e.key === 'Control' : k !== 'none' && e.code === k)
// 길게 누름의 전환 때: Ctrl·Shift = 뗄 때(CM8: Ctrl+누름·끌기·휠을 겨누다 켜지지 않게), 나머지 = 다 차면 바로
export const firesOnUp = (k: ModeKey) => /^(Control|Shift)/.test(k)

const clash = (a: ModeKey, b: ModeKey) => a !== 'none' && (a === b || (a === 'Control' && b.startsWith('Control')) || (b === 'Control' && a.startsWith('Control')))
// 이 역할과 키가 겹치는 다른 역할들
export const clashing = (k: ModeKeys, role: ModeRole) => ROLES.filter((r) => r !== role && clash(k[r], k[role]))
// 같은 키를 먼저 받는 역할 때문에 작동하지 않음(예: 이동 모드 = 왼쪽 Alt로 저장한 계정의 알약 포커스)
export const blockedBy = (k: ModeKeys, role: ModeRole) => clashing(k, role).find((r) => ROLES.indexOf(r) < ROLES.indexOf(role))
// 한 역할에 키를 넣음. 다른 역할이 쓰는 키면 맞바꿈(넘겨받을 키를 먼저 쓰는 역할이 또 있으면 사용 안 함)
export function assignKey(cur: ModeKeys, role: ModeRole, key: ModeKey): { patch: Partial<ModeKeys>; swapped: ModeRole[] } {
  const next = { ...cur, [role]: key }, patch: Partial<ModeKeys> = { [role]: key }
  const swapped = clashing(next, role)
  for (const r of swapped) {
    next[r] = cur[role]
    if (blockedBy(next, r)) next[r] = 'none'
    patch[r] = next[r]
  }
  return { patch, swapped }
}

// 등록할 때 누른 키: 거절이면 err, 받으면 note(안내, 없으면 빈 글)
const SYSTEM = /^(Meta(Left|Right)|OS(Left|Right)|CapsLock|AltRight|Lang\d|HangulMode|Hanja|KanaMode|Convert|NonConvert|ContextMenu|PrintScreen|F1[1-9]|F2\d)$/
export function judgeKey(code: string): { err: string } | { key: ModeKey; note: string } {
  if (SYSTEM.test(code)) return { err: '운영체제나 브라우저가 먼저 쓰는 키입니다. 다른 키를 누르세요' }
  if (!isModeKey(code) || code === 'none') return { err: '입력할 때 쓰는 키라 등록할 수 없습니다. 다른 키를 누르세요' }
  if (swallows(code)) return { key: code, note: `${keyName(code)} 키는 이제 터미널에서 쓸 수 없습니다` }
  return { key: code, note: code.startsWith('Shift') ? '한글 쌍자음을 칠 때 잘못 켜질 수 있습니다' : '' }
}

// 간이 이동 모드의 화살표: 이동 모드 키 말고 다른 수식키 없이
export const isMoveArrow = (move: ModeKey, e: Mods & Pick<KeyboardEvent, 'code'>) => move !== 'none' && onlyKey(move, e) && /^Arrow(Left|Right|Up|Down)$/.test(e.code)
// KL4(이전·앞으로·루트·최근, vault REF-card-nav.md): 이동 모드 키를 누른 채(이동 모드 안에서는 그냥) PgUp·PgDn·Home·End
export type NavKey = 'back' | 'fwd' | 'root' | 'last'
const NAV_KEYS: Record<string, NavKey> = { PageUp: 'back', PageDown: 'fwd', Home: 'root', End: 'last' }
export const navKeyOf = (code: string): NavKey | undefined => NAV_KEYS[code]
export const moveNavKey = (move: ModeKey, e: Mods & Pick<KeyboardEvent, 'code'>) => (move !== 'none' && onlyKey(move, e) ? navKeyOf(e.code) : undefined)
// 터미널 머리 띠 안내: 탁자가 가져가는 키들. 모두 사용 안 함 = 빈 글
export const deskKeysText = (keys: ModeKeys) => {
  const move = keys.move
  const names = ROLES.filter((r) => keys[r] !== 'none' && !blockedBy(keys, r)).map((r) => keyName(keys[r]))
  return names.length ? `${names.join('·')} 길게·두 번${move === 'none' ? '' : `, ${keyName(move)}+화살표·PgUp·PgDn·Home·End`}` : ''
}

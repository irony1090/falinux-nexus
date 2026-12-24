// 모드 키(이동 모드·선택 모드)로 쓸 수 있는 키와 그 규칙(순수 함수, vault REF-shortcuts.md "A"). 값 = e.code 하나, 'Control' = 좌우 Ctrl 모두(기본값), 'none' = 사용 안 함
export type ModeKey = string
export type ModeRole = 'move' | 'sel'
export type ModeKeys = Record<ModeRole, ModeKey>
export const MODE_KEYS_INIT: ModeKeys = { move: 'AltLeft', sel: 'Control' }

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
export const keysClash = (k: ModeKeys) => clash(k.move, k.sel)
// 한 역할에 키를 넣음. 다른 역할이 쓰는 키면 맞바꿈
export function assignKey(cur: ModeKeys, role: ModeRole, key: ModeKey): { patch: Partial<ModeKeys>; swapped: boolean } {
  const other: ModeRole = role === 'move' ? 'sel' : 'move'
  if (!clash(key, cur[other])) return { patch: { [role]: key }, swapped: false }
  return { patch: { [role]: key, [other]: cur[role] }, swapped: true }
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
// 터미널 머리 띠 안내: 탁자가 가져가는 키들. 둘 다 사용 안 함 = 빈 글
export const deskKeysText = ({ move, sel }: ModeKeys) => {
  const names = [move, sel].filter((k) => k !== 'none').map(keyName)
  return names.length ? `${names.join('·')} 길게·두 번${move === 'none' ? '' : `, ${keyName(move)}+화살표`}` : ''
}

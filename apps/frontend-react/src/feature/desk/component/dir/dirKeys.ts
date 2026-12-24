import { deskMode } from '../../deskMode'
import { ARROW, type Dir } from '../../nav'

// 디렉토리 카드 단축키(vault REF-shortcuts.md "B") — 고른 폴더·장비 카드: 화살표 = 칸 포커스, Ctrl+화살표 = 뒤로·앞으로·상위·경로 입력, Enter = 열기
export type DirKey = { type: 'move'; dir: Dir } | { type: 'back' | 'fwd' | 'up' | 'path' | 'open' }
const CTRL = { left: 'back', right: 'fwd', up: 'up', down: 'path' } as const

export function dirKeyOf(e: Pick<KeyboardEvent, 'code' | 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>): DirKey | null {
  if (e.altKey || e.shiftKey || e.metaKey) return null
  const dir = ARROW[e.code]
  if (dir) return e.ctrlKey ? { type: CTRL[dir] } : { type: 'move', dir }
  return e.key === 'Enter' && !e.ctrlKey ? { type: 'open' } : null
}

// 격자에서 다음 칸 번호. 포커스 없음(-1) = 첫 칸, 왼쪽·오른쪽 = 앞·뒤 칸(줄을 넘어감), 아래 줄이 짧으면 마지막 칸
export function stepCell(i: number, n: number, cols: number, dir: Dir): number {
  if (!n) return -1
  if (i < 0) return 0
  if (dir === 'left') return Math.max(0, i - 1)
  if (dir === 'right') return Math.min(n - 1, i + 1)
  if (dir === 'up') return i >= cols ? i - cols : i
  if (i + cols < n) return i + cols
  return Math.floor(i / cols) < Math.floor((n - 1) / cols) ? n - 1 : i
}

// 열린 창·메뉴: MUI 창 + 보드 메뉴(Press.tsx, MUI가 아님)
const OPENED = '.MuiModal-root, [data-press-menu]'
// 입력 중(터미널 포함)·창·메뉴·탁자 모드(이동·선택·간이)에서는 안 받음
const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]'
export const dirKeysOn = (e: KeyboardEvent) =>
  !e.defaultPrevented && !e.isComposing && deskMode() === 'normal' && !(e.target instanceof Element && e.target.closest(TYPING)) && !document.querySelector(OPENED)

const cellsOf = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-dir-cell]')]
// 열 수 = 첫 줄 칸 수(auto-fill이라 실제 배치에서 잼)
export function colsOf(root: HTMLElement) {
  const cells = cellsOf(root)
  const n = cells.findIndex((c) => c.offsetTop !== cells[0]!.offsetTop)
  return Math.max(1, n < 0 ? cells.length : n)
}
const PAD = 6 // 격자 안쪽 여백(DirGrid p)
// 목록 안에서만 스크롤 — scrollIntoView는 카드 밖까지 밀어 보드가 어긋남
export function showCell(root: HTMLElement, i: number) {
  const c = cellsOf(root)[i]
  if (!c) return
  const top = c.offsetTop + ((c.offsetParent as HTMLElement | null)?.offsetTop ?? 0)
  if (top - PAD < root.scrollTop) root.scrollTop = top - PAD
  else if (top + c.offsetHeight + PAD > root.scrollTop + root.clientHeight) root.scrollTop = top + c.offsetHeight + PAD - root.clientHeight
}

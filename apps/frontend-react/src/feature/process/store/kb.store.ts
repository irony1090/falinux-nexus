import { kbStripNow } from '@/board/core/keyboard'
import { createStore, type ReadStore } from '@/common/util/store'
import { readUserPref, writeUserPref } from '@/common/util/userPrefs.util'
import { dropsKbFocus } from '../util/kbFocus'

// 모바일 키보드 상태(F6, vault REF-react-rework-f6.md). 열림 판정은 보드 N7 한 곳(Table이 onKeyboard로 넘김) —
// 여기서 따로 판정하면 보드의 카메라 맞춤과 어긋난다. 여기는 보이는 영역 좌표와 포커스 터미널만 읽는다
export interface KbState {
  open: boolean
  top: number // 보이는 영역 위 끝(레이아웃 px, position: fixed와 같은 기준)
  bottom: number // 보이는 영역 아래 끝 = 키보드 위 끝(삼성 전체 화면은 남는 주소 줄 위, KB2)
  w: number
  termUid: string | null // 포커스가 들어 있는 터미널
}

export const KEY_BAR_H = 40
export const SMALL_W = 600 // 이보다 좁은 화면만 카메라 맞춤(F6-Q1a(작은 기기 기준))

const store = createStore<KbState>({ open: false, top: 0, bottom: 0, w: 0, termUid: null })
export const kbStore: ReadStore<KbState> = store
const patch = (p: Partial<KbState>) => {
  const old = store.get()
  if ((Object.keys(p) as (keyof KbState)[]).some((k) => old[k] !== p[k])) store.set({ ...old, ...p })
}

const measure = (open = store.get().open) => {
  const vv = window.visualViewport
  const w = document.documentElement.clientWidth
  if (!vv) return patch({ open, top: 0, bottom: document.documentElement.clientHeight, w })
  patch({ open, top: Math.round(vv.offsetTop), bottom: Math.round(vv.offsetTop + vv.height - kbStripNow(open)), w })
}
const onSize = () => measure()
export const setKbOpen = (open: boolean) => measure(open)
const termOf = (el: EventTarget | null) => (el instanceof Element ? (el.closest('[data-term-uid]')?.getAttribute('data-term-uid') ?? null) : null)
const onFocusIn = (e: FocusEvent) => patch({ termUid: termOf(e.target) })
const onFocusOut = (e: FocusEvent) => {
  if (!termOf(e.relatedTarget)) patch({ termUid: null })
}
const onDown = (e: PointerEvent) => {
  const a = document.activeElement
  if (a instanceof HTMLElement && dropsKbFocus(e.pointerType, store.get().open, !!termOf(a))) a.blur() // 뒤로 버튼으로 내린 키보드가 탭마다 다시 뜨지 않게(kbFocus.ts)
}

// 탁자 화면이 떠 있는 동안만 듣는다
export function watchKb() {
  measure()
  patch({ termUid: termOf(document.activeElement) })
  const vv = window.visualViewport
  vv?.addEventListener('resize', onSize)
  vv?.addEventListener('scroll', onSize)
  window.addEventListener('resize', onSize)
  document.addEventListener('focusin', onFocusIn)
  document.addEventListener('focusout', onFocusOut)
  document.addEventListener('pointerdown', onDown, true) // capture: 보드·단추가 pointerdown을 막기 전에
  return () => {
    vv?.removeEventListener('resize', onSize)
    vv?.removeEventListener('scroll', onSize)
    window.removeEventListener('resize', onSize)
    document.removeEventListener('focusin', onFocusIn)
    document.removeEventListener('focusout', onFocusOut)
    document.removeEventListener('pointerdown', onDown, true)
    patch({ open: false, termUid: null })
  }
}

// 키보드가 열렸을 때 포커스 터미널을 보이는 방식(F6-Q1d: 이 브라우저에 하나, F6-Q1e: 기본 = 카메라)
export type KbMode = 'cam' | 'float'
const MODE_KEY = 'term.kbMode'
const mode = createStore<KbMode>(readUserPref<KbMode>(MODE_KEY, 'cam') === 'float' ? 'float' : 'cam')
export const kbModeStore: ReadStore<KbMode> = mode
export function setKbMode(m: KbMode) {
  mode.set(m)
  writeUserPref(MODE_KEY, m)
}

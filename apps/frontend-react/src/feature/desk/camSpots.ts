import type { BoardHandle, Cam } from '@/board'
import { createStore } from '@/common/util/store'
import { readUserPref, writeUserPref } from '@/common/util/userPrefs.util'

// 작업O(화면 글자 등록, vault REF-cam-spots.md): Ctrl 길게 -> 등록 모드 -> 글자 = 지금 화면(가운데 탁자 좌표 + 배율), Ctrl+Alt+글자 = 그 화면으로. 이 브라우저·탁자별
export interface CamSpot { x: number; y: number; s: number; t: number } // x·y = 화면 가운데의 탁자 좌표
type Spots = Record<string, CamSpot> // 글자(A~Z) -> 화면
type All = Record<string, Spots> // 탁자 hash -> 글자들
const KEY = 'desk.camSpots'
const ZMIN = 0.2, ZMAX = 2.5 // 보드 DEFAULT_ZOOM과 같게

export const spotLetter = (code: string) => /^Key([A-Z])$/.exec(code)?.[1]
// 화면 -> 저장: 보이는 영역(탁자 좌표)의 가운데 + 배율
export const toSpot = (k: Cam, v: { x: number; y: number; w: number; h: number }, now: number): CamSpot => ({ x: v.x + v.w / 2, y: v.y + v.h / 2, s: k.s, t: now })
// 저장 -> 카메라: 지금 화면 크기(화면 px)에서 그 지점이 가운데, 그 배율
export function spotCam(p: CamSpot, sw: number, sh: number): Cam {
  const s = Math.min(ZMAX, Math.max(ZMIN, p.s))
  return { s, tx: sw / 2 - p.x * s, ty: sh / 2 - p.y * s }
}

const valid = (p: unknown): p is CamSpot => !!p && typeof p === 'object' && (['x', 'y', 's', 't'] as const).every((k) => Number.isFinite((p as CamSpot)[k])) && (p as CamSpot).s > 0
const load = (): All => {
  const v = readUserPref<unknown>(KEY, null)
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as All) : {}
}
const spotsOf = (hash: string): Spots => Object.fromEntries(Object.entries(load()[hash] ?? {}).filter(([l, p]) => /^[A-Z]$/.test(l) && valid(p)))

// hash = 지금 보는 탁자 / reg = 등록 모드
export interface SpotState { hash: string | null; spots: Spots; reg: boolean }
export const spotStore = createStore<SpotState>({ hash: null, spots: {}, reg: false })
const patch = (p: Partial<SpotState>) => spotStore.set({ ...spotStore.get(), ...p })
const persist = (spots: Spots) => {
  const { hash } = spotStore.get()
  if (!hash) return
  const all = load()
  if (Object.keys(spots).length) all[hash] = spots
  else delete all[hash]
  writeUserPref(KEY, all)
  patch({ spots })
}

export const hasSpot = (l: string) => !!spotStore.get().spots[l]
// 터미널이 Ctrl+Alt+글자를 탁자에 넘길지(OQ9(터미널의 Ctrl+Alt+글자): 등록된 글자만, 나머지는 터미널 프로그램으로)
export const isSpotKey = (e: KeyboardEvent) => {
  const l = e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey ? spotLetter(e.code) : undefined
  return !!l && hasSpot(l)
}

export function saveSpot(l: string, h: BoardHandle | null) {
  const k = h?.cam(), v = h?.view()
  if (!k || !v) return false
  persist({ ...spotStore.get().spots, [l]: toSpot(k, v, Date.now()) })
  return true
}
export function dropSpot(l: string) {
  const { [l]: _, ...rest } = spotStore.get().spots
  persist(rest)
}
export function goSpot(l: string, h: BoardHandle | null) {
  const p = spotStore.get().spots[l], k = h?.cam(), v = h?.view()
  if (!p || !h || !k || !v) return false
  h.restoreCam(spotCam(p, v.w * k.s, v.h * k.s))
  return true
}

// ---- 등록 모드 ----
// 들어갈 때 입력칸·터미널 포커스를 잠깐 풂(누른 글자가 거기 들어가지 않게, 한글 조합도 안 시작되게), 끝나면 되돌림
let parked: HTMLElement | null = null
let unwatch = () => {}
type RegHooks = { board(): BoardHandle | null; notify(m: string): void }
let hooks: RegHooks = { board: () => null, notify: () => {} }

export function bindSpotDesk(hash: string | null, h: RegHooks) {
  hooks = h
  spotStore.set({ hash, spots: hash ? spotsOf(hash) : {}, reg: false })
  return () => {
    endSpotReg(false)
    hooks = { board: () => null, notify: () => {} }
    spotStore.set({ hash: null, spots: {}, reg: false })
  }
}

export const toggleSpotReg = () => (spotStore.get().reg ? endSpotReg(true) : startSpotReg())

function startSpotReg() {
  if (!spotStore.get().hash) return
  const a = document.activeElement
  parked = a instanceof HTMLElement && a !== document.body ? a : null
  parked?.blur()
  patch({ reg: true })
  // 순서 의존: 창 capture 단계에서 막고 stopImmediatePropagation — 터미널(xterm)·탁자 Esc(카메라 모드 끄기)보다 먼저 받아야 함
  const key = (e: KeyboardEvent) => {
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return // 수식키만 = 모드 유지
    const l = !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey ? spotLetter(e.code) : undefined
    if (e.ctrlKey && e.altKey) return endSpotReg(true) // 탁자 단축키(Ctrl+Alt+글자·숫자·화살표) = 모드 끝 + 그대로 처리
    // 그 밖의 키 = 막고 모드만 끝(OQ11(모드를 끝낸 키): 포커스를 바로 되돌리면 그 키가 터미널에 들어감 — Enter면 명령 실행)
    e.preventDefault()
    e.stopImmediatePropagation()
    if (l && saveSpot(l, hooks.board())) hooks.notify(`${l}에 화면 등록`)
    endSpotReg(true)
  }
  const down = (e: PointerEvent) => {
    if (!(e.target instanceof Element && e.target.closest('[data-spot-pill]'))) endSpotReg(false) // 알약 밖 누름 = 모드 끝(포커스는 누른 곳으로)
  }
  const blur = () => endSpotReg(false)
  window.addEventListener('keydown', key, true)
  window.addEventListener('pointerdown', down, true)
  window.addEventListener('blur', blur)
  unwatch = () => {
    window.removeEventListener('keydown', key, true)
    window.removeEventListener('pointerdown', down, true)
    window.removeEventListener('blur', blur)
  }
}

export function endSpotReg(refocus: boolean) {
  if (!spotStore.get().reg) return
  unwatch()
  unwatch = () => {}
  patch({ reg: false })
  const p = parked
  parked = null
  const a = document.activeElement
  if (refocus && p?.isConnected && (!a || a === document.body)) p.focus({ preventScroll: true })
}

export function dropSpotBy(l: string) {
  dropSpot(l)
  hooks.notify(`${l} 등록 지움`)
}

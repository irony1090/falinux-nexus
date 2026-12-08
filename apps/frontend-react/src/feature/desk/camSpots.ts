import type { BoardHandle, Cam } from '@/board'
import { createStore } from '@/common/util/store'
import { readUserPref, writeUserPref } from '@/common/util/userPrefs.util'

// 작업O·작업Q(화면 위치 등록, vault REF-cam-spots.md): 지금 화면(가운데 탁자 좌표 + 배율)을 글자 A~Z에 저장, 위치 판에서 이동. 이 브라우저·탁자별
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

// 등록 화면이 덮는 탁자 영역(지금 화면 크기 sw x sh px 기준) — 위치 판·미니맵 지도의 상자
export const spotRect = (p: CamSpot, sw: number, sh: number) => {
  const s = Math.min(ZMAX, Math.max(ZMIN, p.s)), w = sw / s, h = sh / s
  return { x: p.x - w / 2, y: p.y - h / 2, w, h }
}

const valid = (p: unknown): p is CamSpot => !!p && typeof p === 'object' && (['x', 'y', 's', 't'] as const).every((k) => Number.isFinite((p as CamSpot)[k])) && (p as CamSpot).s > 0
const load = (): All => {
  const v = readUserPref<unknown>(KEY, null)
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as All) : {}
}
const spotsOf = (hash: string): Spots => Object.fromEntries(Object.entries(load()[hash] ?? {}).filter(([l, p]) => /^[A-Z]$/.test(l) && valid(p)))

// hash = 지금 보는 탁자 / open = 위치 판(작업Q) / pick = 판의 글자 고르기(폰 등록) / shift = 판이 열린 동안 Shift 누름(PQ2)
export interface SpotState { hash: string | null; spots: Spots; open: boolean; pick: boolean; shift: boolean }
const CLOSED = { open: false, pick: false, shift: false }
export const spotStore = createStore<SpotState>({ hash: null, spots: {}, ...CLOSED })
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

// AQ2(화살표 방향 이동): 지금 화면 가운데에서 누른 방향 ±45도 안(along >= 20, cross <= along), 점수 along + cross x 2 가 가장 작은 글자
export type SpotDir = 'left' | 'right' | 'up' | 'down'
const DIRS: Record<SpotDir, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }
export function spotInDir(spots: Readonly<Spots>, from: { x: number; y: number }, dir: SpotDir): string | undefined {
  const [dx, dy] = DIRS[dir]
  let best: { l: string; score: number } | undefined
  for (const [l, p] of Object.entries(spots)) {
    const ex = p.x - from.x, ey = p.y - from.y
    const along = ex * dx + ey * dy, cross = Math.abs(ex * dy - ey * dx)
    if (along < 20 || cross > along) continue
    const score = along + cross * 2
    if (!best || score < best.score) best = { l, score }
  }
  return best?.l
}

// ---- 위치 판(작업Q, vault REF-cam-spots.md "작업Q") ----
type Hooks = { board(): BoardHandle | null; notify(m: string): void }
let hooks: Hooks = { board: () => null, notify: () => {} }
let parked: HTMLElement | null = null // 판을 키로 연 동안 풀어 둔 포커스(Esc·×로 닫으면 되돌림)
let unwatch = () => {}

export function bindSpotDesk(hash: string | null, h: Hooks) {
  hooks = h
  spotStore.set({ hash, spots: hash ? spotsOf(hash) : {}, ...CLOSED })
  return () => {
    closeSpotPanel(false)
    hooks = { board: () => null, notify: () => {} }
    spotStore.set({ hash: null, spots: {}, ...CLOSED })
  }
}

export const toggleSpotPanel = () => (spotStore.get().open ? closeSpotPanel(true) : openSpotPanel())

export function openSpotPanel() {
  if (!spotStore.get().hash || spotStore.get().open) return
  const a = document.activeElement
  parked = a instanceof HTMLElement && a !== document.body ? a : null
  parked?.blur() // 판이 열린 동안 누른 키가 터미널·입력칸에 들어가지 않게(한글 조합도 안 시작되게)
  patch({ open: true, pick: false, shift: false })
  // 판 밖 탭(움직임 없이 누르고 뗌) = 닫힘, 끌기(화면 이동)·두 손가락 = 유지(MQ4)
  const downs = new Map<number, { x: number; y: number; out: boolean }>()
  let moved = false
  const inside = (t: EventTarget | null) => t instanceof Element && !!t.closest('[data-spot-panel], [data-spot-btn]')
  const down = (e: PointerEvent) => {
    if (!downs.size) moved = false
    downs.set(e.pointerId, { x: e.clientX, y: e.clientY, out: !inside(e.target) })
    if (downs.size > 1) moved = true
  }
  const move = (e: PointerEvent) => {
    const d = downs.get(e.pointerId)
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLOP) moved = true
  }
  const up = (e: PointerEvent) => {
    const d = downs.get(e.pointerId)
    downs.delete(e.pointerId)
    if (d?.out && !moved && !downs.size) closeSpotPanel(false) // 포커스는 누른 곳으로
  }
  const cancel = (e: PointerEvent) => void (downs.delete(e.pointerId), (moved = true))
  // 순서 의존: 창 capture + stopImmediatePropagation — 터미널(xterm)·탁자 keydown(Esc = 카메라 모드 끄기, Ctrl+Alt 카드 이동)보다 먼저 받아 판이 열린 동안 키가 새지 않게.
  // keyHold(Table이 먼저 등록)는 이 앞에서 돌지만 판이 열린 동안 Ctrl+Alt 조합만 받음(CameraTools watchModeKeys skip)
  const key = (e: KeyboardEvent) => {
    if (spotStore.get().shift !== e.shiftKey) patch({ shift: e.shiftKey })
    if (MOD_KEYS.includes(e.key)) return void (e.key === 'Alt' && e.preventDefault()) // 수식키만 = 그대로(Ctrl+Alt 길게 = 판 닫기 게이지). Alt는 브라우저 메뉴 포커스만 막음
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey
    // 탁자 단축키(Ctrl+Alt+화살표·숫자) = 판을 닫고 그대로 처리(탁자 keydown이 이어서 받음)
    if (e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey && DESK_KEY.test(e.code)) return closeSpotPanel(true)
    // 그 밖의 키 = 판이 받고 탁자·터미널로는 안 넘김. 브라우저 단축키(Ctrl·Meta 조합, F1~F12)의 기본 동작은 그대로 둠
    e.stopImmediatePropagation()
    if (!(e.ctrlKey || e.metaKey || /^F\d+$/.test(e.key))) e.preventDefault()
    if (e.repeat || !plain) return
    if (e.key === 'Escape') return spotStore.get().pick ? patch({ pick: false }) : closeSpotPanel(true)
    const l = spotLetter(e.code), dir = ARROWS[e.code]
    if (l) {
      if (spotStore.get().pick) pickSpot(l)
      else if (!e.shiftKey && hasSpot(l)) goSpotBy(l)
      else saveSpotBy(l) // 없는 글자 = 등록, Shift+글자 = 덮어쓰기(PQ2)
    } else if (dir && !e.shiftKey) goSpotDir(dir)
  }
  const keyUp = (e: KeyboardEvent) => void (spotStore.get().shift !== e.shiftKey && patch({ shift: e.shiftKey }))
  const blur = () => patch({ shift: false })
  // 판이 열린 채 포커스가 입력칸·터미널로 감(터미널 글자 끌어 고르기 등) = 거기 입력하려는 것 -> 판을 닫음(한글 조합은 keydown 없이 들어가 막을 수 없음, 찾음-O1)
  const focusIn = (e: FocusEvent) => void (e.target instanceof Element && e.target.matches(TYPING) && !e.target.closest('[data-spot-panel]') && closeSpotPanel(false))
  window.addEventListener('pointerdown', down, true)
  window.addEventListener('pointermove', move, true)
  window.addEventListener('pointerup', up, true)
  window.addEventListener('pointercancel', cancel, true)
  window.addEventListener('keydown', key, true)
  window.addEventListener('keyup', keyUp, true)
  window.addEventListener('blur', blur)
  document.addEventListener('focusin', focusIn, true)
  unwatch = () => {
    window.removeEventListener('pointerdown', down, true)
    window.removeEventListener('pointermove', move, true)
    window.removeEventListener('pointerup', up, true)
    window.removeEventListener('pointercancel', cancel, true)
    window.removeEventListener('keydown', key, true)
    window.removeEventListener('keyup', keyUp, true)
    window.removeEventListener('blur', blur)
    document.removeEventListener('focusin', focusIn, true)
  }
}
const TAP_SLOP = 8
const MOD_KEYS = ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'AltGraph']
const DESK_KEY = /^(Arrow(Left|Right|Up|Down)|Digit[1-9])$/ // keysOff.ts isDeskKey와 같은 키
const ARROWS: Record<string, SpotDir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }
const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]' // xterm도 숨은 textarea가 포커스를 받음

// refocus = 판을 열기 전 포커스로 되돌림(Esc·×·[위치]), 판 밖 탭은 누른 곳으로
export function closeSpotPanel(refocus: boolean) {
  if (!spotStore.get().open) return
  unwatch()
  unwatch = () => {}
  patch(CLOSED)
  const p = parked
  parked = null
  const a = document.activeElement
  if (refocus && p?.isConnected && (!a || a === document.body)) p.focus({ preventScroll: true })
}

export const setSpotPick = (pick: boolean) => patch({ pick })

// 판에서 글자 = 등록 화면으로 이동(알림)
export function goSpotBy(l: string) {
  if (goSpot(l, hooks.board())) hooks.notify(`${l} 위치로 이동`)
}
// 화살표 = 지금 화면 가운데에서 그 방향의 등록 화면으로(AQ2)
export function goSpotDir(dir: SpotDir) {
  const v = hooks.board()?.view()
  if (!v) return
  const l = spotInDir(spotStore.get().spots, { x: v.x + v.w / 2, y: v.y + v.h / 2 }, dir)
  if (l) goSpotBy(l)
  else hooks.notify('그 방향에 등록된 화면 없음')
}
// 지금 화면을 그 글자에 저장(있으면 덮어씀)
export function saveSpotBy(l: string) {
  const had = hasSpot(l)
  if (saveSpot(l, hooks.board())) hooks.notify(had ? `${l}에 덮어써서 등록` : `${l}에 화면 등록`)
}
export function pickSpot(l: string) {
  saveSpotBy(l)
  patch({ pick: false })
}

export function dropSpotBy(l: string) {
  dropSpot(l)
  hooks.notify(`${l} 등록 지움`)
}

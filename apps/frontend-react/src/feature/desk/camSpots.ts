import type { BoardHandle, Cam } from '@/board'
import { createStore } from '@/common/util/store'
import { readUserPref, writeUserPref } from '@/common/util/userPrefs.util'
import { camModeStore, deskMode, setDeskMode } from './deskMode'
import { DESK_ZOOM } from './deskZoom'
import { navKeyOf, type NavKey } from './modeKeys'
import type { Split } from './zone/snap'
import { CAM_PAD_BOTTOM } from './zone/zoneCam'

// 작업O·작업Q(화면 위치 등록, vault REF-cam-spots.md): 지금 화면(가운데 탁자 좌표 + 배율)을 글자 A~Z에 저장, 위치 판에서 이동. 이 브라우저·탁자별
// id·sw·sh·split = FL-6b(위치 저장 확장, vault REF-fling.md "FL-6"): id = 카드가 "이 영역의 칸"임을 적는 값(다시 등록해도 같음),
// sw·sh = 등록한 순간의 화면 크기(px) -> 위치 영역 크기를 고정(창 크기가 바뀌어도 그대로), split = 영역의 경계선 비율. 옛 저장값엔 없음(fillSpots가 채움)
// pad = 영역에서 뺀 화면 아래 띠(px, 12-22). 없으면 0 = 옛 위치는 다시 등록할 때까지 그대로(fillSpots도 안 채움)
export interface CamSpot { x: number; y: number; s: number; t: number; id?: string; sw?: number; sh?: number; pad?: number; split?: Split } // x·y = 화면 가운데의 탁자 좌표
type Spots = Record<string, CamSpot> // 글자(A~Z) -> 화면
type All = Record<string, Spots> // 탁자 hash -> 글자들
const KEY = 'desk.camSpots'
const ZMIN = DESK_ZOOM.min, ZMAX = DESK_ZOOM.max

export const spotLetter = (code: string) => /^Key([A-Z])$/.exec(code)?.[1]
// 화면 -> 저장: 보이는 영역(탁자 좌표)의 가운데 + 배율
export const toSpot = (k: Cam, v: { x: number; y: number; w: number; h: number }, now: number): CamSpot => ({ x: v.x + v.w / 2, y: v.y + v.h / 2, s: k.s, t: now })
// 저장 -> 카메라: 지금 화면 크기(화면 px)에서 그 지점이 가운데, 그 배율
export function spotCam(p: CamSpot, sw: number, sh: number): Cam {
  const s = Math.min(ZMAX, Math.max(ZMIN, p.s))
  return { s, tx: sw / 2 - p.x * s, ty: sh / 2 - p.y * s }
}

const rectAt = (p: CamSpot, s: number, sw: number, sh: number) => ({ x: p.x - sw / s / 2, y: p.y - sh / s / 2, w: sw / s, h: sh / s })
// 등록 화면이 덮는 탁자 영역(지금 화면 크기 sw x sh px 기준) — 위치 판·미니맵 지도의 상자
export const spotRect = (p: CamSpot, sw: number, sh: number) => rectAt(p, Math.min(ZMAX, Math.max(ZMIN, p.s)), sw, sh)
// 위치 영역의 크기: 저장된 배율 그대로(옛 한도 250%까지) — 한도를 125%로 낮춰도 전에 등록한 영역·맞춘 카드가 그대로(ZM1 Q-ZM1b)
const AREA_SMAX = 2.5
// 아래 띠를 뺌 = 두 번 눌러 맞춤(fitCam)과 같은 칸이라, 세로로 꽉 찬 카드도 기준 배율로 맞음
export const spotAreaRect = (p: CamSpot, sw: number, sh: number) => {
  const s = Math.min(AREA_SMAX, Math.max(ZMIN, p.s)), r = rectAt(p, s, sw, sh)
  return { ...r, h: r.h - (p.pad ?? 0) / s }
}

const valid = (p: unknown): p is CamSpot => !!p && typeof p === 'object' && (['x', 'y', 's', 't'] as const).every((k) => Number.isFinite((p as CamSpot)[k])) && (p as CamSpot).s > 0
const load = (): All => {
  const v = readUserPref<unknown>(KEY, null)
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as All) : {}
}
const spotsOf = (hash: string): Spots => Object.fromEntries(Object.entries(load()[hash] ?? {}).filter(([l, p]) => /^[A-Z]$/.test(l) && valid(p)))

// hash = 지금 보는 탁자 / open = 위치 판(작업Q, 이동 모드가 켜진 동안 = CM1) / pick = 판의 글자 고르기(폰 등록) / shift = 판이 열린 동안 Shift 누름(PQ2)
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

// 지금 탁자 화면의 크기(화면 px) — 위치 영역의 크기 계산용(FL-5(위치 영역)). 보드가 아직 없으면 null
export function spotScreen(h: BoardHandle | null = hooks.board()) {
  const k = h?.cam(), v = h?.view()
  return k && v ? { sw: v.w * k.s, sh: v.h * k.s } : null
}
export const hasSpot = (l: string) => !!spotStore.get().spots[l]

// 위치 영역의 열쇠(서버 area_key 형식 = 영숫자·-·_ 1~64자). randomUUID는 https·localhost에서만 있음
const newKey = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`)
// 위치가 바뀜(다시 등록 = before·after 둘 다, 지움 = after 없음) -> 그 영역의 칸에 놓인 카드가 따라감(spotSnap.ts가 등록, FL-6e)
type SpotWatch = (letter: string, before: CamSpot | undefined, after: CamSpot | undefined) => string | void // 돌려준 말 = 등록 알림에 덧붙임(알림 자리는 하나, FL-C4)
let watch: SpotWatch = () => {}
export const watchSpots = (f: SpotWatch) => void (watch = f)

export function saveSpot(l: string, h: BoardHandle | null) {
  const k = h?.cam(), v = h?.view()
  if (!k || !v) return null
  const before = spotStore.get().spots[l]
  // 같은 글자에 다시 등록 = 같은 영역(열쇠·비율 그대로)이 새 자리·크기로
  const after: CamSpot = { ...toSpot(k, v, Date.now()), id: before?.id ?? newKey(), sw: Math.round(v.w * k.s), sh: Math.round(v.h * k.s), pad: CAM_PAD_BOTTOM, ...(before?.split && { split: before.split }) }
  persist({ ...spotStore.get().spots, [l]: after })
  return { note: (before && watch(l, before, after)) || '' }
}
export function dropSpot(l: string) {
  const { [l]: before, ...rest } = spotStore.get().spots
  persist(rest)
  if (before) watch(l, before, undefined)
}
// 옛 저장값(열쇠·화면 크기 없음)을 지금 화면 크기로 채움. 채웠으면 true
export function fillSpots(h: BoardHandle | null = hooks.board()) {
  const scr = spotScreen(h), { spots } = spotStore.get()
  if (!scr || Object.values(spots).every((p) => p.id && p.sw && p.sh)) return false
  persist(Object.fromEntries(Object.entries(spots).map(([l, p]) => [l, { ...p, id: p.id ?? newKey(), sw: p.sw ?? Math.round(scr.sw), sh: p.sh ?? Math.round(scr.sh) }])))
  return true
}
export function setSpotSplit(l: string, split: Split) {
  const p = spotStore.get().spots[l]
  if (p) persist({ ...spotStore.get().spots, [l]: { ...p, split } })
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

// ---- 위치 판(작업Q, vault REF-cam-spots.md "작업Q") = 이동 모드의 일부(CM1, REF-move-mode.md) ----
type Hooks = { board(): BoardHandle | null; notify(m: string): void; card?(n: number): void; nav?(k: NavKey): void } // card = n번째 카드로 카메라만(CM5), nav = 이전·앞으로·루트·최근 카드로 카메라만(KL4)
let hooks: Hooks = { board: () => null, notify: () => {} }
let unwatch = () => {}

// 판은 이동 모드(camModeStore.on)를 따라 열리고 닫힘. 포커스 해제는 setDeskMode가 판보다 먼저 함(MF2)
const syncPanel = () => {
  const on = camModeStore.get().on
  if (on && spotStore.get().hash && !spotStore.get().open) showPanel()
  else if (!on && spotStore.get().open) hidePanel()
}

export function bindSpotDesk(hash: string | null, h: Hooks) {
  hooks = h
  spotStore.set({ hash, spots: hash ? spotsOf(hash) : {}, ...CLOSED })
  const unsub = camModeStore.subscribe(syncPanel)
  syncPanel()
  return () => {
    unsub()
    hidePanel()
    hooks = { board: () => null, notify: () => {} }
    spotStore.set({ hash: null, spots: {}, ...CLOSED })
  }
}

function showPanel() {
  patch({ open: true, pick: false, shift: false })
  // 순서 의존: 창 capture + stopImmediatePropagation — 터미널(xterm)·탁자 keydown(Esc = 이동 모드 끄기)보다 먼저 받아 판이 열린 동안 키가 새지 않게.
  // keyHold(Table이 먼저 등록)는 이 앞에서 돌지만 판이 열린 동안 Alt만 받음(CameraTools watchModeKeys skip — Shift는 판의 덮어쓰기 키)
  const key = (e: KeyboardEvent) => {
    if (spotStore.get().shift !== e.shiftKey) patch({ shift: e.shiftKey })
    if (MOD_KEYS.includes(e.key)) return void (e.key === 'Alt' && e.preventDefault()) // 수식키만 = 그대로(Alt 길게 = 이동 모드 끄기 게이지). Alt는 브라우저 메뉴 포커스만 막음
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey
    // 그 밖의 키 = 판이 받고 탁자·터미널로는 안 넘김. 브라우저 단축키(Ctrl·Meta 조합, F1~F12)의 기본 동작은 그대로 둠
    e.stopImmediatePropagation()
    if (!(e.ctrlKey || e.metaKey || /^F\d+$/.test(e.key))) e.preventDefault()
    if (e.repeat || !plain) return
    if (e.key === 'Escape') return spotStore.get().pick ? patch({ pick: false }) : closeSpotPanel()
    const l = spotLetter(e.code), dir = ARROWS[e.code], nav = navKeyOf(e.code)
    if (l) {
      if (spotStore.get().pick) pickSpot(l)
      else if (!e.shiftKey && hasSpot(l)) goSpotBy(l)
      else saveSpotBy(l) // 없는 글자 = 등록, Shift+글자 = 덮어쓰기(PQ2)
    } else if (dir && !e.shiftKey) goSpotDir(dir)
    else if (nav && !e.shiftKey) hooks.nav?.(nav)
    else if (!e.shiftKey && !spotStore.get().pick && /^Digit[1-9]$/.test(e.code)) hooks.card?.(Number(e.code.slice(5)))
  }
  const keyUp = (e: KeyboardEvent) => void (spotStore.get().shift !== e.shiftKey && patch({ shift: e.shiftKey }))
  const blur = () => patch({ shift: false })
  // 판이 열린 채 포커스가 입력칸·터미널로 감(터미널 글자 끌어 고르기 등) = 거기 입력하려는 것 -> 판을 닫음(한글 조합은 keydown 없이 들어가 막을 수 없음, 찾음-O1)
  const focusIn = (e: FocusEvent) => void (e.target instanceof Element && e.target.matches(TYPING) && !e.target.closest('[data-spot-panel]') && closeSpotPanel())
  window.addEventListener('keydown', key, true)
  window.addEventListener('keyup', keyUp, true)
  window.addEventListener('blur', blur)
  document.addEventListener('focusin', focusIn, true)
  unwatch = () => {
    window.removeEventListener('keydown', key, true)
    window.removeEventListener('keyup', keyUp, true)
    window.removeEventListener('blur', blur)
    document.removeEventListener('focusin', focusIn, true)
  }
}
const MOD_KEYS = ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'AltGraph']
const ARROWS: Record<string, SpotDir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }
const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]' // xterm도 숨은 textarea가 포커스를 받음

function hidePanel() {
  if (!spotStore.get().open) return
  unwatch()
  unwatch = () => {}
  patch(CLOSED)
}

// 판 닫기(×·Esc·포커스가 입력칸으로) = 이동 모드 끝(CM3). 포커스는 안 되돌림(MF2)
export const closeSpotPanel = () => (deskMode() === 'cam' ? setDeskMode('normal') : hidePanel())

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
  const done = saveSpot(l, hooks.board())
  if (done) hooks.notify((had ? `${l}에 덮어써서 등록` : `${l}에 화면 등록`) + (done.note && ` · ${done.note}`))
}
export function pickSpot(l: string) {
  saveSpotBy(l)
  patch({ pick: false })
}

export function dropSpotBy(l: string) {
  dropSpot(l)
  hooks.notify(`${l} 등록 지움`)
}

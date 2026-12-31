import { createStore } from '@/common/util/store'
import { readUserPref, writeUserPref } from '@/common/util/userPrefs.util'
import { PILL_BAND } from './zone/zoneCam'

// 간이 이동 단추(12-09, vault REF-quick-move.md): [이동] 길게 누름·끌어 놓기 판정 + 십자키 자리(기기마다 기억, 보드 영역 안 비율)

export const QUICK_HOLD_MS = 400 // 보드 끌기 유지(gesture HOLD_MS)와 같음(P3(길게 누름 시간))
export const QUICK_DRAG_PX = 16 // D1(끌기 시작 판정): 넘으면 0.4초를 안 기다리고 바로 끌기
export const PAD_CELL = 44
export const PAD_SIZE = PAD_CELL * 3 + 2 // 3x3 칸 + 1px 틈 둘
const HALF = PAD_SIZE / 2
const EDGE = 4

export interface Pt { x: number; y: number }
export interface PadAt { fx: number; fy: number }

// [이동] 누름 하나의 상태: held = 0.4초 채움, drag = 16px 넘게 움직임
export interface Press { x0: number; y0: number; held: boolean; drag: boolean }
export const pressStart = (x: number, y: number): Press => ({ x0: x, y0: y, held: false, drag: false })
export const pressMove = (p: Press, x: number, y: number): Press => (p.drag || Math.hypot(x - p.x0, y - p.y0) <= QUICK_DRAG_PX ? p : { ...p, drag: true })
// 뗄 때: tap = 지금처럼 이동 모드 / quick = 저장 자리 / place = 뗀 곳에 놓음
export const pressEnd = (p: Press): 'tap' | 'quick' | 'place' => (p.drag ? 'place' : p.held ? 'quick' : 'tap')

export const PAD_NAV = 52 // 십자키 아래 이전·앞으로 줄(KL7): 띄움 8 + 높이 44
// 십자키 가운데를 영역(w x h) 안으로: 십자키 전체가 보이고 아래 알약 띠는 피함. foot = 십자키 아래에 붙은 줄의 높이
export function clampCenter(c: Pt, w: number, h: number, foot = 0): Pt {
  const fit = (v: number, lo: number, hi: number) => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)))
  return { x: fit(c.x, HALF + EDGE, w - HALF - EDGE), y: fit(c.y, HALF + EDGE, h - PILL_BAND - foot - HALF - EDGE) }
}
export const defaultCenter = (w: number, h: number, foot = 0): Pt => clampCenter({ x: w / 2, y: h }, w, h, foot) // 알약 바로 위 가운데
export const centerOf = (at: PadAt | null, w: number, h: number, foot = 0): Pt => (at ? clampCenter({ x: at.fx * w, y: at.fy * h }, w, h, foot) : defaultCenter(w, h, foot))
export const toAt = (c: Pt, w: number, h: number): PadAt => ({ fx: w ? c.x / w : 0.5, fy: h ? c.y / h : 0.5 })

const KEY = 'desk.quickPad'
const ok = (v: unknown): v is PadAt => {
  const a = v as PadAt
  return !!a && [a.fx, a.fy].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1)
}
const loadAt = (): PadAt | null => {
  const v = readUserPref<unknown>(KEY, null)
  return ok(v) ? v : null
}

// ghost = 끄는 중·준비됨에 보이는 흐린 십자키(가운데 px, 영역 기준). at = 저장 자리
export const quickPadStore = createStore<{ ghost: Pt | null; at: PadAt | null }>({ ghost: null, at: loadAt() })
export const setGhost = (ghost: Pt | null) => quickPadStore.set({ ...quickPadStore.get(), ghost })
export function savePadAt(at: PadAt) {
  const v = { fx: Math.min(1, Math.max(0, at.fx)), fy: Math.min(1, Math.max(0, at.fy)) }
  quickPadStore.set({ ...quickPadStore.get(), at: v })
  writeUserPref(KEY, v)
}

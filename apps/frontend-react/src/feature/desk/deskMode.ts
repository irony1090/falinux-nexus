import { createStore } from '@/common/util/store'
import type { Cam } from '@/board'
import { HOLD_IDLE, type KeyHold } from './keyHold'

// 탁자 모드(12-06, vault REF-select-mode.md): 기본 · 카메라 · 선택 중 하나만(K3(서로 바꾸기))
export type DeskMode = 'normal' | 'cam' | 'sel'

// 카메라 모드(12-05, vault REF-camera-mode.md): on = 켜짐 / arm = [영역]을 눌러 다음 한 번 끌기가 영역 그리기 / back = 영역 맞춤 전 카메라
export interface CamMode { on: boolean; arm: boolean; back: readonly Cam[] }
export const camModeStore = createStore<CamMode>({ on: false, arm: false, back: [] })

// 선택 모드: picked = 고른 카드 id(보드 항목 id = 문자열)
export interface SelMode { on: boolean; picked: ReadonlySet<string> }
const NONE: ReadonlySet<string> = new Set()
export const selModeStore = createStore<SelMode>({ on: false, picked: NONE })

// 키 길게 누르기 상태(keyHold.ts) — 게이지 알약·Alt 일시 카메라 모드가 봄
export const keyHoldStore = createStore<KeyHold>(HOLD_IDLE)

export const deskMode = (): DeskMode => (camModeStore.get().on ? 'cam' : selModeStore.get().on ? 'sel' : 'normal')

// 모드를 바꾸면 그 전 모드의 상태(카메라 되돌리기 기록·고른 카드)는 버림. 같은 모드면 그대로
// lost = 메뉴를 연 오른쪽 클릭이 방금 뺏은 포커스(그 칸을 원래 포커스로 기억)
export function setDeskMode(m: DeskMode, lost?: HTMLElement | null) {
  const from = deskMode()
  if (m === from) return
  if (from === 'normal') parkFocus(lost ?? null)
  const cam = camModeStore.get(), sel = selModeStore.get()
  if (cam.on || m === 'cam') camModeStore.set({ on: m === 'cam', arm: false, back: [] })
  if (sel.on || m === 'sel') selModeStore.set({ on: m === 'sel', picked: NONE })
  if (m === 'normal') unparkFocus()
}

// 작업K(모드 들어가면 포커스 해제, vault REF-camera-mode.md): 기본 -> 카메라·선택 = 포커스와 고른 카드(푸른 테두리)를 같이 풂(터미널에 포커스가 있으면 Esc로 못 나왔음).
// MF1(12-08): 기본으로 돌아올 때 되돌리는 건 폰에서 키보드가 열린 채 들어갔을 때만(KQ2b) — 포커스와 고른 카드를 같이. PC는 안 되돌림
// (되돌린 포커스에 보드가 그 입력칸으로 카메라를 옮겨 모드에서 옮긴 화면이 튐). Alt 누르는 동안의 일시 모드는 setDeskMode를 안 거쳐 그대로
// 순서 의존: keepCam은 blur보다 먼저 — blur로 키보드가 닫히면 보드가 열기 전 카메라로 돌아가는데, 모드에 들어온 사람에겐 화면이 튐(조율 1)
export interface ModeFocusHooks { kbOpen(): boolean; keepCam(): void; pick(): string | undefined; setPick(id: string | undefined): void }
const NO_HOOKS: ModeFocusHooks = { kbOpen: () => false, keepCam: () => {}, pick: () => undefined, setPick: () => {} }
let hooks = NO_HOOKS
let parked: { el: HTMLElement | null; kb: boolean; pick?: string } | null = null
export function bindModeFocus(h: ModeFocusHooks) {
  hooks = h
  return () => {
    hooks = NO_HOOKS
    parked = null
  }
}
function parkFocus(lost: HTMLElement | null) {
  const a = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
  const el = lost?.isConnected ? lost : a
  const kb = hooks.kbOpen()
  const pick = hooks.pick()
  parked = el || pick ? { el, kb, pick } : null
  if (pick) hooks.setPick(undefined)
  if (!a) return
  if (kb) hooks.keepCam()
  a.blur()
}
function unparkFocus() {
  const p = parked
  parked = null
  if (!p?.kb || !p.el?.isConnected) return
  const a = document.activeElement
  if (a && a !== document.body) return // 모드 안에서 다른 칸에 포커스를 줬으면 그대로
  if (p.pick && !hooks.pick()) hooks.setPick(p.pick)
  p.el.focus({ preventScroll: true })
}

const setPicked = (picked: ReadonlySet<string>) => selModeStore.set({ ...selModeStore.get(), picked })
export const togglePick = (id: string) => {
  const p = new Set(selModeStore.get().picked)
  if (!p.delete(id)) p.add(id)
  setPicked(p)
}
export const addPicks = (ids: readonly string[]) => setPicked(new Set([...selModeStore.get().picked, ...ids]))
export const clearPicks = () => selModeStore.get().picked.size && setPicked(NONE)
// 닫히거나 볼 수 없게 된 카드는 고름에서 뺌
export const keepPicks = (alive: (id: string) => boolean) => {
  const p = selModeStore.get().picked
  if ([...p].some((id) => !alive(id))) setPicked(new Set([...p].filter(alive)))
}

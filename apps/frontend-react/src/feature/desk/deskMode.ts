import { createStore } from '@/common/util/store'
import type { Cam } from '@/board'
import { dropDeskFocus } from './deskFocus'
import { HOLD_IDLE, type KeyHold } from './keyHold'

// 탁자 모드(12-06, vault REF-select-mode.md): 기본 · 카메라 · 선택 · 간이 이동(12-09, REF-quick-move.md) 중 하나만(K3(서로 바꾸기))
export type DeskMode = 'normal' | 'cam' | 'sel' | 'quick'

// 카메라 모드(12-05, vault REF-camera-mode.md): on = 켜짐 / arm = [영역]을 눌러 다음 한 번 끌기가 영역 그리기 / back = 영역 맞춤 전 카메라
export interface CamMode { on: boolean; arm: boolean; back: readonly Cam[] }
export const camModeStore = createStore<CamMode>({ on: false, arm: false, back: [] })

// 선택 모드: picked = 고른 카드 id(보드 항목 id = 문자열)
export interface SelMode { on: boolean; picked: ReadonlySet<string> }
const NONE: ReadonlySet<string> = new Set()
export const selModeStore = createStore<SelMode>({ on: false, picked: NONE })

// 간이 이동 모드([이동] 길게 누름으로 켜고 유지): 판 없음, 십자키 화살표 = Alt+화살표(CM4)
export const quickModeStore = createStore<{ on: boolean }>({ on: false })

// 키 길게 누르기 상태(keyHold.ts) — 게이지 알약·Alt 일시 카메라 모드가 봄
export const keyHoldStore = createStore<KeyHold>(HOLD_IDLE)

export const deskMode = (): DeskMode => (camModeStore.get().on ? 'cam' : selModeStore.get().on ? 'sel' : quickModeStore.get().on ? 'quick' : 'normal')

// 모드를 바꾸면 그 전 모드의 상태(카메라 되돌리기 기록·고른 카드)는 버림. 같은 모드면 그대로
// 기본·간이 -> 카메라·선택 = 포커스·고른 카드 해제(deskFocus.ts), 간이로 갈 때는 유지(QM-A(고른 카드 유지)), 기본으로 돌아올 때는 아무것도 안 되돌림
export function setDeskMode(m: DeskMode) {
  const from = deskMode()
  if (m === from) return
  if ((from === 'normal' || from === 'quick') && (m === 'cam' || m === 'sel')) dropDeskFocus()
  const cam = camModeStore.get(), sel = selModeStore.get()
  if (cam.on || m === 'cam') camModeStore.set({ on: m === 'cam', arm: false, back: [] })
  if (sel.on || m === 'sel') selModeStore.set({ on: m === 'sel', picked: NONE })
  if (quickModeStore.get().on || m === 'quick') quickModeStore.set({ on: m === 'quick' })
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

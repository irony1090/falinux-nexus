import { createStore, type ReadStore } from '@/common/util/store'
import type { Fields } from '../util/globalEnv.util'

// 고치는 중인 한 줄. 모듈에 둠: 접으면 몸통이 사라지고 끄는 동안 보드가 사본을 그려 카드 state로는 친 글자가 사라짐
export type EnvEdit = Fields & { base: Fields } & ({ kind: 'server' } | { kind: 'var'; id: number | null }) // id null = 새 변수
export type EditState = { uid?: number; edit?: EnvEdit; busy: boolean; error?: string }

const IDLE: EditState = { busy: false }
const state = createStore<EditState>(IDLE)
export const editStore: ReadStore<EditState> = state
export const ownEdit = (s: EditState, uid: number | undefined) => (s.uid === uid ? s : IDLE)

// 저장 중에는 다른 줄로 옮기거나 닫지 않음(끝난 저장이 새로 연 줄을 닫지 않게)
export function startEdit(uid: number | undefined, edit: EnvEdit) {
  if (!ownEdit(state.get(), uid).busy) state.set({ uid, edit, busy: false })
}
export function closeEdit(uid: number | undefined) {
  if (!ownEdit(state.get(), uid).busy) state.set({ uid, busy: false })
}
export function typeEdit(uid: number | undefined, field: keyof Fields, text: string) {
  const cur = ownEdit(state.get(), uid)
  if (cur.edit) state.set({ ...cur, edit: { ...cur.edit, [field]: text }, error: undefined })
}

// job이 되면 고치기 줄을 닫고, 안 되면 서버 글을 남김
export async function runEdit(uid: number | undefined, job: () => Promise<unknown>) {
  const cur = ownEdit(state.get(), uid)
  if (!cur.edit || cur.busy) return
  state.set({ ...cur, busy: true, error: undefined })
  try {
    await job()
    if (state.get().uid === uid) state.set({ uid, busy: false })
  } catch (err) {
    if (state.get().uid === uid) state.set({ ...state.get(), busy: false, error: (err as { message?: string })?.message || '요청에 실패했습니다' })
  }
}

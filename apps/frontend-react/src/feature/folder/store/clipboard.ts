import { createStore, type ReadStore } from '@/common/util/store'
import { readUserPref, userPrefKey, writeUserPref } from '@/common/util/userPrefs.util'
import type { NodeResponse } from '@/feature/node/api/node.api'
import { authStore } from '@/feature/user/store/auth.store'
import { toClip, type ClipMode, type ClipNode } from '../util/rules'

// 노드 클립보드(복사·잘라내기) — 모든 폴더 카드가 같은 값을 봄(Vue nodeClipboard.store.ts, REF-node-clipboard.md)
// 저장 = userPrefs(같은 브라우저 탭끼리 공유, 로그아웃 때 전부 삭제)
export type Clip = { mode: ClipMode; nodes: ClipNode[] }

const KEY = 'nodeClipboard'
const empty = (): Clip => ({ mode: 'copy', nodes: [] })

// 저장값 모양이 다르면(옛 형식·손상) 비운 것으로
const read = (): Clip => {
  const v = readUserPref<Clip | null>(KEY, null)
  return v && (v.mode === 'copy' || v.mode === 'cut') && Array.isArray(v.nodes) ? v : empty()
}

const store = createStore<Clip>(read())
export const clipStore: ReadStore<Clip> = store

const save = (next: Clip) => {
  store.set(next)
  writeUserPref(KEY, next)
}

// storage 이벤트는 다른 탭의 변경만 온다(key null = 전체 삭제)
window.addEventListener('storage', (e) => {
  if (e.key === null || e.key === userPrefKey(KEY)) store.set(read())
})

// 순서 의존: 로그아웃은 auth를 먼저 바꾸고 userPrefs를 지운다(구독자는 지우기 전에 불림) -> 로그아웃이면 읽지 말고 비움
let lastAuth = authStore.get().auth
authStore.subscribe(() => {
  const auth = authStore.get().auth
  if (auth === lastAuth) return
  lastAuth = auth
  store.set(auth ? read() : empty())
})

// SM3(클립보드 담기): 고른 것으로 바꾼다
export const copyNodes = (nodes: readonly NodeResponse[]) => save({ mode: 'copy', nodes: nodes.map(toClip) })
export const cutNodes = (nodes: readonly NodeResponse[]) => save({ mode: 'cut', nodes: nodes.map(toClip) })
export const clearClip = () => save(empty())

// 붙여넣기에 성공한 것을 뺀다 — 잘라내기만(CP4(붙여넣은 뒤): 복사는 유지)
export const removeClipIds = (ids: readonly number[]) => {
  if (!ids.length) return
  const drop = new Set(ids)
  const cur = store.get()
  save({ ...cur, nodes: cur.nodes.filter((n) => !drop.has(n.id)) })
}

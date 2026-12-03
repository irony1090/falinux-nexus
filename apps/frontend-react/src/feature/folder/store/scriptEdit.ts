import { createStore, type ReadStore } from '@/common/util/store'
import type { NodeResponse } from '@/feature/node/api/node.api'
import { authStore } from '@/feature/user/store/auth.store'

// 스크립트 내용 편집 창은 앱에 한 벌(RootLayout의 ScriptEditHost) — 카드를 닫거나 탁자를 바꿔도 쓰던 내용이 남음(F4 미룬 9(편집 창 자리))
export type ScriptEdit = { node: NodeResponse; readOnly: boolean }
const store = createStore<ScriptEdit | null>(null)
export const scriptEditStore: ReadStore<ScriptEdit | null> = store
export const openScriptEdit = (node: NodeResponse, readOnly: boolean) => store.set({ node, readOnly })
export const closeScriptEdit = () => store.set(null)

// 로그아웃·계정 바뀜이면 닫음
let lastAuth = authStore.get().auth
authStore.subscribe(() => {
  const auth = authStore.get().auth
  if (auth === lastAuth) return
  lastAuth = auth
  store.set(null)
})

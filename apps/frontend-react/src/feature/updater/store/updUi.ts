import { createStore } from '@/common/util/store'

// 목록 카드의 탭·검색·필터·쪽. 주소에는 저장하지 않음(?t=는 카드 배치만, F7-Q2(배치 저장)) — 새로고침하면 기본값
export type UpdTab = 'devices' | 'commons'
export const UPD_FILTERS: Record<UpdTab, readonly (readonly [key: string, label: string])[]> = {
  devices: [['all', '전체'], ['nobuild', '빌드 없음'], ['nokey', '키 없음']],
  commons: [['all', '전체'], ['unused', '안 쓰임']],
}
export type ListState = { tab: UpdTab; q: string; filter: string; page: number; size: number }

export const listStore = createStore<ListState>({ tab: 'devices', q: '', filter: 'all', page: 1, size: 10 })
export const patchList = (p: Partial<ListState>) => listStore.set({ ...listStore.get(), ...p })
export const pickTab = (tab: UpdTab) => {
  if (tab !== listStore.get().tab) patchList({ tab, q: '', filter: 'all', page: 1 })
}

// 장비 루트를 만든 직후 받은 키 — 장비 카드가 처음 열릴 때 펼쳐 보인다. 읽기와 지우기를 나눔(StrictMode가 초기값 함수를 두 번 부름)
export const freshKeys = new Map<string, string>()

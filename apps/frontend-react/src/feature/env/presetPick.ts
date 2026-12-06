import { createStore, type ReadStore } from '@/common/util/store'

// 프리셋 골라 실행 창 요청(시안 ③). 창 = PresetPick.tsx(Table에 하나). 한 번에 하나: 떠 있는 동안 새로 부르면 앞 요청은 취소(null)
export interface PresetPickReq {
  what: string // 실행할 것의 이름(스크립트·파일)
  instance: string // 대상 장비 instance(main#sub)
  resolve(ids: number[] | null): void // 고른 프리셋 id(빈 배열 = 없이), 취소 = null
}

const store = createStore<PresetPickReq | null>(null)
export const presetPickStore: ReadStore<PresetPickReq | null> = store

export function pickPresets(what: string, instance: string): Promise<number[] | null> {
  store.get()?.resolve(null)
  return new Promise((resolve) => store.set({ what, instance, resolve }))
}

export function answerPresets(ids: number[] | null) {
  const cur = store.get()
  if (!cur) return
  store.set(null)
  cur.resolve(ids)
}

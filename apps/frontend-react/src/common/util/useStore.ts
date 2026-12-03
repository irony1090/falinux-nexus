import { useSyncExternalStore } from 'react'
import type { ReadStore } from './store'

export const useStore = <T>(store: ReadStore<T>): T => useSyncExternalStore(store.subscribe, store.get)
// 일부만 읽음: sel 결과(원시값)가 바뀔 때만 다시 그림
export const useStoreSel = <T, R>(store: ReadStore<T>, sel: (v: T) => R): R => useSyncExternalStore(store.subscribe, () => sel(store.get()))

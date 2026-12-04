// React 밖에서 쓰는 작은 값 저장소(소켓 상태·로그인 상태). React는 useStore(useStore.ts)로 읽는다
export interface ReadStore<T> {
  get(): T
  subscribe(listener: () => void): () => void
}
export interface Store<T> extends ReadStore<T> {
  set(next: T): void
}

export const createStore = <T>(initial: T): Store<T> => {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return
      value = next
      listeners.forEach((l) => l())
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}

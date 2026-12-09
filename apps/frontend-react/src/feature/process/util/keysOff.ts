import { readUserPref, writeUserPref } from '@/common/util/userPrefs.util'
import { createStore, type ReadStore } from '@/common/util/store'

// 단축키-1(카드별 단축키 끄기, vault REF-react-rework-f3.md): 터미널마다 "이 카드에서 탁자 단축키 끄기".
// 이 브라우저에만 저장(카드 state는 그 탁자를 보는 모두가 같이 쓰는 값이라 안 씀)
const KEY = 'term.keysOff'
const store = createStore<readonly string[]>(readUserPref<string[]>(KEY, []))
export const keysOffStore: ReadStore<readonly string[]> = store

export const isKeysOff = (uid: string) => store.get().includes(uid)
export function setKeysOff(uid: string, off: boolean) {
  const next = store.get().filter((u) => u !== uid)
  if (off) next.push(uid)
  store.set(next)
  writeUserPref(KEY, next)
}

// 탁자 단축키(카드 고르기, CM4·CM6 vault REF-move-mode.md): Alt+화살표. 옛 Ctrl+Alt+화살표·숫자는 없앰(리눅스 데스크톱 전환과 겹침)
// 탁자가 가져갈 때는 keyHold가 창 capture에서 끊으므로 터미널(xterm)에는 넘기는 처리가 따로 없음 — 안 가져간 빠른 Alt+화살표는 터미널이 그대로 받음
export const isDeskKey = (e: KeyboardEvent) => e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey && /^Arrow(Left|Right|Up|Down)$/.test(e.code)

// 탁자 쪽에서: 지금 입력 중인 터미널이 단축키를 껐는가(포커스가 그 터미널 안)
export function deskKeysOffAt(target: EventTarget | null) {
  const uid = target instanceof Element ? target.closest('[data-term-uid]')?.getAttribute('data-term-uid') : null
  return !!uid && isKeysOff(uid)
}

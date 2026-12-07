import { readUserPref, writeUserPref } from '@/common/util/userPrefs.util'
import { createStore, type ReadStore } from '@/common/util/store'
import { isSpotKey } from '@/feature/desk/camSpots'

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

// 탁자 단축키(카드 사이 이동): Ctrl+Alt+화살표·숫자. e.code로 봄(Ctrl+Alt가 글자를 바꾸는 자판)
export const isDeskKey = (e: KeyboardEvent) =>
  e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey && /^(Arrow(Left|Right|Up|Down)|Digit[1-9])$/.test(e.code)

// xterm 키 처리에서: true = xterm이 이 키를 PTY로 보내지 않고 탁자에 넘김
// 작업O: 등록된 글자의 Ctrl+Alt+글자도(등록 안 된 글자는 터미널 프로그램으로)
export const passDeskKey = (e: KeyboardEvent, uid: string) => (isDeskKey(e) || isSpotKey(e)) && !isKeysOff(uid)

// 탁자 쪽에서: 지금 입력 중인 터미널이 단축키를 껐는가(포커스가 그 터미널 안)
export function deskKeysOffAt(target: EventTarget | null) {
  const uid = target instanceof Element ? target.closest('[data-term-uid]')?.getAttribute('data-term-uid') : null
  return !!uid && isKeysOff(uid)
}

import type { SocketContext } from '../socket/socket'
import { createStore, type ReadStore } from './store'

// 탭 id: 서버가 소켓 연결 직후 TAB:ID로 발급한다 — REF-process-sync.md "탭 id 수명"
// sessionStorage = 탭마다 따로 + 새로고침해도 유지. localStorage는 모든 탭이 공유하므로 쓰면 안 된다

const KEY = 'nexus.tabId'
export const TAB_ID_HEADER = 'X-Tab-Id'

let memory = '' // 저장소를 못 쓰는 환경(시크릿 창 등) 대비
const ready = createStore(false) // 이번 소켓 연결에서 TAB:ID를 받았는지 — 받기 전엔 실행 버튼 비활성

export const tabReady: ReadStore<boolean> = ready

export const readTabId = (): string => {
  if (memory) return memory
  try {
    return sessionStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

const writeTabId = (id: string) => {
  memory = id
  try {
    sessionStorage.setItem(KEY, id)
  } catch {
    /* 저장 불가 */
  }
}

// 소켓을 만든 곳에서 한 번 호출(앱 수명이라 해제 안 함)
export const bindTabId = (socket: SocketContext) => {
  socket.on<{ tabId: string }>('TAB:ID', (ev) => {
    writeTabId(ev.tabId)
    ready.set(true)
  })
  socket.status.subscribe(() => {
    if (socket.status.get() !== 'CONNECTED') ready.set(false)
  })
}

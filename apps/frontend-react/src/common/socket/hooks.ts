import { useEffect, useRef } from 'react'
import { useStore } from '../util/useStore'
import { appSocket } from './appSocket'
import type { SocketStatus } from './socket'

// 소켓 핵심은 socket.ts(React 밖). React 쪽은 읽기·구독만 하는 얇은 훅

export const useSocketStatus = (): SocketStatus => useStore(appSocket.status)

// 이 컴포넌트가 떠 있는 동안만 EVENT를 받는다(unmount 때 해제). handler는 매 렌더 최신 것을 쓴다
export const useSocketEvent = <D = unknown>(type: string, handler: (data: D) => void) => {
  const latest = useRef(handler)
  latest.current = handler
  useEffect(() => appSocket.on<D>(type, (d) => latest.current(d)), [type])
}

// 다시 연결됐을 때 한 번(처음 연결은 제외)
export const useSocketResync = (handler: () => void) => {
  const latest = useRef(handler)
  latest.current = handler
  useEffect(() => appSocket.onResync(() => latest.current()), [])
}

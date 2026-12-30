import type { SocketContext } from '@/common/socket/socket'
import { createStore, type ReadStore } from '@/common/util/store'

// 터미널 카드의 AI 표시 상태(React 밖). 약속 = vault REF-agent-mcp.md "약속"(PROCESS:AGENT)

export type AgentState = 'read' | 'write' | 'ask'
export type AgentEvent = { uid: string; state: AgentState | '' }
export type AgentLive = { read?: boolean; write?: boolean; ask?: boolean } // ask 없음 = 신호를 아직 못 받음 -> card.agentAsk

export const AGENT_SHOW_MS = 3000

const store = createStore<Readonly<Record<string, AgentLive>>>({})
export const agentStore: ReadStore<Readonly<Record<string, AgentLive>>> = store

const timers = new Map<string, ReturnType<typeof setTimeout>>() // 열쇠 = 상태 + uid: read·write의 만료를 따로 셈
const put = (uid: string, p: AgentLive) => store.set({ ...store.get(), [uid]: { ...store.get()[uid], ...p } })

// 입력 > 질문 > 읽기 — 질문은 답할 때까지 남아야 해서 읽기가 덮지 않음
export const agentStateOf = (live: AgentLive | undefined, cardAsk?: boolean): AgentState | '' =>
  live?.write ? 'write' : (live?.ask ?? cardAsk) ? 'ask' : live?.read ? 'read' : ''

// ''는 질문만 끔: read·write는 스스로 꺼짐(''가 방금 온 write를 지우면 순서에 기대게 됨)
export function onAgent({ uid, state }: AgentEvent) {
  if (state === 'ask' || state === '') return put(uid, { ask: state === 'ask' })
  if (state !== 'read' && state !== 'write') return
  const key = `${state} ${uid}`
  clearTimeout(timers.get(key))
  timers.set(key, setTimeout(() => (timers.delete(key), put(uid, { [state]: false })), AGENT_SHOW_MS))
  put(uid, { [state]: true })
}

export function resetAgents() {
  timers.forEach(clearTimeout)
  timers.clear()
  store.set({})
}

// 앱 시작 때 한 번. 다시 붙으면 비움: 끊긴 사이의 ''를 놓쳤을 수 있고, 탁자를 다시 읽은 card.agentAsk가 원본
export function bindAgent(s: SocketContext) {
  s.on<AgentEvent>('PROCESS:AGENT', onAgent)
  s.onResync(resetAgents)
}

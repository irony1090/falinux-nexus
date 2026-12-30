import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SocketContext } from '@/common/socket/socket'
import { AGENT_SHOW_MS, agentStateOf, agentStore, bindAgent, onAgent, resetAgents } from './agent.store'

const shown = (uid = 'a', cardAsk?: boolean) => agentStateOf(agentStore.get()[uid], cardAsk)
const pass = (ms: number) => vi.advanceTimersByTime(ms)

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  resetAgents()
  vi.useRealTimers()
})

describe('AM6(카드 머리) 상태 store', () => {
  it.each(['read', 'write'] as const)('%s = 3초 뒤 꺼짐', (state) => {
    onAgent({ uid: 'a', state })
    pass(AGENT_SHOW_MS - 1)
    expect(shown()).toBe(state)
    pass(1)
    expect(shown()).toBe('')
  })

  it('다시 오면 마지막으로 온 때부터 3초', () => {
    onAgent({ uid: 'a', state: 'read' })
    pass(2000)
    onAgent({ uid: 'a', state: 'read' })
    pass(2999)
    expect(shown()).toBe('read')
    pass(1)
    expect(shown()).toBe('')
  })

  it('입력 중에 온 읽기는 입력을 덮지 않고, 입력이 끝난 뒤 남은 시간만큼 보임', () => {
    onAgent({ uid: 'a', state: 'write' })
    pass(2000)
    onAgent({ uid: 'a', state: 'read' })
    expect(shown()).toBe('write')
    pass(1000)
    expect(shown()).toBe('read')
    pass(2000)
    expect(shown()).toBe('')
  })

  it('읽기 중에 입력이 오면 바로 입력', () => {
    onAgent({ uid: 'a', state: 'read' })
    onAgent({ uid: 'a', state: 'write' })
    expect(shown()).toBe('write')
  })

  it("질문은 ''까지 남고 읽기가 덮지 않음", () => {
    onAgent({ uid: 'a', state: 'ask' })
    onAgent({ uid: 'a', state: 'read' })
    expect(shown()).toBe('ask')
    pass(60_000)
    expect(shown()).toBe('ask')
    onAgent({ uid: 'a', state: '' })
    expect(shown()).toBe('')
  })

  it("''는 읽기·입력을 끄지 않음", () => {
    onAgent({ uid: 'a', state: 'ask' })
    onAgent({ uid: 'a', state: 'write' })
    onAgent({ uid: 'a', state: '' })
    expect(shown()).toBe('write')
    pass(AGENT_SHOW_MS)
    expect(shown()).toBe('')
  })

  it("처음 값 = card.agentAsk, ''를 받으면 카드 값보다 앞섬", () => {
    expect(shown('a', true)).toBe('ask')
    onAgent({ uid: 'a', state: 'read' })
    expect(shown('a', true)).toBe('ask') // 읽기 신호만으로는 질문이 안 꺼짐
    onAgent({ uid: 'a', state: '' })
    pass(AGENT_SHOW_MS)
    expect(shown('a', true)).toBe('')
  })

  it('uid마다 따로, 모르는 상태 값은 버림', () => {
    onAgent({ uid: 'a', state: 'write' })
    onAgent({ uid: 'b', state: 'ask' })
    onAgent({ uid: 'b', state: 'open' as never })
    expect([shown('a'), shown('b'), shown('c')]).toEqual(['write', 'ask', ''])
  })

  it('소켓 신호를 받고, 다시 붙으면 비워 card.agentAsk로 돌아감', () => {
    let event: (d: unknown) => void = () => {}
    let resync = () => {}
    bindAgent({ on: (_: string, h: (d: unknown) => void) => (event = h), onResync: (h: () => void) => (resync = h) } as unknown as SocketContext)
    event({ uid: 'a', state: 'ask' })
    event({ uid: 'a', state: 'read' })
    resync()
    expect(shown('a', false)).toBe('')
    pass(AGENT_SHOW_MS)
    expect(agentStore.get()).toEqual({})
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSocket } from './socket'

// 가짜 WebSocket: 시험이 열림·끊김·수신을 직접 일으킨다(가짜 타이머로 재연결 간격을 잰다)
class FakeWS {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3
  static all: FakeWS[] = []
  readyState = 0
  binaryType = ''
  closed = false
  sent: Array<{ k: number; id: number; t: string; d?: unknown }> = []
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onerror: ((ev: unknown) => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  constructor(public url: string) {
    FakeWS.all.push(this)
  }
  send(data: string) {
    this.sent.push(JSON.parse(data))
  }
  close() {
    this.readyState = 3
    this.closed = true
  }
  open() {
    this.readyState = 1
    this.onopen?.()
  }
  drop() {
    this.readyState = 3
    this.onclose?.()
  }
  receive(frame: object) {
    this.onmessage?.({ data: JSON.stringify(frame) })
  }
}
const last = () => FakeWS.all[FakeWS.all.length - 1]
const count = () => FakeWS.all.length

beforeEach(() => {
  FakeWS.all = []
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeWS)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('재연결 간격', () => {
  it('붙었다 끊기면 2초, 그 뒤 실패할 때마다 두 배로 30초까지', () => {
    const s = createSocket('ws://x')
    s.connect()
    last().open()
    last().drop()
    for (const delay of [2000, 4000, 8000, 16000, 30000, 30000]) {
      const before = count()
      vi.advanceTimersByTime(delay - 1)
      expect(count()).toBe(before) // 간격이 차기 전엔 새 소켓 없음
      vi.advanceTimersByTime(1)
      expect(count()).toBe(before + 1)
      last().drop() // 열리기 전에 실패
    }
  })

  it('다시 붙으면 간격이 2초로 돌아간다', () => {
    const s = createSocket('ws://x')
    s.connect()
    last().drop() // 첫 시도 실패 -> 4초
    vi.advanceTimersByTime(4000)
    last().drop() // -> 8초
    vi.advanceTimersByTime(8000)
    last().open()
    last().drop()
    const before = count()
    vi.advanceTimersByTime(1999)
    expect(count()).toBe(before)
    vi.advanceTimersByTime(1)
    expect(count()).toBe(before + 1)
  })

  it('disconnect 뒤에는 재연결하지 않는다', () => {
    const s = createSocket('ws://x')
    s.connect()
    last().open()
    s.disconnect()
    vi.advanceTimersByTime(60_000)
    expect(count()).toBe(1)
    expect(s.status.get()).toBe('PENDING')
  })

  it('연결 중에 connect를 또 불러도 소켓은 하나', () => {
    const s = createSocket('ws://x')
    s.connect()
    s.connect()
    expect(count()).toBe(1)
  })
})

describe('wake', () => {
  it('연결을 시작하지 않았으면(로그아웃) 아무것도 안 한다', () => {
    const s = createSocket('ws://x')
    s.wake()
    expect(count()).toBe(0)
  })

  it('연결 중인 채 5초가 안 지났으면 그대로, 5초가 지나면 버리고 새로 연다', () => {
    const s = createSocket('ws://x')
    s.connect()
    const first = last()
    vi.advanceTimersByTime(4999)
    s.wake()
    expect(count()).toBe(1)
    vi.advanceTimersByTime(1)
    s.wake()
    expect(count()).toBe(2)
    expect(first.closed).toBe(true)
  })

  it('끊겨 기다리는 중이면 기다리지 않고 바로 연결한다', () => {
    const s = createSocket('ws://x')
    s.connect()
    last().open()
    last().drop() // 2초 뒤 재연결 예약
    s.wake()
    expect(count()).toBe(2)
  })

  it('연결됨이면 PING을 보내고, 3초 안에 응답이 없으면 죽은 연결로 보고 새로 연다', () => {
    const s = createSocket('ws://x')
    s.connect()
    last().open()
    s.wake()
    expect(last().sent.at(-1)?.t).toBe('PING')
    vi.advanceTimersByTime(2999)
    expect(count()).toBe(1)
    vi.advanceTimersByTime(1)
    return Promise.resolve().then(() => {
      expect(count()).toBe(2)
    })
  })

  it('PING에 응답이 오면(오류 응답이어도) 연결을 유지한다', async () => {
    const s = createSocket('ws://x')
    s.connect()
    last().open()
    s.wake()
    const ping = last().sent.at(-1)!
    last().receive({ k: 1, id: ping.id, t: 'PING', e: 'unknown type' }) // 옛 서버엔 PING이 없음
    await vi.advanceTimersByTimeAsync(10_000)
    expect(count()).toBe(1)
  })
})

describe('resync 신호', () => {
  it('처음 연결에는 안 부르고, 끊겼다 다시 붙으면 부른다', () => {
    const s = createSocket('ws://x')
    const resync = vi.fn()
    s.onResync(resync)
    s.connect()
    last().open()
    expect(resync).not.toHaveBeenCalled()
    last().drop()
    vi.advanceTimersByTime(2000)
    last().open()
    expect(resync).toHaveBeenCalledTimes(1)
  })

  it('해제하면 더 안 부른다', () => {
    const s = createSocket('ws://x')
    const resync = vi.fn()
    const off = s.onResync(resync)
    s.connect()
    last().open()
    off()
    last().drop()
    vi.advanceTimersByTime(2000)
    last().open()
    expect(resync).not.toHaveBeenCalled()
  })
})

describe('call · on', () => {
  it('RES를 id로 맞춰 돌려주고, 오류 응답은 reject', async () => {
    const s = createSocket('ws://x')
    s.connect()
    last().open()
    const ok = s.call<number>('A')
    const bad = s.call('B')
    const [a, b] = last().sent
    last().receive({ k: 1, id: b.id, t: 'B', e: 'nope' })
    last().receive({ k: 1, id: a.id, t: 'A', d: 7 })
    await expect(ok).resolves.toBe(7)
    await expect(bad).rejects.toThrow('nope')
  })

  it('연결 전에는 reject, 시간이 지나면 timeout, disconnect하면 매달린 call도 reject', async () => {
    const s = createSocket('ws://x')
    await expect(s.call('A')).rejects.toThrow('not connected')
    s.connect()
    last().open()
    const slow = s.call('S', undefined, { timeout: 100 })
    const slowResult = expect(slow).rejects.toThrow('call timeout')
    await vi.advanceTimersByTimeAsync(100)
    await slowResult
    const hung = s.call('H')
    const hungResult = expect(hung).rejects.toThrow('disconnected')
    s.disconnect()
    await hungResult
  })

  it('EVENT는 같은 type의 모든 구독자에게 가고, 해제하면 안 간다', () => {
    const s = createSocket('ws://x')
    s.connect()
    last().open()
    const a = vi.fn()
    const b = vi.fn()
    const offA = s.on('E', a)
    s.on('E', b)
    last().receive({ k: 2, id: 0, t: 'E', d: { n: 1 } })
    offA()
    last().receive({ k: 2, id: 0, t: 'E', d: { n: 2 } })
    expect(a.mock.calls).toEqual([[{ n: 1 }]])
    expect(b.mock.calls).toEqual([[{ n: 1 }], [{ n: 2 }]])
  })

  it('url이 함수면 연결할 때마다 다시 만든다(탭 id를 싣기 위해)', () => {
    let n = 0
    const s = createSocket(() => `ws://x/?n=${++n}`)
    s.connect()
    last().open()
    last().drop()
    vi.advanceTimersByTime(2000)
    expect(FakeWS.all.map((w) => w.url)).toEqual(['ws://x/?n=1', 'ws://x/?n=2'])
  })
})

import { describe, expect, it } from 'vitest'
import { afterOff, fromStart, liveCut, type Chunk } from './util/seam'
import { isDeskKey } from './util/keysOff'

const bytes = (s: string) => new TextEncoder().encode(s)
const text = (parts: Uint8Array[]) => parts.map((p) => new TextDecoder().decode(p)).join('')
// 'abcde' 'fghij' 'klmno' = 누적 5·10·15
const chunks = (): Chunk[] => [
  { bytes: bytes('abcde'), off: 5 },
  { bytes: bytes('fghij'), off: 10 },
  { bytes: bytes('klmno'), off: 15 },
]

describe('afterOff — 스냅샷 뒤 보관분(지킴-2(이음매))', () => {
  it('from이 없으면 전부 쓴다', () => {
    const r = afterOff(chunks())
    expect(text(r.parts)).toBe('abcdefghijklmno')
    expect(r).toMatchObject({ gap: false, end: 15 })
  })
  it('이미 그려진 묶음은 버리고 걸친 묶음은 뒷부분만', () => {
    const r = afterOff(chunks(), 7)
    expect(text(r.parts)).toBe('hijklmno')
    expect(r).toMatchObject({ gap: false, end: 15 })
  })
  it('from 뒤 첫 묶음이 from보다 뒤에서 시작하면 사이가 빈 것', () => {
    const r = afterOff(chunks().slice(1), 2)
    expect(text(r.parts)).toBe('fghijklmno')
    expect(r.gap).toBe(true)
  })
  it('재발 방지: 보관분이 전부 스냅샷 안쪽이면 아무것도 안 쓰고 끝은 from 그대로', () => {
    const r = afterOff(chunks(), 20)
    expect(r.parts).toHaveLength(0)
    expect(r.end).toBe(20) // 15로 내려가면 스냅샷보다 먼저 만들어진 늦은 묶음(off 18)이 한 번 더 그려진다
    expect(liveCut(bytes('pqr'), 18, r.end).bytes).toBeUndefined()
  })
  it('보관분이 없으면 끝 = from', () => {
    expect(afterOff([], 9)).toMatchObject({ parts: [], gap: false, end: 9 })
  })
})

describe('liveCut — 실시간 묶음', () => {
  it('off가 없으면 그대로', () => {
    expect(text([liveCut(bytes('xy'), undefined, 3).bytes!])).toBe('xy')
  })
  it('처음 받는 묶음은 그대로 쓰고 off를 기억', () => {
    expect(liveCut(bytes('abc'), 3, undefined)).toMatchObject({ gap: false, last: 3 })
  })
  it('같은 출력이 다시 오면 버린다', () => {
    const r = liveCut(bytes('abc'), 3, 5)
    expect(r.bytes).toBeUndefined()
    expect(r.last).toBe(5)
  })
  it('겹친 앞부분만 버린다', () => {
    const r = liveCut(bytes('defgh'), 8, 5) // 3~8 중 5 뒤만
    expect(text([r.bytes!])).toBe('fgh')
    expect(r).toMatchObject({ gap: false, last: 8 })
  })
  it('사이가 비면 gap', () => {
    expect(liveCut(bytes('xyz'), 20, 5)).toMatchObject({ gap: true, last: 20 })
  })
})

describe('fromStart — 보관분이 처음부터 있는가', () => {
  it('첫 묶음이 0에서 시작하고 넘치지 않았으면 처음부터', () => {
    expect(fromStart(chunks(), false)).toBe(true)
  })
  it('넘쳤거나 중간부터면 아님', () => {
    expect(fromStart(chunks(), true)).toBe(false)
    expect(fromStart(chunks().slice(1), false)).toBe(false)
    expect(fromStart([], false)).toBe(false)
  })
})

describe('isDeskKey — 탁자 단축키(카드 사이 이동)', () => {
  const key = (code: string, mod: Partial<KeyboardEvent> = {}) => ({ ctrlKey: false, altKey: true, shiftKey: false, metaKey: false, code, ...mod }) as KeyboardEvent
  it('Alt+화살표', () => {
    expect(isDeskKey(key('ArrowLeft'))).toBe(true)
    expect(isDeskKey(key('ArrowDown'))).toBe(true)
  })
  it('다른 키·다른 조합은 아님(옛 Ctrl+Alt+화살표·숫자 포함, CM6)', () => {
    expect(isDeskKey(key('Digit9'))).toBe(false)
    expect(isDeskKey(key('KeyA'))).toBe(false)
    expect(isDeskKey(key('ArrowUp', { shiftKey: true }))).toBe(false)
    expect(isDeskKey(key('ArrowUp', { ctrlKey: true }))).toBe(false)
    expect(isDeskKey(key('ArrowUp', { altKey: false }))).toBe(false)
  })
})

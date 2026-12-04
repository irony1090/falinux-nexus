import { describe, expect, it } from 'vitest'
import { decodeCards, encodeCards } from '@/feature/admin/adminUrl'
import { deviceKey, keyOkOn, kindOfKey, mainKeyOf, userIdOf, userKey } from './key'

describe('member card keys', () => {
  it('builds and reads keys', () => {
    expect(userKey(12)).toBe('m12')
    expect(userIdOf('m12')).toBe(12)
    expect(deviceKey('rig-14.a_b')).toBe('drig-14.a_b')
    expect(mainKeyOf('drig-14')).toBe('rig-14')
  })

  it('tells the kind', () => {
    expect(kindOfKey('new')).toBe('new')
    expect(kindOfKey('m3')).toBe('user')
    expect(kindOfKey('dm3')).toBe('device')
    expect(kindOfKey('dnew')).toBe('device')
    for (const bad of ['', 'list', 'm', 'mx', 'd', 'd a', 'd#1', `d${'a'.repeat(65)}`]) expect(kindOfKey(bad)).toBeNull()
  })

  it('keeps user cards off the mine page', () => {
    expect(keyOkOn('admin', 'm1')).toBe(true)
    expect(keyOkOn('mine', 'm1')).toBe(false)
    expect(keyOkOn('mine', 'dpc')).toBe(true)
    expect(keyOkOn('mine', 'new')).toBe(true)
  })

  it('survives the address round trip', () => {
    const cards = [
      { key: 'm7', x: 0, y: 0, w: 480, h: 432, parent: 'list' },
      { key: 'dline3.pc_a-1', x: 496, y: 0, w: 480, h: 432, parent: 'm7' },
    ]
    const ok = (k: string) => k === 'list' || keyOkOn('admin', k)
    expect(decodeCards(encodeCards(cards), ok, () => ({ w: 368, h: 288 }))).toEqual(cards)
  })
})

import { describe, expect, it } from 'vitest'
import type { EnvDevice, EnvPreset } from './env.api'
import { checkNewVarName, checkPresetName, checkVarName, checkVarValue, defaultIds, deviceName, mergeEnv, moveId, RESERVED_TEXT } from './env.util'

let seq = 0
const preset = (id: number, name: string, isDefault: boolean, vars: Array<[string, string, boolean?]>): EnvPreset => ({
  id, name, isDefault, vars: vars.map(([n, v, enabled = true]) => ({ id: ++seq, name: n, value: v, enabled })),
})

// 시안 ①③의 예
const claude = preset(1, 'claude', true, [['ANTHROPIC_MODEL', 'claude-opus-5-5'], ['NOTIFY_TOKEN', 'ntk'], ['DEBUG', '1', false]])
const work = preset(2, '업무', true, [['EDITOR', 'vim'], ['ANTHROPIC_MODEL', 'claude-sonnet-5-5'], ['GIT_PAGER', 'less -R']])
const exp = preset(3, '실험', false, [['ANTHROPIC_MODEL', 'claude-haiku-5-5'], ['RUST_LOG', 'debug']])
const list = [claude, work, exp]
const dev = (instance: string, names: string[] | null): EnvDevice => ({ instance, os: 'linux', names })

describe('mergeEnv', () => {
  it('기본 프리셋 = 위쪽이 이김, 꺼진 변수는 안 셈, 장비 경고는 들어감으로 셈(시안 요약 4개)', () => {
    const m = mergeEnv(list, defaultIds(list), [dev('test3#1', ['editor', 'PATH'])])
    expect(m.rows.map((r) => [r.v.name, r.state])).toEqual([
      ['ANTHROPIC_MODEL', 'in'], ['NOTIFY_TOKEN', 'in'], ['DEBUG', 'off'],
      ['EDITOR', 'device'], ['ANTHROPIC_MODEL', 'shadow'], ['GIT_PAGER', 'in'],
    ])
    expect(m.rows[4]!.winner).toBe('claude')
    expect(m.rows[3]!.devices).toEqual(['test3#1'])
    expect([m.win, m.shadow, m.device]).toEqual([4, 1, 1])
  })
  it('켠 것만 — 실험만 켜면 실험이 이김', () => {
    const m = mergeEnv(list, new Set([3]), [])
    expect(m.rows.map((r) => r.state)).toEqual(['in', 'in'])
    expect(m.win).toBe(2)
  })
  it('순서는 켠 집합이 아니라 목록 순서', () => {
    const m = mergeEnv([exp, claude], new Set([1, 3]), [])
    expect(m.rows.find((r) => r.presetId === 1 && r.v.name === 'ANTHROPIC_MODEL')!.winner).toBe('실험')
  })
  it('꺼진 변수는 아래 것을 가리지 않음', () => {
    const a = preset(10, 'a', true, [['X', '1', false]])
    const b = preset(11, 'b', true, [['X', '2']])
    expect(mergeEnv([a, b], defaultIds([a, b]), []).rows.map((r) => r.state)).toEqual(['off', 'in'])
  })
  it('이름 비교는 대소문자 무시(프리셋 사이·장비)', () => {
    const a = preset(20, 'a', true, [['Foo', '1']])
    const b = preset(21, 'b', true, [['FOO', '2']])
    const m = mergeEnv([a, b], defaultIds([a, b]), [dev('w#1', ['foo'])])
    expect(m.rows.map((r) => r.state)).toEqual(['device', 'shadow'])
  })
  it('names null = 확인 불가 장비로 따로, 경고에는 안 들어감', () => {
    const m = mergeEnv(list, defaultIds(list), [dev('old#1', null), dev('new#1', ['EDITOR'])])
    expect(m.unknown).toEqual(['old#1'])
    expect(m.rows.find((r) => r.v.name === 'EDITOR')!.devices).toEqual(['new#1'])
  })
  it('켠 것 없음 = 빈 결과', () => {
    expect(mergeEnv(list, new Set(), []).rows).toEqual([])
  })
})

describe('checkVarName', () => {
  it('형식', () => {
    expect(checkVarName('A_1')).toBe('')
    expect(checkVarName('_x')).toBe('')
    expect(checkVarName('')).not.toBe('')
    expect(checkVarName('1A')).not.toBe('')
    expect(checkVarName('A-B')).not.toBe('')
    expect(checkVarName('A B')).not.toBe('')
    expect(checkVarName('한글')).not.toBe('')
  })
  it('128자까지', () => {
    expect(checkVarName('A'.repeat(128))).toBe('')
    expect(checkVarName('A'.repeat(129))).not.toBe('')
  })
  it('TERM만 금지(대소문자 무시), NEXUS_*는 허용', () => {
    for (const n of ['TERM', 'term', 'Term']) expect(checkVarName(n)).toBe(RESERVED_TEXT)
    for (const n of ['NEXUS_X', 'nexus_token', 'NEXUS_PUSH_URL', 'TERMINAL', 'MY_TERM']) expect(checkVarName(n)).toBe('')
  })
  it('같은 프리셋 안 겹침(대소문자 무시)', () => {
    expect(checkNewVarName(claude, 'notify_token')).not.toBe('')
    expect(checkNewVarName(claude, 'NEW')).toBe('')
  })
})

describe('checkVarValue', () => {
  it('4096바이트까지(UTF-8), NUL 금지, 빈 값은 됨', () => {
    expect(checkVarValue('')).toBe('')
    expect(checkVarValue('a'.repeat(4096))).toBe('')
    expect(checkVarValue('a'.repeat(4097))).not.toBe('')
    expect(checkVarValue('가'.repeat(1365))).toBe('') // 4095바이트
    expect(checkVarValue('가'.repeat(1366))).not.toBe('')
    expect(checkVarValue('a\0b')).not.toBe('')
  })
})

describe('checkPresetName', () => {
  it('앞뒤 공백 빼고 1~40자', () => {
    expect(checkPresetName('  ')).not.toBe('')
    expect(checkPresetName(' 업무 ')).toBe('')
    expect(checkPresetName('가'.repeat(40))).toBe('')
    expect(checkPresetName('가'.repeat(41))).not.toBe('')
  })
})

it('deviceName = main 키가 하나면 main만', () => {
  const all = [dev('test3#1', []), dev('home#1', []), dev('home#2', [])]
  expect(deviceName('test3#1', all)).toBe('test3')
  expect(deviceName('home#2', all)).toBe('home#2')
})

it('moveId = 놓은 자리 앞에 끼움, null = 맨 끝', () => {
  expect(moveId([1, 2, 3], 3, 1)).toEqual([3, 1, 2])
  expect(moveId([1, 2, 3], 1, null)).toEqual([2, 3, 1])
  expect(moveId([1, 2, 3], 1, 3)).toEqual([2, 1, 3])
})

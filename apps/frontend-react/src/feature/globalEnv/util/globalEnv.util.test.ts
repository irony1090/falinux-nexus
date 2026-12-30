import { describe, expect, it } from 'vitest'
import { checkGlobalName, envSummary, serverShown, varPatch } from './globalEnv.util'

const names = {
  server: [{ name: 'NEXUS_PUSH_URL', value: null, auto: 'u' }],
  fixed: [{ name: 'NEXUS_AGENT_TOKEN', value: null, note: 'n' }, { name: 'TERM', value: null, note: 'x' }],
}
const v = (id: number, enabled: boolean) => ({ id, name: `A${id}`, value: '', enabled, updatedAt: 0 })

describe('global env name', () => {
  it('accepts plain names, including other NEXUS_ ones', () => {
    for (const ok of ['A', '_a1', 'HTTPS_PROXY', 'NEXUS_DOCS', 'a'.repeat(128)]) expect(checkGlobalName(ok, names)).toBe('')
  })

  it('rejects bad shape', () => {
    for (const bad of ['', '1A', 'A B', 'A-B', '한글', 'a'.repeat(129)]) expect(checkGlobalName(bad, names)).not.toBe('')
  })

  it('rejects fixed and server names, ignoring case', () => {
    for (const bad of ['TERM', 'term', 'nexus_agent_token', 'Nexus_Push_Url']) expect(checkGlobalName(bad, names)).not.toBe('')
  })

  it('allows the retired NEXUS_PUSH_GUIDE as a plain name (SG)', () => {
    expect(checkGlobalName('NEXUS_PUSH_GUIDE', names)).toBe('')
  })
})

describe('global env view', () => {
  it('summary counts variables, disabled ones and direct server values', () => {
    const server = [{ name: 'NEXUS_PUSH_URL', value: null, auto: 'u' }, { name: 'NEXUS_SERVICE_GUIDE', value: 'g', auto: null }]
    expect(envSummary({ server, fixed: [], vars: [v(1, true), v(2, false), v(3, false)] })).toBe('관리자 변수 3 · 꺼짐 2 · 서버 값 직접 1')
    expect(envSummary({ server: [], fixed: [], vars: [] })).toBe('관리자 변수 0 · 꺼짐 0 · 서버 값 직접 0')
  })

  it('server row: direct wins over auto, null auto = not injected', () => {
    expect(serverShown({ name: 'n', value: 'd', auto: 'a' })).toEqual({ mode: 'direct', text: 'd' })
    expect(serverShown({ name: 'n', value: null, auto: 'a' })).toEqual({ mode: 'auto', text: 'a' })
    expect(serverShown({ name: 'n', value: null, auto: null }).mode).toBe('none')
  })

  it('patch holds changed fields only', () => {
    const base = { name: 'A', value: '1' }
    expect(varPatch(base, { ...base })).toBeNull()
    expect(varPatch(base, { name: 'A', value: '' })).toEqual({ value: '' })
    expect(varPatch(base, { name: 'B', value: '1' })).toEqual({ name: 'B' })
  })
})

import { expect, it, vi } from 'vitest'

// 서버 흉내: 저장은 받은 때 읽은 값에 자기 변경만 더해 응답(동시 트랜잭션), 늦게 끝난 것이 rev가 큼
const srv = vi.hoisted(() => ({ db: { moveKey: 'F8', selKey: 'Control' } as Record<string, unknown>, rev: 0, open: 0, most: 0, fail: '' }))
vi.mock('./settings.api', () => ({
  getAccountSettings: async () => ({ settings: { ...srv.db }, rev: srv.rev }),
  putAccountSetting: async (k: string, v: unknown) => {
    srv.most = Math.max(srv.most, ++srv.open)
    const settings = { ...srv.db, [k]: v }
    await new Promise((r) => setTimeout(r, 5))
    srv.open--
    if (srv.fail === k) throw new Error('fail')
    srv.db = { ...srv.db, [k]: v }
    return { settings, rev: ++srv.rev }
  },
}))
vi.mock('@/feature/user/store/auth.store', () => ({ authStore: { subscribe: () => () => {} }, getAuth: () => null }))
vi.mock('@/common/util/userPrefs.util', () => ({ readUserPref: (_: string, d: unknown) => d, writeUserPref: () => {}, removeUserPref: () => {}, userPrefKey: (k: string) => k }))

import { getSettings, setAccountSetting } from './settings.store'

it('SK2: 두 항목을 한꺼번에 저장해도 둘 다 새 값', async () => {
  const both = [setAccountSetting('moveKey', 'Control'), setAccountSetting('selKey', 'F8')]
  expect(getSettings()).toMatchObject({ moveKey: 'Control', selKey: 'F8' }) // 응답 전에도 바로 보임
  await Promise.all(both)
  expect(getSettings()).toMatchObject({ moveKey: 'Control', selKey: 'F8' })
  expect(srv.most).toBe(1)
})

it('앞 저장이 실패해도 뒤 저장은 보냄, 실패한 항목은 서버 값으로', async () => {
  srv.fail = 'moveKey'
  await Promise.all([setAccountSetting('moveKey', 'F9'), setAccountSetting('selKey', 'F10')])
  expect(getSettings()).toMatchObject({ moveKey: 'Control', selKey: 'F10' })
})

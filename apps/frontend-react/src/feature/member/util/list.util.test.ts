import { describe, expect, it } from 'vitest'
import { sanitizeList } from './list.util'

describe('list state', () => {
  it('defaults per page', () => {
    expect(sanitizeList('admin', null)).toEqual({ tab: 'users', q: '', filter: 'all', page: 1, size: 10 })
    expect(sanitizeList('mine', null).tab).toBe('devices')
  })

  it('drops values that do not fit', () => {
    expect(sanitizeList('mine', { tab: 'users', filter: 'admin', page: -1, size: 7, q: 3 })).toEqual({ tab: 'devices', q: '', filter: 'all', page: 1, size: 10 })
    expect(sanitizeList('admin', { tab: 'devices', filter: 'on', page: 3, size: 50, q: 'a' })).toEqual({ tab: 'devices', q: 'a', filter: 'on', page: 3, size: 50 })
  })
})

import { describe, expect, it } from 'vitest'
import {
  BODY_MAX, bodyError, changedFields, editDraft, EMPTY_FORM, sanitizePageList, savedText, settleDraft, slugError, titleError, toPatch,
} from './page.util'

describe('page form rules', () => {
  it('slug: server pattern, surrounding spaces ignored', () => {
    for (const ok of ['a', 'push', 'a-b-1', ' env ', 'a'.repeat(64)]) expect(slugError(ok)).toBeNull()
    for (const bad of ['', '  ', '-a', 'a-', 'A', 'a b', 'a.md', 'a/b', '한글', 'a'.repeat(65)]) expect(slugError(bad)).not.toBeNull()
  })

  it('title: 1..120 code points', () => {
    expect(titleError('  ')).not.toBeNull()
    expect(titleError('가'.repeat(120))).toBeNull()
    expect(titleError('😀'.repeat(120))).toBeNull()
    expect(titleError('a'.repeat(121))).not.toBeNull()
  })

  it('body: UTF-8 bytes and NUL', () => {
    expect(bodyError('')).toBeNull()
    expect(bodyError('a'.repeat(BODY_MAX))).toBeNull()
    expect(bodyError('a'.repeat(BODY_MAX + 1))).not.toBeNull()
    expect(bodyError('가'.repeat(Math.floor(BODY_MAX / 3) + 1))).not.toBeNull()
    expect(bodyError('a\0')).not.toBeNull()
  })
})

describe('page draft', () => {
  const base = { slug: 'env', title: 'Env', body: 'x', public: false }

  it('keeps only changed fields', () => {
    const d = editDraft({}, base, 'title', 'Env 2')
    expect(d).toEqual({ title: 'Env 2' })
    expect(editDraft(d, base, 'title', 'Env')).toEqual({})
    expect(editDraft({}, base, 'public', true)).toEqual({ public: true })
    expect(changedFields({ slug: 'env', body: 'y' }, base)).toEqual({ body: 'y' })
    expect(changedFields({}, EMPTY_FORM)).toEqual({})
  })

  it('drops sent fields, keeps later edits', () => {
    const sent = { title: 'T ', body: 'y' }
    expect(settleDraft({ title: 'T ', body: 'yz', public: true }, sent)).toEqual({ body: 'yz', public: true })
  })

  it('trims slug and title before sending', () => {
    expect(toPatch({ slug: ' a ', title: ' b ', body: ' c ' })).toEqual({ slug: 'a', title: 'b', body: ' c ' })
    expect(toPatch({ public: true })).toEqual({ public: true })
  })
})

describe('page list', () => {
  it('sanitizes stored state', () => {
    expect(sanitizePageList(null, [10, 20])).toEqual({ q: '', filter: 'all', page: 1, size: 10 })
    expect(sanitizePageList({ q: 'a', filter: 'private', page: 2, size: 20 }, [10, 20])).toEqual({ q: 'a', filter: 'private', page: 2, size: 20 })
    expect(sanitizePageList({ q: 1, filter: 'x', page: 0, size: 7 }, [10, 20])).toEqual({ q: '', filter: 'all', page: 1, size: 10 })
  })

  it('formats saved time as MM-DD HH:mm', () => {
    expect(savedText(new Date(2026, 0, 3, 4, 5).getTime() / 1000)).toBe('01-03 04:05')
  })
})

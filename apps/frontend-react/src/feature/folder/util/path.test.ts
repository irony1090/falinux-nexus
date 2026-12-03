import { describe, expect, it } from 'vitest'
import { escName, pathTextOf, picksOf, resolveBase, splitNames, submitTarget, suggestCands } from './path'

const path = [{ id: 1, name: 'a' }, { id: 2, name: 'b/c' }]

describe('경로 글자', () => {
  it('이름 속 / 와 \\ 는 escape', () => {
    expect(escName('b/c')).toBe('b\\/c')
    expect(escName('x\\y')).toBe('x\\\\y')
    expect(pathTextOf(path)).toBe('기본/a/b\\/c')
    expect(pathTextOf([])).toBe('기본')
  })
  it('splitNames: escape를 풀고 마지막 칸의 앞글자 길이를 돌려줌', () => {
    expect(splitNames('기본/a/b\\/c/d')).toEqual({ names: ['기본', 'a', 'b/c', 'd'], head: '기본/a/b\\/c/'.length })
    expect(splitNames('a\\\\b')).toEqual({ names: ['a\\b'], head: 0 })
    expect(splitNames('a/')).toEqual({ names: ['a', ''], head: 2 })
  })
})

describe('resolveBase', () => {
  const picks = picksOf(path)
  it('고른 단계에서 출발(가장 긴 것)', () => {
    expect(resolveBase(picks, '기본/a/b\\/c/x', false)).toEqual({ baseId: 2, names: ['x'] })
    expect(resolveBase(picks, '기본/a/x', false)).toEqual({ baseId: 1, names: ['x'] })
  })
  it('exact면 단계 글자 그대로도 그 폴더', () => {
    expect(resolveBase(picks, '기본/a', true)).toEqual({ baseId: 1, names: [] })
    expect(resolveBase(picks, '기본/a', false)).toEqual({ baseId: 0, names: ['a'] })
  })
  it('맞는 단계가 없으면 기본 목록에서(맨 앞 / 와 기본은 뺌)', () => {
    expect(resolveBase(new Map(), '/z/y', false)).toEqual({ baseId: 0, names: ['z', 'y'] })
    expect(resolveBase(new Map(), '기본/z', false)).toEqual({ baseId: 0, names: ['z'] })
    expect(resolveBase(new Map(), 'z', false)).toEqual({ baseId: 0, names: ['z'] })
  })
  it('앞 글자를 고치면 고른 단계를 안 씀', () => {
    expect(resolveBase(picks, '기본/A/x', false).baseId).toBe(0)
  })
})

describe('submitTarget', () => {
  it('빈 글·기본 = 루트', () => {
    for (const t of ['', '  ', '기본', '/', '기본/']) expect(submitTarget(new Map(), t)).toEqual({ root: true })
  })
  it('끝 / 는 뺌, 그 밖은 서버에 찾게', () => {
    expect(submitTarget(new Map(), 'a/b/')).toEqual({ baseId: 0, names: ['a', 'b'] })
    expect(submitTarget(picksOf(path), '기본/a/')).toEqual({ baseId: 1, names: [] })
  })
})

it('suggestCands: 앞 글자를 지키고, 같은 이름은 몇 번째', () => {
  const c = suggestCands('기본/a/x', [{ id: 5, name: 'p/q' }, { id: 6, name: 'p/q' }])
  expect(c[0]).toEqual({ key: '5', id: 5, label: 'p/q', fill: '기본/a/p\\/q/', hint: undefined })
  expect(c[1]!.hint).toBe('같은 이름 2번째')
})

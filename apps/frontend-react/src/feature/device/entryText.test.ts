import { describe, expect, it } from 'vitest'
import type { DirEntry } from '@/feature/worker/api/worker.api'
import { downloadable, infoRows, kindText, openAs, viewPath } from './entryText'

const e = (p: Partial<DirEntry> & { path: string }): DirEntry => ({ name: p.path.slice(p.path.lastIndexOf('/') + 1), kind: 'file', size: 0, modTime: 0, ...p })

describe('장비 칸', () => {
  it('볼 경로: 링크는 이름에 확장자가 없으면 원본으로', () => {
    expect(viewPath(e({ path: '/a/x.PNG' }))).toBe('/a/x.PNG')
    expect(viewPath(e({ path: '/a/last', kind: 'link', targetPath: '/b/c.mp4' }))).toBe('/b/c.mp4')
    expect(viewPath(e({ path: '/a/x.txt' }))).toBeUndefined()
    expect(viewPath(e({ path: '/a/d.png', kind: 'dir' }))).toBeUndefined()
    expect(viewPath(e({ path: '/a/broken.png', kind: 'link' }))).toBeUndefined()
  })

  it('두 번 누름 갈래', () => {
    expect(openAs(e({ path: '/a/d', kind: 'dir' }))).toBe('enter')
    expect(openAs(e({ path: '/a/l', kind: 'link', targetPath: '/b', targetDir: true }))).toBe('enter')
    expect(openAs(e({ path: '/a/run.sh', exec: true }))).toBe('run')
    expect(openAs(e({ path: '/a/x.jpg' }))).toBe('view')
    expect(openAs(e({ path: '/a/x.log' }))).toBe('probe')
    expect(openAs(e({ path: '/a/broken', kind: 'link' }))).toBe('none')
    expect(openAs(e({ path: '/a/sock', kind: 'other' }))).toBe('none')
  })

  it('끊긴 링크만 내려받기 없음', () => {
    expect(downloadable(e({ path: '/a/f' }))).toBe(true)
    expect(downloadable(e({ path: '/a/d', kind: 'dir' }))).toBe(true)
    expect(downloadable(e({ path: '/a/l', kind: 'link' }))).toBe(false)
    expect(downloadable(e({ path: '/a/l', kind: 'link', targetPath: '/b' }))).toBe(true)
  })

  it('정보 줄', () => {
    expect(kindText(e({ path: '/a', kind: 'link' }))).toBe('끊긴 링크')
    expect(kindText(e({ path: '/a', exec: true }))).toBe('실행 파일')
    expect(infoRows(e({ path: '/a/f', size: 2048 }))).toEqual([['종류', '파일'], ['크기', '2.0 K']])
    expect(infoRows(e({ path: '/a/l', kind: 'link', linkTarget: '../gone' }))).toEqual([['종류', '끊긴 링크'], ['원본', '../gone (없음)']])
    expect(infoRows(e({ path: '/a/d', kind: 'dir', modTime: 1 }))[1]?.[0]).toBe('수정')
  })
})

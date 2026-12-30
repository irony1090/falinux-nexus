import { describe, expect, it, vi } from 'vitest'
import { badFileName, isWinPath, lastName, samePath, sepAfter, sepEnd, splitPath, submitPath } from './pathText'

describe('경로 글자 규칙', () => {
  it('Windows 판정 = 드라이브 경로 또는 드라이브 목록', () => {
    expect(isWinPath('', '')).toBe(true)
    expect(isWinPath('C:\\Users', 'C:\\Users')).toBe(true)
    expect(isWinPath('/tmp', '/tmp')).toBe(false)
    expect(isWinPath(null, 'd:/x')).toBe(true) // 읽기 실패면 요청한 경로로 판정
    expect(isWinPath(null, '')).toBe(false)
  })

  it('마지막 이름(루트는 경로 그대로)', () => {
    expect(lastName('/var/log', false)).toBe('log')
    expect(lastName('/var/log/', false)).toBe('log')
    expect(lastName('/', false)).toBe('/')
    expect(lastName('/a\\b', false)).toBe('a\\b') // Linux에서 `\\`는 이름 글자
    expect(lastName('C:\\Users\\me', true)).toBe('me')
    expect(lastName('C:\\', true)).toBe('C:\\')
  })

  it('같은 폴더(Windows만 대소문자·구분자 종류 무시)', () => {
    expect(samePath('C:\\Users', 'c:/users/', true)).toBe(true)
    expect(samePath('/Tmp', '/tmp', false)).toBe(false)
    expect(samePath('/tmp/', '/tmp', false)).toBe(true)
    expect(samePath('/', '/tmp', false)).toBe(false)
  })

  it('끝에 구분자를 붙임(이미 있으면 그대로)', () => {
    expect(sepEnd('/tmp', false)).toBe('/tmp/')
    expect(sepEnd('/', false)).toBe('/')
    expect(sepEnd('/a\\', false)).toBe('/a\\/') // Linux에서 `\`는 이름 글자
    expect(sepEnd('C:\\x', true)).toBe('C:\\x\\')
    expect(sepEnd('C:/', true)).toBe('C:/')
  })

  it('입력 글자를 폴더와 앞글자로 나눔', () => {
    expect(splitPath('/tmp/ab', false)).toEqual({ dir: '/tmp/', prefix: 'ab' })
    expect(splitPath('/tmp/', false)).toEqual({ dir: '/tmp/', prefix: '' })
    expect(splitPath('tm', false)).toEqual({ dir: '', prefix: 'tm' })
    expect(splitPath('/a\\b', false)).toEqual({ dir: '/', prefix: 'a\\b' })
    expect(splitPath('C:\\Us', true)).toEqual({ dir: 'C:\\', prefix: 'Us' })
    expect(splitPath('C:/a\\b', true)).toEqual({ dir: 'C:/a\\', prefix: 'b' })
  })

  it('루트 이름 뒤에는 조각 구분자 없음', () => {
    expect(sepAfter('/')).toBe(false)
    expect(sepAfter('C:\\')).toBe(false)
    expect(sepAfter('tmp')).toBe(true)
    expect(sepAfter('')).toBe(true) // 드라이브 목록
  })

  it('새 파일 이름에 경로를 못 넣음', () => {
    expect(badFileName('.', false)).toBe(true)
    expect(badFileName('..', true)).toBe(true)
    expect(badFileName('a/b', false)).toBe(true)
    expect(badFileName('a\\b', false)).toBe(false)
    expect(badFileName('a\\b', true)).toBe(true)
    expect(badFileName('.env', false)).toBe(false)
  })
})

describe('직접 입력 Enter', () => {
  it('worker가 정리한 경로로 이동', async () => {
    const go = vi.fn()
    expect(await submitPath(' /tmp/ ', false, async () => '/tmp', go)).toBeUndefined()
    expect(go).toHaveBeenCalledWith('/tmp')
  })

  it('빈 입력 = Linux는 /, Windows는 드라이브 목록', async () => {
    const seen: string[] = []
    const check = async (d: string) => (seen.push(d), d)
    await submitPath('  ', false, check, () => {})
    await submitPath('', true, check, () => {})
    expect(seen).toEqual(['/', ''])
  })

  it('옛 worker(502)면 확인 없이 이동', async () => {
    const go = vi.fn()
    expect(await submitPath('/x', false, () => Promise.reject({ status: 502 }), go)).toBeUndefined()
    expect(go).toHaveBeenCalledWith('/x')
  })

  it('그 밖의 오류는 글을 돌려주고 이동하지 않음', async () => {
    const go = vi.fn()
    expect(await submitPath('/no', false, () => Promise.reject({ status: 404, message: '없습니다' }), go)).toBe('없습니다')
    expect(await submitPath('/no', false, () => Promise.reject({ status: 500 }), go)).toBe('이동할 수 없습니다')
    expect(go).not.toHaveBeenCalled()
  })
})

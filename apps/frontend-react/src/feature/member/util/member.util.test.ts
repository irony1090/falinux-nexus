import { describe, expect, it } from 'vitest'
import { deviceState, deviceStateText, instanceText, lastSeenText, MAIN_KEY_PATTERN, pageNumbers, workerEnvLines } from './member.util'
import { parseUserAgent } from './userAgent'
import { splitWsAddr } from './wsAddr'

describe('member util', () => {
  it('device state', () => {
    expect(deviceState([])).toBe('none')
    expect(deviceState([{ online: false }])).toBe('off')
    expect(deviceState([{ online: false }, { online: true }])).toBe('on')
    expect(deviceStateText([])).toBe('기록 없음')
    expect(deviceStateText([{ online: false }])).toBe('꺼짐')
    expect(deviceStateText([{ online: true }, { online: true }])).toBe('접속 2')
  })

  it('texts', () => {
    expect(workerEnvLines('pc', 'nxk_1')).toBe('NAME="pc"\nAPI_KEY="nxk_1"')
    expect(instanceText('s1')).toBe('s1')
    expect(instanceText('s1', 'line')).toBe('line (s1)')
    expect(lastSeenText(true, 0)).toBe('접속 중')
    expect(lastSeenText(false)).toBe('접속 기록 없음')
    expect(MAIN_KEY_PATTERN.test('line3-pc')).toBe(true)
    expect(MAIN_KEY_PATTERN.test('a b')).toBe(false)
  })

  it('page numbers', () => {
    expect(pageNumbers(1, 1)).toEqual([1])
    expect(pageNumbers(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(pageNumbers(1, 20)).toEqual([1, 2, null, 20])
    expect(pageNumbers(10, 20)).toEqual([1, null, 9, 10, 11, null, 20])
  })

  it('user agent', () => {
    expect(parseUserAgent('')).toBe('알 수 없는 브라우저')
    expect(parseUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36')).toBe('Chrome · Linux')
    expect(parseUserAgent('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0')).toBe('Edge · Windows')
    expect(parseUserAgent('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36')).toBe('Chrome · Android · 모바일')
  })

  it('ws address', () => {
    expect(splitWsAddr('wss://a.example:8012')).toEqual({ scheme: 'wss', host: 'a.example:8012' })
    expect(splitWsAddr('http://a')).toBeUndefined()
  })
})

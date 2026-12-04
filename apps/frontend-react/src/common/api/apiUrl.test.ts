import { expect, it } from 'vitest'
import { buildBaseURL, buildSocketURL } from './apiUrl'

const loc = { protocol: 'http:', host: '127.0.0.1:8021' }

it('API 주소: VITE_API_URL이 없으면 같은 출처 + /api', () => {
  expect(buildBaseURL(undefined, loc)).toBe('http://127.0.0.1:8021/api')
  expect(buildBaseURL('', { protocol: 'https:', host: 'atcha.example.com' })).toBe('https://atcha.example.com/api')
})

it('API 주소: VITE_API_URL이 있으면 그것 + /api, 끝의 슬래시는 버린다', () => {
  expect(buildBaseURL('https://test2.falinux.com', loc)).toBe('https://test2.falinux.com/api')
  expect(buildBaseURL('http://192.168.80.125:5000///', loc)).toBe('http://192.168.80.125:5000/api')
})

it('경로는 문자열로 잇는다 — new URL은 /api를 버린다', () => {
  const base = buildBaseURL(undefined, loc)
  expect(`${base}/users/session`).toBe('http://127.0.0.1:8021/api/users/session')
  expect(new URL('/users/session', base).toString()).not.toContain('/api/') // 이 함정 때문에 문자열로 이음
})

it('소켓 주소: http -> ws, https -> wss, 탭 id는 인코딩', () => {
  expect(buildSocketURL('http://127.0.0.1:8021/api', '')).toBe('ws://127.0.0.1:8021/api/subscribe?tabId=')
  expect(buildSocketURL('https://a.com/api', 'x y/1')).toBe('wss://a.com/api/subscribe?tabId=x%20y%2F1')
})

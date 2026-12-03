import { expect, it } from 'vitest'
import { loginPath, redirectTarget } from './authPath'

it('로그인 주소: / 에서 왔으면 redirect 없음, 아니면 원래 주소를 싣는다', () => {
  expect(loginPath('/')).toBe('/login')
  expect(loginPath('/w/abc?cam=1,2,1')).toBe('/login?redirect=%2Fw%2Fabc%3Fcam%3D1%2C2%2C1')
})

it('돌아갈 주소: 같은 사이트 경로만 따른다', () => {
  expect(redirectTarget('?redirect=%2Fw%2Fabc%3Fcam%3D1')).toBe('/w/abc?cam=1')
  expect(redirectTarget('')).toBe('/')
  expect(redirectTarget('?redirect=https%3A%2F%2Fevil.com')).toBe('/')
  expect(redirectTarget('?redirect=%2F%2Fevil.com')).toBe('/')
})

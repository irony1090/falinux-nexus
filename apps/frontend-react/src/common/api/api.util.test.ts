import { AxiosError } from 'axios'
import { beforeAll, expect, it, vi } from 'vitest'

// api.util은 모듈을 읽을 때 location을 쓰므로 가짜 location을 둔 뒤에 읽는다
let api: typeof import('./api.util')
beforeAll(async () => {
  vi.stubGlobal('location', { protocol: 'http:', host: 'localhost:8021' })
  api = await import('./api.util')
})

const caught = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    return e
  }
}
const fail = (status: number, data: unknown) => new AxiosError('x', 'E', undefined, undefined, { status, data } as never)

it('기준 주소는 같은 출처 + /api', () => {
  expect(api.getBaseURL()).toBe('http://localhost:8021/api')
})

it('서버 오류 응답: message(result > message > error 순) · status · data 를 던진다', () => {
  expect(caught(() => api.throwCatch(fail(400, { message: '틀림', left: 2 })))).toEqual({ message: '틀림', status: 400, data: { message: '틀림', left: 2 } })
  expect(caught(() => api.throwCatch(fail(409, { result: 'R', message: 'M' })))).toMatchObject({ message: 'R', status: 409 })
  expect(caught(() => api.throwCatch(fail(500, { error: 'E' })))).toMatchObject({ message: 'E' })
  expect(caught(() => api.throwCatch(fail(500, {})))).toMatchObject({ message: '서버 에러가 발생했습니다' })
})

it('서버 응답이 없으면 axios 메시지만', () => {
  const e = caught(() => api.throwCatch(new AxiosError('Network Error'))) as { message: string; status?: number }
  expect(e.message).toBe('Network Error')
  expect(e.status).toBeUndefined()
})

it('200이 아닌 2xx는 응답 본문을 던진다', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  expect(caught(() => api.throwThen({ status: 204, data: { status: 'fail' } } as never))).toEqual({ status: 'fail' })
  expect(api.throwThen({ status: 200, data: { a: 1 } } as never)).toEqual({ a: 1 })
})

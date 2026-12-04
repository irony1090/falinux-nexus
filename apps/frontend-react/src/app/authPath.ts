// 로그인 이동 주소 규칙(부수 효과 없음 — 시험 대상)

export const loginPath = (from: string) => (from === '/' ? '/login' : `/login?redirect=${encodeURIComponent(from)}`)

// 같은 사이트 경로만 따른다(`//host` 같은 바깥 주소 거부)
export const redirectTarget = (search: string | URLSearchParams): string => {
  const r = new URLSearchParams(search).get('redirect')
  return r && r.startsWith('/') && !r.startsWith('//') ? r : '/'
}

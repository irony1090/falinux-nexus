// API·소켓 주소 만들기(부수 효과 없음 — 시험 대상). 뒤에 붙일 경로는 문자열로 잇는다: new URL('/x', base)는 base의 /api를 버린다

// API 기준 주소 = supervisor 주소(VITE_API_URL, 없으면 같은 출처) + /api — 서버 APIPrefix와 맞춤
export const buildBaseURL = (apiUrl: string | undefined, loc: { protocol: string; host: string }): string => {
  const origin = apiUrl ? apiUrl.replace(/\/+$/, '') : `${loc.protocol}//${loc.host}`
  return `${origin}/api`
}

// 소켓 주소는 API 주소에서 만든다(http -> ws, https -> wss) — https 화면에서 ws://는 혼합 콘텐츠로 막힘
export const buildSocketURL = (baseURL: string, tabId: string): string =>
  `${baseURL.replace(/^http/, 'ws')}/subscribe?tabId=${encodeURIComponent(tabId)}`

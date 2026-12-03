import { QueryClient } from '@tanstack/react-query'

// 앱 하나의 react-query 클라이언트 — React 밖(소켓 신호)에서도 무효화하려고 모듈에 둔다. 기본값은 Vue 프론트(plugins/vueQuery.ts)와 같음
export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60 * 1000, retry: 2, refetchOnWindowFocus: false } } })

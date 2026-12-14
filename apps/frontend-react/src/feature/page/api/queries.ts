import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { queryClient } from '@/common/api/queryClient'
import { getPage, listPages, previewPage, type PageDoc, type PageListParams } from './page.api'

const LIST = ['PAGES', 'LIST'] as const
const oneKey = (id: number) => ['PAGES', 'ONE', id] as const

export const usePageList = (params: PageListParams) =>
  useQuery({ queryKey: [...LIST, params], queryFn: () => listPages(params), refetchOnMount: 'always', placeholderData: keepPreviousData })

// 지워진 대상(404)은 다시 묻지 않음
export const usePage = (id: number, enabled: boolean) =>
  useQuery({ queryKey: oneKey(id), queryFn: () => getPage(id), retry: false, refetchOnMount: 'always', enabled })

// 미리보기 = 본문이 키라 늦게 온 옛 응답이 새 것을 덮지 않음. 사본(enabled=false)은 캐시만 읽음
export const usePagePreview = (body: string, enabled: boolean) =>
  useQuery({ queryKey: ['PAGES', 'PREVIEW', body], queryFn: () => previewPage(body), enabled, staleTime: Infinity, gcTime: 30 * 1000, retry: false, placeholderData: keepPreviousData })

export const invalidatePageList = () => queryClient.invalidateQueries({ queryKey: LIST })

// 저장 응답을 캐시에 바로 넣음 — 먼저 떠난 조회가 옛 값으로 덮지 않게 취소부터
export async function putPage(p: PageDoc) {
  await queryClient.cancelQueries({ queryKey: oneKey(p.id) })
  queryClient.setQueryData(oneKey(p.id), p)
}
export const dropPage = (id: number) => queryClient.removeQueries({ queryKey: oneKey(id) })

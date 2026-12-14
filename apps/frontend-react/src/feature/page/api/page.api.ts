import type { AxiosResponse } from 'axios'
import { BaseAxios, throwCatch } from '@/common/api/api.util'
import type { PageDraft, PageForm } from '../util/page.util'

// 백엔드: apps/core/cmd/supervisor/router/sitePage.go("/admin/pages") — REF-public-page.md

export type PageItem = {
  id: number
  slug: string
  title: string
  public: boolean
  size: number // 본문 바이트
  updatedAt: number // Unix 초
}
export type PageDoc = PageItem & { body: string }

export type PageListParams = { q?: string; f?: string; page?: number; size?: number }
export type PageList = { items: PageItem[]; total: number; page: number; counts: Record<string, number> }

// throwThen은 200만 받음 — 만들기 201·삭제 204가 있어 2xx를 그대로 받음(그 밖은 axios가 던짐)
const data = <T>(r: AxiosResponse) => r.data as T
const BASE = '/admin/pages'

export const listPages = (params: PageListParams = {}) => BaseAxios.get(BASE, { params }).then(data<PageList>).catch(throwCatch)
export const getPage = (id: number) => BaseAxios.get(`${BASE}/${id}`).then(data<PageDoc>).catch(throwCatch)
// 늘 비공개로 시작
export const createPage = (p: Omit<PageForm, 'public'>) => BaseAxios.post(BASE, p).then(data<PageDoc>).catch(throwCatch)
export const patchPage = (id: number, patch: PageDraft) => BaseAxios.patch(`${BASE}/${id}`, patch).then(data<PageDoc>).catch(throwCatch)
export const deletePage = (id: number) => BaseAxios.delete(`${BASE}/${id}`).then(data<unknown>).catch(throwCatch)
export const previewPage = (body: string) => BaseAxios.post(`${BASE}/preview`, { body }).then(data<{ html: string }>).catch(throwCatch)

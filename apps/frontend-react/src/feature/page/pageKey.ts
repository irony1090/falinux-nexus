// PP(공개 페이지) 관리 카드 키 — /admin 관리 탁자 주소 ?t=에 실림. lpage = 페이지 목록 카드(AL(관리자 탁자 목록 셋)), p<id> = 편집 카드, pnew = 새 페이지
export const PAGE_LIST_KEY = 'lpage'
export const PAGE_NEW_KEY = 'pnew'
export const pageKey = (id: number) => `p${id}`
export const pageIdOf = (key: string) => Number(key.slice(1))
export const isPageKey = (key: string) => key === PAGE_NEW_KEY || /^p\d+$/.test(key)

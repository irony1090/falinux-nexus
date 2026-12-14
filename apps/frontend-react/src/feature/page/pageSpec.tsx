import { mdiFileDocumentMultipleOutline, mdiFileDocumentOutline } from '@mdi/js'
import type { AdminCardProps, AdminKind } from '@/feature/admin/spec'
import { PageEditCard } from './component/PageEditCard'
import { PageListCard } from './component/PageListCard'
import { isPageKey, PAGE_LIST_KEY } from './pageKey'

// /admin 관리 탁자에 들어가는 공개 페이지 카드(PP): lpage = 목록, p<id>·pnew = 편집. 탁자에 붙이는 일은 관리자 spec이 함
const LIST: AdminKind = { label: '페이지 목록', icon: mdiFileDocumentMultipleOutline, color: (t) => t.palette.primary.main, def: { w: 416, h: 640 }, min: { w: 320, h: 320 } }
const EDIT: AdminKind = { label: '페이지', icon: mdiFileDocumentOutline, color: (t) => t.palette.primary.main, def: { w: 864, h: 640 }, min: { w: 560, h: 416 } }

export const pageKindOf = (key: string): AdminKind | null => (key === PAGE_LIST_KEY ? LIST : isPageKey(key) ? EDIT : null)

export function PageCard(props: AdminCardProps) {
  return props.cardKey === PAGE_LIST_KEY ? <PageListCard {...props} /> : <PageEditCard {...props} />
}

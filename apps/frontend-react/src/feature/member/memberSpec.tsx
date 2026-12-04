import { mdiAccount, mdiAccountMultipleOutline, mdiFolderNetwork, mdiFormatListBulleted, mdiPlus } from '@mdi/js'
import { LIST_KEY, type AdminCardProps, type AdminKind, type AdminSpec } from '@/feature/admin/spec'
import { DeviceCard } from './component/DeviceCard'
import { ListCard } from './component/ListCard'
import { NewDeviceCard } from './component/NewDeviceCard'
import { UserCard } from './component/UserCard'
import { keyOkOn, kindOfKey, type MemberKind } from './key'
import type { MemberPage } from './util/list.util'

// 내 장비(/devices)·관리자(/admin) 관리 탁자 약속(F7-2(내 장비·관리자 카드), 옛 Vue feature/member). 키 = 옛 타일 키 그대로: m<id> 회원 / d<메인키> 장비 / new 장비 등록
// 종류 아이콘·색 = 옛 타일 칩, 처음 크기 = 전부 옛 1칸(화-10(타일 크기))

const SIZE = { def: { w: 480, h: 432 }, min: { w: 368, h: 288 } }
const KINDS: Record<MemberKind, AdminKind> = {
  user: { label: '회원', icon: mdiAccount, color: (t) => t.palette.primary.main, def: { w: 480, h: 528 }, min: SIZE.min }, // 장비 줄이 보이게 옛 1칸보다 높게(F7-2 칸 권고)
  device: { label: '장비', icon: mdiFolderNetwork, color: (t) => t.palette.info.main, ...SIZE },
  new: { label: '장비 등록', icon: mdiPlus, color: (t) => t.palette.success.main, ...SIZE },
}
const LIST_SIZE = { def: { w: 416, h: 640 }, min: { w: 320, h: 320 } }
const LISTS: Record<MemberPage, AdminKind> = {
  mine: { label: '목록', icon: mdiFormatListBulleted, color: (t) => t.palette.primary.main, ...LIST_SIZE },
  admin: { label: '목록', icon: mdiAccountMultipleOutline, color: (t) => t.palette.primary.main, ...LIST_SIZE },
}

function Card(props: AdminCardProps) {
  if (props.cardKey === LIST_KEY) return <ListCard {...props} />
  const kind = kindOfKey(props.cardKey)
  return kind === 'user' ? <UserCard {...props} /> : kind === 'new' ? <NewDeviceCard {...props} /> : <DeviceCard {...props} />
}

const spec = (page: MemberPage, title: string): AdminSpec => ({
  page,
  title,
  keyOk: (k) => keyOkOn(page, k),
  kindOf: (k) => (k === LIST_KEY ? LISTS[page] : KINDS[kindOfKey(k) ?? 'device']),
  Card,
})

export const mineSpec = spec('mine', '내 장비')
export const adminSpec = spec('admin', '관리자')

import { PERM_ADMIN } from '@/feature/user/api/user.api'

// 관리 페이지 사이 이동(권한 있는 것만): 관리 탁자 왼쪽 알약·아래 계정 알약 메뉴
export const adminLinks = (perms: readonly string[]) => [
  { path: '/devices', label: '내 장비', page: 'mine' },
  ...(perms.includes(PERM_ADMIN) ? [{ path: '/admin', label: '관리자', page: 'admin' }, { path: '/updater', label: '업데이트', page: 'updater' }] : []),
]

// 목록 카드 상태 모양(옛 Vue PAGE_TABS·memberUrl.hook의 검사). 첫 탭 = 기본
export type MemberPage = 'mine' | 'admin'
export type MemberTab = 'users' | 'devices'

export const PAGE_TABS: Record<MemberPage, Partial<Record<MemberTab, ReadonlyArray<readonly [key: string, label: string]>>>> = {
  admin: {
    users: [['all', '전체'], ['admin', '관리자'], ['suspended', '정지'], ['noreg', '등록 막힘']],
    devices: [['all', '전체'], ['on', '접속 중'], ['off', '꺼짐'], ['none', '기록 없음']],
  },
  mine: { devices: [['all', '전체'], ['on', '접속 중'], ['off', '꺼짐'], ['none', '기록 없음']] },
}
export const SIZES = [10, 20, 50]

export type ListState = { tab: MemberTab; q: string; filter: string; page: number; size: number }

// fixed = 탭이 정해진 목록 카드(AL(관리자 탁자 목록 셋): /admin 회원·장비 카드)
export function sanitizeList(page: MemberPage, raw: unknown, fixed?: MemberTab): ListState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<ListState>
  const tabs = PAGE_TABS[page]
  const tab = fixed && tabs[fixed] ? fixed : r.tab && tabs[r.tab] ? r.tab : (Object.keys(tabs)[0] as MemberTab)
  return {
    tab,
    q: typeof r.q === 'string' ? r.q : '',
    filter: tabs[tab]!.some(([k]) => k === r.filter) ? r.filter! : 'all',
    page: Number.isInteger(r.page) && r.page! > 0 ? r.page! : 1,
    size: SIZES.includes(r.size!) ? r.size! : SIZES[0]!,
  }
}

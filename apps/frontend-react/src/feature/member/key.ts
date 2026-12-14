// 관리 탁자(내 장비·관리자) 카드 키 — 옛 Vue memberGrid.util 키 그대로: m<id> 회원 / d<메인키> 장비 / new 장비 등록. 주소 ?t=에 그대로 실림
export type MemberKind = 'user' | 'device' | 'new'

export const NEW_KEY = 'new'
export const DEV_LIST_KEY = 'ldev' // /admin 장비 목록 카드(AL(관리자 탁자 목록 셋)). 회원 목록 = LIST_KEY
export const userKey = (id: number) => `m${id}`
export const deviceKey = (mainKey: string) => `d${mainKey}`
export const userIdOf = (key: string) => Number(key.slice(1))
export const mainKeyOf = (key: string) => key.slice(1)

export const kindOfKey = (key: string): MemberKind | null =>
  key === NEW_KEY ? 'new' : /^m\d+$/.test(key) ? 'user' : /^d[A-Za-z0-9._-]{1,64}$/.test(key) ? 'device' : null

// 내 장비 페이지에는 회원 카드가 없음
export const keyOkOn = (page: 'mine' | 'admin', key: string) => {
  const k = kindOfKey(key)
  return k !== null && (page === 'admin' || k !== 'user')
}

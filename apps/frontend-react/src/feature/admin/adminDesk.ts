import { createContext, useContext } from 'react'
import type { AdminCard } from './adminUrl'
import type { AdminSpec } from './spec'

// 관리 탁자 안의 카드가 쓰는 동작(AdminDesk가 채움). 카드 몸통은 이것만 부른다
export interface AdminDeskApi {
  spec: AdminSpec
  cards: readonly AdminCard[]
  has(key: string): boolean
  // 키 카드를 연다. 이미 있으면 그 카드로 가서 맨 위로. from = 연 곳(이음선·자리 기준, 없으면 목록 카드) — F7-Q6(새 카드 자리)
  open(key: string, from?: string): void
  close(key: string): void // 그 카드를 연 곳으로 둔 카드는 연 곳을 지움(이음선만 사라짐)
  reveal(key: string): void // 그 카드를 고르고 화면 밖이면 보이게(배율 그대로)
  replace(from: string, to: string): void // 키가 바뀜(장비 이름 바꾸기 등): 자리·이음선 그대로 키만
  folded(key: string): boolean // 목록 카드가 접혀 있나(없는 카드 = false)
  fold(key: string, folded: boolean): void // 목록 카드 접기·펼치기(펼치면 아래에서 겹친 카드를 밂)
  show(keys: readonly string[]): void // 그 카드들이 다 보이게 카메라 맞춤(바뀐 배치가 그려진 뒤, 배율 상한 1)
}

export const AdminDeskContext = createContext<AdminDeskApi | null>(null)

export function useAdminDesk(): AdminDeskApi {
  const v = useContext(AdminDeskContext)
  if (!v) throw new Error('useAdminDesk: AdminDesk 밖')
  return v
}

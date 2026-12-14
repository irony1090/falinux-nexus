import type { Theme } from '@mui/material'
import type { ComponentType, ReactNode } from 'react'

// 관리 탁자(F7-1(관리 탁자 틀), vault REF-react-rework-f7.md): /devices·/admin·/updater가 같은 틀을 쓰고 페이지마다 이 약속(AdminSpec)만 채운다.
// 카드 = 키 하나(옛 Vue 관리 판 타일 키 그대로), 배치는 주소 ?t=에만(서버 저장 없음)

export type AdminPage = 'mine' | 'admin' | 'updater'
export const LIST_KEY = 'list' // 목록 카드(닫을 수 없음, F7-Q4(목록 카드))

export interface AdminKind {
  label: string // 종류 이름(시험·툴팁)
  icon: string // mdi 경로
  color: (t: Theme) => string // 아이콘·축소 지도 색
  def: { w: number; h: number } // 처음 열 때 크기(16 배수)
  min: { w: number; h: number } // 최소 크기(16 배수)
}

// 종류 카드가 받는 것. 카드는 스스로 AdminFrame을 그린다(서버 탁자의 CardBodyProps와 같은 모양)
export interface AdminCardProps {
  cardKey: string
  selected: boolean // 탁자에서 고른 카드
  copy: boolean // 끄는 동안 보드가 한 번 더 그린 사본: 조회는 같은 캐시를 쓰고, 상태를 바꾸는 일(저장·요청)을 하지 말 것
  onPick(): void // 몸통을 누르면 고름(몸통은 data-board-ui라 보드가 누름을 안 봄)
  onClose?: () => void // 목록 카드는 없음
  folded?: boolean // 목록 카드만(AL(관리자 탁자 목록 셋)): 접힘 = 머리 띠 + 요약 한 줄
  onFold?: (folded: boolean) => void // 목록 카드만. AdminFrame에 그대로 넘긴다
}

export interface AdminSpec {
  page: AdminPage
  title: string // 아래 왼쪽 알약 글자
  keyOk(key: string): boolean // 주소에서 읽은 키가 이 페이지 것인지(LIST_KEY는 따로 들어감)
  kindOf(key: string): AdminKind // LIST_KEY 포함
  Card: ComponentType<AdminCardProps> // LIST_KEY 포함 모든 키
  frameNote?(key: string): ReactNode // 틀 머리 띠 아래 알림(서버 탁자: 구역에 놓인 주인 전용 카드)
  lists?: readonly string[] // 목록 카드 키들(늘 있고 닫을 수 없음, 접기 가능). 없으면 [LIST_KEY] — AL(관리자 탁자 목록 셋)
  frameKind?(key: string): string // 카드 틀 data-card-kind(없으면 'admin'). 서버 탁자에 놓인 내 장비 카드 = 그 탁자 종류
}

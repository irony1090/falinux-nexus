import { createContext, useContext } from 'react'
import type { BarAt } from '@/feature/settings/settings.store'

// 경로 줄 위치(F7-7c) — 경로 줄 안 부품(경로 입력 후보 목록)이 펼칠 방향을 고름. CardScroll이 넣음
export const BarAtContext = createContext<BarAt>('top')
export const useBarAt = () => useContext(BarAtContext)

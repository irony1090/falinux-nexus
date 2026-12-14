import { useState } from 'react'
import { readUserPref, writeUserPref } from '@/common/util/userPrefs.util'
import { SIZES } from '@/feature/member/util/list.util'
import { sanitizePageList, type PageListState } from '../util/page.util'

// 검색·필터·쪽 — 회원·장비 목록처럼 이 브라우저에 저장(접었다 펴도 남음)
const KEY = 'page.list'

export function usePageListState() {
  const [state, setState] = useState<PageListState>(() => sanitizePageList(readUserPref<unknown>(KEY, null), SIZES))
  const patch = (p: Partial<PageListState>) =>
    setState((s) => {
      const next = sanitizePageList({ ...s, ...p }, SIZES)
      writeUserPref(KEY, next)
      return next
    })
  return [state, patch] as const
}

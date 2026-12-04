import { useState } from 'react'
import { readUserPref, writeUserPref } from '@/common/util/userPrefs.util'
import { sanitizeList, type ListState, type MemberPage } from '../util/list.util'

// 목록 카드의 탭·검색·필터·쪽 — 새로고침·재진입에도 남게 이 브라우저에 페이지별로 저장(로그아웃하면 지워짐). 주소 ?t=에는 카드 배치만
export function useListState(page: MemberPage) {
  const key = `member.list.${page}`
  const [state, setState] = useState<ListState>(() => sanitizeList(page, readUserPref<unknown>(key, null)))
  const patch = (p: Partial<ListState>) =>
    setState((s) => {
      const next = sanitizeList(page, { ...s, ...p })
      writeUserPref(key, next)
      return next
    })
  return [state, patch] as const
}

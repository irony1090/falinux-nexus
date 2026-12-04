import { useCallback, useEffect, useMemo, useState } from 'react'
import type { NodeResponse } from '@/feature/node/api/node.api'

// 칸 선택 — 카드마다 따로(F4-Q4(선택 범위)), 저장하지 않음. ids === null = 선택 모드 아님
// 다른 폴더로 가면 끝내고, 목록에서 빠진 노드는 뺀다(SM7(사라진 선택))
export function useSelection(list: readonly NodeResponse[] | undefined, folderId: number | null, active: boolean) {
  const [ids, setIds] = useState<ReadonlySet<number> | null>(null)
  const [folder, setFolder] = useState(folderId)
  if (folder !== folderId) {
    setFolder(folderId)
    setIds(null)
  }
  useEffect(() => {
    if (!list) return
    setIds((cur) => {
      if (!cur) return cur
      const next = new Set(list.filter((n) => cur.has(n.id)).map((n) => n.id))
      return next.size === cur.size ? cur : next
    })
  }, [list])

  const exit = useCallback(() => setIds(null), [])
  // SM1(켜는 방법): 누른 것이 선택된 채로 시작, 이미 모드면 토글
  const toggle = useCallback((n: { id: number }) => {
    setIds((cur) => {
      const next = new Set(cur)
      if (cur?.has(n.id)) next.delete(n.id)
      else next.add(n.id)
      return next
    })
  }, [])

  const on = ids !== null
  // 고른 것의 최신 값(목록 순서)
  const nodes = useMemo(() => (ids ? (list ?? []).filter((n) => ids.has(n.id)) : []), [ids, list])
  const has = useCallback((id: number) => !!ids?.has(id), [ids])

  // Esc = 끝내기(고른 카드만). 입력칸·터미널·열린 창/메뉴의 Esc는 그쪽 것
  useEffect(() => {
    if (!on || !active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const t = e.target as HTMLElement | null
      if (t?.closest?.('.xterm, input, textarea, [contenteditable="true"]') || document.querySelector('.MuiModal-root')) return
      exit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [on, active, exit])

  return { on, nodes, has, toggle, exit }
}

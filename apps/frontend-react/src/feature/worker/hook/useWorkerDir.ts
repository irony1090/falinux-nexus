import { useCallback, useEffect, useRef, useState } from 'react'
import { listWorkerDir, type DirCrumb, type DirEntry } from '../api/worker.api'
import { parentPathOf } from '../util/workerDir'

export type DirError = { message: string; status?: number }

export interface WorkerDirState {
  entries: DirEntry[]
  cur: string | null // worker가 푼 지금 폴더(올리기 대상). 실패 = null, "" = Windows 드라이브 목록
  crumbs: DirCrumb[]
  parent: string | null
  total: number
  loading: boolean
  error: DirError | null
}

const EMPTY: WorkerDirState = { entries: [], cur: null, crumbs: [], parent: null, total: 0, loading: false, error: null }

// 장비 카드 목록 — 첫 페이지 + 스크롤로 다음 페이지(Vue workerDir.hook.ts를 옮김). 대상이 바뀌면 처음부터, 늦게 온 옛 응답은 gen으로 버림
export function useWorkerDir(instance: string | null, folderId: number | null, path: string) {
  const [st, setSt] = useState<WorkerDirState>(EMPTY)
  const gen = useRef(0)
  const cursor = useRef('')
  const now = useRef(st)
  now.current = st

  const reload = useCallback(async () => {
    const my = ++gen.current
    if (!instance || folderId === null) return
    setSt((s) => ({ ...s, loading: true, error: null }))
    try {
      const res = await listWorkerDir(instance, folderId, { path })
      if (my !== gen.current) return
      cursor.current = res.cursor
      setSt({ entries: res.entries, cur: res.path, crumbs: res.crumbs, parent: res.parent, total: res.total, loading: false, error: null })
    } catch (err) {
      if (my !== gen.current) return
      // 실패하면 직전 폴더의 경로 줄·상위가 남지 않게 — 요청한 경로 기준으로
      const up = parentPathOf(path)
      setSt({ entries: [], cur: null, crumbs: path ? [{ name: path, path }] : [], parent: path && up !== path ? up : null, total: 0, loading: false, error: err as DirError })
    }
  }, [instance, folderId, path])

  // 다음 페이지. 410(보관 만료) = 처음부터 다시
  const loadMore = useCallback(async () => {
    const s = now.current
    if (s.loading || !instance || folderId === null || !cursor.current || s.entries.length >= s.total) return
    const my = gen.current
    setSt((x) => ({ ...x, loading: true }))
    try {
      const res = await listWorkerDir(instance, folderId, { cursor: cursor.current, offset: s.entries.length })
      if (my !== gen.current) return
      setSt((x) => ({ ...x, entries: [...x.entries, ...res.entries], loading: false }))
    } catch (err) {
      if (my !== gen.current) return
      if ((err as DirError).status === 410) return void reload()
      setSt((x) => ({ ...x, loading: false, error: err as DirError }))
    }
  }, [instance, folderId, reload])

  useEffect(() => {
    void reload()
  }, [reload])

  return { ...st, reload, loadMore }
}

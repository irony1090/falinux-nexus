import type { AxiosResponse } from 'axios'
import { useQuery } from '@tanstack/react-query'
import { BaseAxios, throwCatch } from '@/common/api/api.util'
import { queryClient } from '@/common/api/queryClient'
import { useSocketEvent, useSocketResync } from '@/common/socket/hooks'
import { splitInstance } from '@/feature/worker/api/worker.api'

// 백엔드: apps/core/cmd/supervisor/router/dirMark.go (group "/dir-marks") — 본인 것만, 장비(메인키)마다. 결정 = vault REF-dir-marks.md

export type DirMark = { id: number; path: string; name: string } // name "" = 폴더 이름 자동
export const MARK_NAME_MAX = 40 // 서버 dirMarkNameMax

const data = <T>(r: AxiosResponse<T>): T => r.data
const keyOf = (mainKey: string) => ['DIR_MARKS', mainKey] as const

const listDirMarks = (mainKey: string) => BaseAxios.get<DirMark[]>('/dir-marks', { params: { mainKey } }).then(data).catch(throwCatch)

// 바꾸는 요청은 모두 그 장비의 새 목록을 돌려줌 -> 같은 장비를 보는 카드들이 바로 같이 바뀜
const put = (mainKey: string) => (list: DirMark[]) => {
  queryClient.setQueryData(keyOf(mainKey), list)
  return list
}
export const addDirMark = (instance: string, folderId: number, path: string) => {
  const { mainKey, subKey } = splitInstance(instance)
  return BaseAxios.post<DirMark[]>('/dir-marks', { mainKey, subKey, folderId, path }).then(data).then(put(mainKey)).catch(throwCatch)
}
export const renameDirMark = (mainKey: string, id: number, name: string) =>
  BaseAxios.patch<DirMark[]>(`/dir-marks/${id}`, { name }).then(data).then(put(mainKey)).catch(throwCatch)
export const deleteDirMark = (mainKey: string, id: number) => BaseAxios.delete<DirMark[]>(`/dir-marks/${id}`).then(data).then(put(mainKey)).catch(throwCatch)

export function useDirMarks(mainKey: string) {
  const reload = () => void queryClient.invalidateQueries({ queryKey: keyOf(mainKey) })
  useSocketEvent<{ mainKey: string }>('DIRMARK:CHANGE', (d) => {
    if (d.mainKey === mainKey) reload()
  })
  useSocketResync(reload)
  // 카드가 없는 동안의 DIRMARK:CHANGE는 못 받으므로 뜰 때마다 다시 읽음
  return useQuery({ queryKey: keyOf(mainKey), queryFn: () => listDirMarks(mainKey), refetchOnMount: 'always' })
}

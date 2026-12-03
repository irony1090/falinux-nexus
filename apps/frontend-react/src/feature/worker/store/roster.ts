import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { SocketContext } from '@/common/socket/socket'
import { queryClient } from '@/common/api/queryClient'
import { listWorkerInstances, type WorkerDevice, type WorkerInstanceResponse } from '../api/worker.api'

// 장비 명부(접속 여부) — 화면 전체가 요청 하나를 같이 씀. 평소엔 DEVICE:CHANGE로 다시 읽고 긴 주기는 안전망(REF-device-push.md)
const POLL_MS = 60 * 1000
const BURST_MS = 300 // 주소 일괄 변경처럼 알림이 몰려 오면 한 번만
export const ROSTER_KEY = ['WORKER', 'ROSTER'] as const

export const invalidateRoster = () => void queryClient.invalidateQueries({ queryKey: ROSTER_KEY })

const group = (list: readonly WorkerInstanceResponse[]) => {
  const out = new Map<string, WorkerDevice>()
  for (const inst of list) {
    let d = out.get(inst.mainKey)
    if (!d) out.set(inst.mainKey, (d = { mainKey: inst.mainKey, online: 0, instances: [] }))
    d.instances.push(inst)
    if (inst.online) d.online++
  }
  for (const d of out.values()) d.instances.sort((a, b) => Number(b.online) - Number(a.online) || b.lastSeen - a.lastSeen)
  return out
}

// main_key -> 명부 요약
export function useWorkerRoster() {
  const q = useQuery({ queryKey: ROSTER_KEY, queryFn: () => listWorkerInstances(), refetchInterval: POLL_MS })
  const devices = useMemo(() => group(q.data ?? []), [q.data])
  return { devices, loaded: q.isSuccess, refetch: q.refetch }
}

// 인스턴스(main#sub)가 접속 중인지
export const instanceOnline = (devices: ReadonlyMap<string, WorkerDevice>, instance: string) =>
  !!devices.get(instance.slice(0, instance.lastIndexOf('#')))?.instances.find((i) => i.instanceKey === instance)?.online

export const instanceLabel = (devices: ReadonlyMap<string, WorkerDevice>, instance: string) =>
  devices.get(instance.slice(0, instance.lastIndexOf('#')))?.instances.find((i) => i.instanceKey === instance)?.label

// 앱 시작 때 한 번
export function bindDevices(s: SocketContext) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const refetch = () => {
    clearTimeout(timer)
    timer = setTimeout(invalidateRoster, BURST_MS)
  }
  s.on('DEVICE:CHANGE', refetch)
  s.on('ZONES:CHANGE', refetch) // 구역이 바뀌면 보이는 장비도 바뀜
  s.onResync(refetch)
}

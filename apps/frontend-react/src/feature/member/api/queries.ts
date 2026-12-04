import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import { queryClient } from '@/common/api/queryClient'
import { useSocketEvent, useSocketResync } from '@/common/socket/hooks'
import { invalidateRoster } from '@/feature/worker/store/roster'
import { adminGetDevice, adminGetUser, adminListDevices, adminListUsers, getMyDevice, listMyDevices, type DeviceResponse, type ListParams } from './device.api'

const POLL_MS = 60 * 1000 // 안전망 — 평소엔 DEVICE:CHANGE 알림으로 다시 조회
const BURST_MS = 300 // 주소 일괄 변경처럼 알림이 몰려 오면 한 번만

// 목록 — 페이지를 넘길 때 앞 결과를 둬서 줄이 깜빡이지 않게. refetchOnMount: 페이지 밖에 있는 동안의 알림은 못 받으므로
export const useMyDevices = (params: ListParams, enabled = true) =>
  useQuery({ queryKey: ['MEMBER', 'DEVICES', params], queryFn: () => listMyDevices(params), refetchInterval: POLL_MS, refetchOnMount: 'always', placeholderData: keepPreviousData, enabled })
export const useAdminUsers = (params: ListParams, enabled = true) =>
  useQuery({ queryKey: ['ADMIN', 'USERS', params], queryFn: () => adminListUsers(params), refetchOnMount: 'always', placeholderData: keepPreviousData, enabled })
export const useAdminDevices = (params: ListParams, enabled = true) =>
  useQuery({ queryKey: ['ADMIN', 'DEVICES', params], queryFn: () => adminListDevices(params), refetchInterval: POLL_MS, refetchOnMount: 'always', placeholderData: keepPreviousData, enabled })

// 카드 하나 — 지워진 대상(404)은 다시 묻지 않음
export const useMemberUser = (id: number, enabled = true) =>
  useQuery({ queryKey: ['ADMIN', 'USER', id], queryFn: () => adminGetUser(id), retry: false, refetchOnMount: 'always', enabled })
const deviceQuery = (mainKey: string, admin: boolean) => ({
  queryKey: admin ? ['ADMIN', 'DEVICE', mainKey] : ['MEMBER', 'DEVICE', mainKey],
  queryFn: () => (admin ? adminGetDevice(mainKey) : getMyDevice(mainKey)),
  refetchInterval: POLL_MS,
  refetchOnMount: 'always' as const,
  retry: false,
})
export const useMemberDevice = (mainKey: string, admin: boolean) => useQuery(deviceQuery(mainKey, admin))
// 열린 장비 카드들 — 카드와 같은 queryKey라 캐시를 같이 씀. 못 읽은 장비는 빠짐
export const useMemberDeviceList = (mainKeys: readonly string[], admin: boolean): DeviceResponse[] =>
  useQueries({ queries: mainKeys.map((k) => deviceQuery(k, admin)), combine: (rs) => rs.flatMap((r) => (r.data ? [r.data] : [])) })

export const invalidateMember = () =>
  Promise.all([['MEMBER'], ['ADMIN']].map((queryKey) => queryClient.invalidateQueries({ queryKey })).concat(Promise.resolve(invalidateRoster())))

// 장비 상태 알림(REF-device-push.md): 알림 = "바뀜" 신호만. 카드마다 구독하지만 다시 읽기는 모아서 한 번
let timer: ReturnType<typeof setTimeout> | undefined
const signal = () => {
  clearTimeout(timer)
  timer = setTimeout(() => {
    for (const [a, b] of [['MEMBER', 'DEVICES'], ['MEMBER', 'DEVICE'], ['ADMIN', 'DEVICES'], ['ADMIN', 'DEVICE']]) void queryClient.invalidateQueries({ queryKey: [a, b] })
  }, BURST_MS)
}
export const useDeviceSignals = () => {
  useSocketEvent('DEVICE:CHANGE', signal)
  useSocketResync(signal)
}

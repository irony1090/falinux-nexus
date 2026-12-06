import { useQuery } from '@tanstack/react-query'
import { useRef } from 'react'
import { queryClient } from '@/common/api/queryClient'
import { useSocketEvent, useSocketResync } from '@/common/socket/hooks'
import { listEnvDevices, listEnvPresets, type EnvPreset, type EnvVar } from './env.api'

export const PRESETS_KEY = ['ENV', 'PRESETS'] as const
export const DEVICES_KEY = ['ENV', 'DEVICES'] as const
const POLL_MS = 60 * 1000 // 장비 env 이름 안전망 — 평소엔 DEVICE:CHANGE로 다시
const BURST_MS = 300

export const useEnvPresets = (enabled = true) => useQuery({ queryKey: PRESETS_KEY, queryFn: listEnvPresets, refetchOnMount: 'always', enabled })

// 접속한 내 장비의 env 이름 — 탭·창을 열 때 + 장비 접속 변화(DEVICE:CHANGE·재연결) 때 다시
export function useEnvDevices(enabled = true) {
  const q = useQuery({ queryKey: DEVICES_KEY, queryFn: listEnvDevices, refetchOnMount: 'always', refetchInterval: POLL_MS, enabled })
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const signal = () => {
    if (!enabled) return
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void queryClient.invalidateQueries({ queryKey: DEVICES_KEY }), BURST_MS)
  }
  useSocketEvent('DEVICE:CHANGE', signal)
  useSocketResync(signal)
  return q
}

// ===== 변경 응답을 캐시에 바로 반영(목록을 다시 읽지 않음) =====

const edit = (fn: (list: EnvPreset[]) => EnvPreset[]) => queryClient.setQueryData<EnvPreset[]>(PRESETS_KEY, (old) => (old ? fn(old) : old))
const editPreset = (id: number, fn: (p: EnvPreset) => EnvPreset) => edit((list) => list.map((p) => (p.id === id ? fn(p) : p)))

export const cache = {
  setAll: (list: EnvPreset[]) => queryClient.setQueryData(PRESETS_KEY, list),
  addPreset: (p: EnvPreset) => edit((list) => [...list, p]),
  putPreset: (p: EnvPreset) => editPreset(p.id, () => p),
  removePreset: (id: number) => edit((list) => list.filter((p) => p.id !== id)),
  addVar: (presetId: number, v: EnvVar) => editPreset(presetId, (p) => ({ ...p, vars: [...p.vars, v] })),
  putVar: (v: EnvVar) => edit((list) => list.map((p) => (p.vars.some((x) => x.id === v.id) ? { ...p, vars: p.vars.map((x) => (x.id === v.id ? v : x)) } : p))),
  removeVar: (id: number) => edit((list) => list.map((p) => (p.vars.some((x) => x.id === id) ? { ...p, vars: p.vars.filter((x) => x.id !== id) } : p))),
  reload: () => queryClient.invalidateQueries({ queryKey: PRESETS_KEY }),
}

import { useQuery } from '@tanstack/react-query'
import { queryClient } from '@/common/api/queryClient'
import { getGlobalEnv } from './globalEnv.api'

const KEY = ['admin', 'globalEnv'] as const

export const useGlobalEnv = () => useQuery({ queryKey: KEY, queryFn: getGlobalEnv, refetchOnMount: 'always' })
export const invalidateGlobalEnv = () => queryClient.invalidateQueries({ queryKey: KEY })

import type { AxiosResponse } from 'axios'
import { BaseAxios, throwCatch } from '@/common/api/api.util'
import type { AgentAccess, Card } from '@/feature/desk/api/desk.api'

// 백엔드 약속 = vault REF-agent-mcp.md "약속". 둘 다 탁자 주인만

export interface AgentLogItem {
  at: number // unix 초
  kind: 'open' | 'read' | 'write' | 'place' | 'report'
  fromUid: string
  fromCardId: number | null
  fromTitle: string
  text: string
}

const data = <T>(r: AxiosResponse<T>): T => r.data

export const setAgentAccess = (cardId: number, access: AgentAccess) => BaseAxios.put<Card>(`/cards/${cardId}/agent`, { access }).then(data).catch(throwCatch)
// 새것부터 최대 20
export const getAgentLog = (cardId: number) => BaseAxios.get<{ items: AgentLogItem[] | null }>(`/cards/${cardId}/agent/log`).then((r) => r.data.items ?? []).catch(throwCatch)

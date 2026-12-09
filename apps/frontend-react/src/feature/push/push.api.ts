import type { AxiosResponse } from 'axios'
import { BaseAxios, throwCatch } from '@/common/api/api.util'

// 백엔드: apps/core/cmd/supervisor/router (group "/push") — 세션 쿠키로 부르는 것만. 약속 = vault REF-web-push-api.md

export type PushConfig = {
  vapidPublicKey: string // "" = 서버 푸시 끔(받은 알림 목록은 동작)
  pushKey: string // 내 수신 공개키 nxp_…
  pushOn: boolean
  mutedZones: number[]
  zones: PushZone[] // 내가 닿는 구역(내 탁자 먼저)
  unread: number
}
// board "" = 이름 없음(boardDefault면 기본 탁자) · members = 구역 사람 수(주인 빼고)
export type PushZone = { id: number; name: string; board: string; boardDefault: boolean; owner: string; own: boolean; members: number; muted: boolean }
export type PushSubscriptionBody = { endpoint: string; keys: { p256dh: string; auth: string } }
export type SendKey = { id: number; name: string; createdAt: number; lastUsedAt: number | null } // 초
export type NewSendKey = SendKey & { key: string } // key = 만들 때 한 번만
export type InboxItem = { id: number; senderName: string; title: string; body: string; link: string; readAt: number | null; createdAt: number }
export type InboxPage = { items: InboxItem[]; unread: number } // 최신순
export type PushTarget = { pushKey: string; nickname: string; self: boolean; zones: string[] }

const data = <T>(r: AxiosResponse<T>): T => r.data
const unread = (r: AxiosResponse<{ unread: number }>) => r.data.unread

export const getPushConfig = () => BaseAxios.get<PushConfig>('/push/config').then(data).catch(throwCatch)
// 같은 endpoint가 있으면 주인·세션을 지금 로그인으로 바꿈
export const putPushSubscription = (body: PushSubscriptionBody) => BaseAxios.put('/push/subscription', body).then(() => undefined).catch(throwCatch)
// 내 것만 지움, 없어도 200
export const deletePushSubscription = (endpoint: string) => BaseAxios.delete('/push/subscription', { data: { endpoint } }).then(() => undefined).catch(throwCatch)
export const putPushOn = (on: boolean) => BaseAxios.put<PushConfig>('/push/on', { on }).then(data).catch(throwCatch)
// 내가 주인이거나 든 구역만(아니면 404)
export const putZoneMute = (zoneId: number, muted: boolean) => BaseAxios.put<PushConfig>(`/push/zones/${zoneId}/mute`, { muted }).then(data).catch(throwCatch)

// 송신 키 — 회원만(손님 403). 이름 1~40자, 사람마다 16개
export const listSendKeys = () => BaseAxios.get<SendKey[]>('/push/send-keys').then(data).catch(throwCatch)
export const createSendKey = (name: string) => BaseAxios.post<NewSendKey>('/push/send-keys', { name }).then(data).catch(throwCatch)
export const renameSendKey = (id: number, name: string) => BaseAxios.patch<SendKey>(`/push/send-keys/${id}`, { name }).then(data).catch(throwCatch)
export const deleteSendKey = (id: number) => BaseAxios.delete(`/push/send-keys/${id}`).then(() => undefined).catch(throwCatch)

// 받은 알림 — before = 이 id보다 옛것, size 기본 30·최대 100
export const getInbox = (q: { before?: number; size?: number } = {}) => BaseAxios.get<InboxPage>('/push/inbox', { params: q }).then(data).catch(throwCatch)
// ids 없음 = 전부 읽음
export const readInbox = (ids?: number[]) => BaseAxios.post<{ unread: number }>('/push/inbox/read', ids ? { ids } : {}).then(unread).catch(throwCatch)
export const deleteInboxItem = (id: number) => BaseAxios.delete<{ unread: number }>(`/push/inbox/${id}`).then(unread).catch(throwCatch)
export const clearInboxAll = () => BaseAxios.delete<{ unread: number }>('/push/inbox').then(unread).catch(throwCatch)

// 내가 보낼 수 있는 사람(본인 포함) — 송신 키 API지만 세션 쿠키로도 부를 수 있음
export const listPushTargets = () => BaseAxios.get<PushTarget[]>('/push/targets').then(data).catch(throwCatch)

import type { AxiosResponse } from 'axios'
import { BaseAxios, throwCatch } from '@/common/api/api.util'
import type { Zone } from './desk.api'

// 구역·사람·초대 링크·누가 와 있나 — 백엔드 cmd/supervisor/router/zone.go·invite.go
// 약속 = vault REF-react-rework-s3.md(구역 API)·-s4.md(초대 링크·손님)·-f5.md(맞춤·경계선)
// 구역이 바뀌면 서버가 ZONES:CHANGE를 보내고 desk.store가 탁자를 통째로 다시 읽는다(내가 바꿨어도) -> 응답을 스토어에 직접 넣지 않아도 됨

const data = <T>(r: AxiosResponse<T>): T => r.data

export interface ZoneRect {
  x: number
  y: number
  w: number
  h: number
}

// ===== 구역(주인만) =====
// 겹치면(라벨 띠 40px 포함) 400. 옮기면 그 위 카드도 같이, 크기를 바꾸면 맞춘 카드는 칸 다시 계산·나머지는 밀어 넣음(안 들어가면 400)
export const createZone = (hash: string, body: ZoneRect & { name?: string }) => BaseAxios.post<Zone>(`/boards/${hash}/zones`, body).then(data).catch(throwCatch)
export const patchZone = (id: number, body: Partial<ZoneRect> & { name?: string }) => BaseAxios.patch<Zone>(`/zones/${id}`, body).then(data).catch(throwCatch)
export const deleteZone = (id: number) => BaseAxios.delete(`/zones/${id}`).then(data).catch(throwCatch)
// 경계선 비율(주인 + 그 구역 조작 이상). 맞춘 카드가 들어가는 범위로 맞춰 저장됨
export const splitZone = (id: number, body: { x?: number; yl?: number; yr?: number; y?: number; xt?: number; xb?: number }) => BaseAxios.patch<Zone>(`/zones/${id}/split`, body).then(data).catch(throwCatch)

// ===== 사람(주인만) =====
// 회원 목록을 통째로 바꿈(손님 행은 그대로). 손님 id를 넣으면 400. level = 10 보기 · 20 조작 · 30 편집
export interface ZoneMemberInput {
  userId: number
  level: number
}
export const putZoneMembers = (id: number, members: ZoneMemberInput[]) => BaseAxios.put<Zone>(`/zones/${id}/members`, { members }).then(data).catch(throwCatch)

// 아이디로 계정 찾기(없으면 404, 나 자신이면 400)
export interface UserBrief {
  id: number
  nickname: string
}
export const lookupUser = (identification: string) => BaseAxios.get<UserBrief>('/users/lookup', { params: { identification } }).then(data).catch(throwCatch)

// ===== 초대 링크(주인만) =====
export interface Invite {
  id: number
  token: string // ""이면 다시 볼 수 없음(서버 키가 바뀜) -> 새로 만들기를 안내
  level: number
  allowGuest: boolean // 로그인 없이 보기 허용(손님은 늘 보기)
  expiresAt: number // 끝나는 때(unix 초)
  guests: number // 이 링크로 들어와 있는 손님 수
}
// expiresIn = 초(10분 ~ 30일). 구역마다 살아 있는 링크 10개까지
export const createInvite = (zoneId: number, body: { level: number; expiresIn: number; allowGuest: boolean }) =>
  BaseAxios.post<Invite>(`/zones/${zoneId}/invites`, body).then(data).catch(throwCatch)
export const listInvites = (zoneId: number) => BaseAxios.get<Invite[]>(`/zones/${zoneId}/invites`).then(data).catch(throwCatch)
export const revokeInvite = (inviteId: number) => BaseAxios.delete(`/invites/${inviteId}`).then(data).catch(throwCatch) // 그 링크의 손님도 끝남
export const kickGuest = (zoneId: number, userId: number) => BaseAxios.delete(`/zones/${zoneId}/guests/${userId}`).then(data).catch(throwCatch)

// ===== 링크를 여는 쪽(로그인 없이도) =====
export interface InviteInfo {
  ownerNickname: string
  zoneName: string
  level: number
  allowGuest: boolean
  expiresAt: number // unix 초
  me: 'owner' | 'member' | 'guest' | 'none' // 지금 세션: 탁자 주인 · 회원 · 손님 세션 · 세션 없음
}
// 없음·기간 지남·끊김 = 전부 같은 404
export const inviteInfo = (token: string) => BaseAxios.get<InviteInfo>(`/invites/${token}`).then(data).catch(throwCatch)
// 세션 없음 + guestName 없음(또는 손님 불허 링크) = 401, 구역이 가득 참 = 409
export const acceptInvite = (token: string, guestName?: string) =>
  BaseAxios.post<{ boardHash: string; zoneId: number; guest: boolean }>(`/invites/${token}/accept`, guestName === undefined ? {} : { guestName }).then(data).catch(throwCatch)

// ===== 누가 와 있나 =====
// 주인 = 전부 / 방문자 = 주인 + 나와 같은 구역 사람. 바뀌면 신호 BOARD:PRESENCE {hash} -> 다시 읽음
export interface PresenceUser {
  userId: number
  nickname: string
  guest: boolean
  owner: boolean
  zoneIds?: number[] // 그 사람이 든 구역 중 내가 볼 수 있는 것(주인은 빈 목록 = 모든 구역)
}
export const boardPresence = (hash: string) => BaseAxios.get<PresenceUser[]>(`/boards/${hash}/presence`).then(data).catch(throwCatch)

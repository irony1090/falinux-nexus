import type { AxiosResponse } from 'axios'
import { BaseAxios, throwCatch } from '@/common/api/api.util'

// 백엔드: apps/core/cmd/supervisor/router/board.go·card.go·zone.go — 약속 = vault REF-react-rework-s1.md·-s2.md·-s3.md

export type CardKind = 'root' | 'folder' | 'device' | 'image' | 'video' | 'terminal' | 'devinfo' | 'devnew'

export interface Board {
  id: number
  hash: string
  name: string
  ord: number
  isDefault: boolean
}

export interface SharedBoard {
  hash: string
  name: string
  isDefault: boolean
  ownerId: number
  ownerNickname: string
}

export type AgentAccess = 'block' | 'read' | 'write' // 다른 터미널의 AI가 이 터미널을: 막기 / 읽기 / 읽기+쓰기

export interface Card {
  id: number
  boardId: number
  kind: CardKind
  parentId: number | null
  x: number
  y: number
  w: number
  h: number
  z: number
  rev: number
  zoneId: number | null
  nodeId: number | null
  processUid: string | null
  instance: string | null
  path: string | null
  rootNodeId: number | null
  rootPath: string | null
  state: { back?: string[]; fwd?: string[] } & Record<string, unknown>
  name: string | null // 탁자 주인이 붙인 이름, null = 종류의 자동 제목
  snap: CardSnap | null // 구역(zoneId)의 칸에 맞춰 둔 카드 — 자리·크기 = 구역 + 비율 + 칸(zone/snap.ts slotRect)
  area: CardArea | null // 위치 영역(이동 모드 위치)의 칸에 놓아 둔 카드(FL-6a(카드의 영역 기억)). snap과 같이 차지 않음
  createdBy: number | null
  updatedAt: string
  level: number // 이 카드에서 내 단계(주인 40, 보기 10·조작 20·편집 30)
  hidden?: boolean // 터미널 카드만: 내가 치웠나
  watchers?: number // 터미널 카드·주인만: 아직 안 치운 다른 사람 수
  // 아래 셋은 터미널 카드만(vault REF-agent-mcp.md "약속"). 옛 서버는 안 줌
  agentAccess?: AgentAccess | null // 주인에게만, 남에게는 null
  agentOpened?: boolean // AI가 연 카드
  agentAsk?: boolean // 읽은 때의 질문 상태(그 뒤는 PROCESS:AGENT)
}

// 맞춤 칸: 반(l·r = 좌우로 나눈 구역, t·b = 위아래로 나눈 구역), 꽉, 네 귀 — 서버 internal/supervisor/board/snap.go와 같게
export type SnapSlot = 'l' | 'r' | 't' | 'b' | 'full' | 'tl' | 'tr' | 'bl' | 'br'
export type SplitDir = 'col' | 'row' // 구역을 먼저 나누는 방향: col = 좌우, row = 위아래(FL-1(칸 구조 확장))

export interface CardSnap {
  slot: SnapSlot
  preW: number // 맞추기 전 크기(맞춤을 풀 때 이 크기로, 분할-2(빼면 원래 크기))
  preH: number
}

// 위치 영역의 칸에 놓인 카드의 기억(서버는 영역을 모름 -> 자리·크기는 카드 x·y·w·h 그대로). key = 이 브라우저가 위치마다 만든 값(camSpots id)
export interface CardArea {
  key: string
  slot: SnapSlot
  preW: number // 놓기 전 크기(끌어내면 서버가 이 크기로 되돌림)
  preH: number
}
// 맞춤(구역)이든 영역이든 칸에 놓인 카드의 "놓기 전 크기". 없으면 undefined
export const heldSize = (c: Pick<Card, 'snap' | 'area'>) => c.snap ?? c.area ?? undefined

export interface ZoneMember {
  userId: number
  nickname: string
  level: number
  guest: boolean // 초대 링크 손님(늘 보기)
  inviteId?: number // 손님이 들어온 링크
}

export interface Zone {
  id: number
  name: string
  x: number
  y: number
  w: number
  h: number
  level: number // 내 단계(주인 40)
  splitDir: SplitDir // 지금 방향의 경계선 셋만 칸 계산에 씀
  splitX: number // col — 경계선 비율(0 ~ 1): 세로 경계선
  splitYl: number // 왼쪽 열의 가로 경계선
  splitYr: number // 오른쪽 열의 가로 경계선
  splitY: number // row — 가로 경계선
  splitXt: number // 위 행의 세로 경계선
  splitXb: number // 아래 행의 세로 경계선
  members?: ZoneMember[] // 주인에게만
}

export interface BoardRead {
  board: Board
  cards: Card[]
  zones: Zone[]
}

export interface OpenCardRequest {
  kind: Exclude<CardKind, 'root' | 'terminal'>
  parentId?: number
  nodeId?: number
  instance?: string
  path?: string
  at?: { x: number; y: number }
  view?: { x: number; y: number } // 연 사람 화면 가운데(탁자 좌표) — 서버가 부모 주변 자리를 그쪽부터 봄(작업D)
}

export interface PatchCardRequest {
  x?: number
  y?: number
  w?: number
  h?: number
  front?: boolean
  snap?: { zoneId: number; slot: SnapSlot } // 구역의 칸에 맞춤(x·y·w·h와 같이 못 줌). 풀기 = x·y·w·h를 줌
}

export type GoCardRequest = { nodeId: number } | { root: true } | { path: string } | { step: 'back' | 'fwd' }

// 2xx 전부 성공(열기 = 201)
const data = <T>(r: AxiosResponse<T>): T => r.data

export const listBoards = () => BaseAxios.get<Board[]>('/boards').then(data).catch(throwCatch)
export const listSharedBoards = () => BaseAxios.get<SharedBoard[]>('/boards/shared').then(data).catch(throwCatch)
export const createBoard = (name: string) => BaseAxios.post<Board>('/boards', { name }).then(data).catch(throwCatch)
export const renameBoard = (hash: string, name: string) => BaseAxios.patch<Board>(`/boards/${hash}`, { name }).then(data).catch(throwCatch)
export const deleteBoard = (hash: string) => BaseAxios.delete(`/boards/${hash}`).then(data).catch(throwCatch)
export const readBoard = (hash: string) => BaseAxios.get<BoardRead>(`/boards/${hash}`).then(data).catch(throwCatch)

export const getCard = (id: number) => BaseAxios.get<Card>(`/cards/${id}`).then(data).catch(throwCatch)
// 장비 API에 보낼 folderId. 폴더 없는 주인 전용 카드(nodeId 없음)는 0 = 서버가 장비 주인만 통과시킴 — vault REF-root-devices.md
export const folderIdOf = (c: Pick<Card, 'nodeId'>) => c.nodeId ?? 0

export const openCard = (hash: string, body: OpenCardRequest) => BaseAxios.post<Card>(`/boards/${hash}/cards`, body).then(data).catch(throwCatch)
export const patchCard = (id: number, body: PatchCardRequest) => BaseAxios.patch<Card>(`/cards/${id}`, body).then(data).catch(throwCatch)
// 여러 장을 한 번에 옮김(선택 모드): 하나라도 거절되면 전부 그대로(Q5(같이 옮기기 실패)). 응답 = 요청 순서대로
// 구역 칸에 맞춘 두 카드의 칸 맞바꾸기(작업N). 409 = 그 사이 B가 그 칸 맨 위가 아님
// 던져 맞추기(FL): 구역의 side 쪽 1/2로. tilt = 던진 방향 기울기(-1 위·왼쪽 / 0 / +1 아래·오른쪽). 응답 = 던진 카드 + 같이 바뀐 카드 + 나눔이 바뀐 구역
export const flingCard = (id: number, body: { zoneId: number; side: 'l' | 'r' | 't' | 'b'; tilt: -1 | 0 | 1 }) =>
  BaseAxios.post<{ cards: Card[]; zone: Zone }>(`/cards/${id}/fling`, body).then(data).catch(throwCatch)
export const swapCards = (id: number, withId: number) => BaseAxios.post<{ cards: Card[] }>(`/cards/${id}/swap`, { with: withId }).then(data).catch(throwCatch)
export const moveCards = (hash: string, moves: readonly { id: number; x: number; y: number }[]) =>
  BaseAxios.post<{ cards: Card[] }>(`/boards/${hash}/cards/move`, { moves }).then(data).catch(throwCatch)
// 위치 영역의 칸에 놓기(items)·칸에서 빼기(free, x·y 없으면 제자리에서 놓기 전 크기로) — 여러 장을 한 번에(FL-6a). 탁자 주인만. 응답 = 요청 순서(id 오름차순)
export interface AreaCardsRequest {
  key: string
  items: readonly { id: number; x: number; y: number; w: number; h: number; slot: SnapSlot }[]
  free: readonly { id: number; x?: number; y?: number }[]
  front?: number
}
export const areaCards = (hash: string, body: AreaCardsRequest) => BaseAxios.post<{ cards: Card[] }>(`/boards/${hash}/cards/area`, body).then(data).catch(throwCatch)
export const goCard = (id: number, body: GoCardRequest) => BaseAxios.post<Card>(`/cards/${id}/go`, body).then(data).catch(throwCatch)
// 닫기 = 부모가 올라간 자식 id. 터미널 카드는 내 화면에서만 치움(각자 닫음), all = 주인이 모두에게서 치움
export const closeCard = (id: number, all = false) =>
  BaseAxios.delete<{ id: number; raised?: number[] }>(`/cards/${id}`, { params: all ? { all: 1 } : undefined }).then(data).catch(throwCatch)
export const showCard = (id: number) => BaseAxios.post<Card>(`/cards/${id}/show`).then(data).catch(throwCatch)
// 카드 이름(탁자 주인만). "" = 자동 제목으로 되돌림
// 장비 등록 카드 -> 등록한 장비의 상세 카드(제자리, 자리·크기 그대로)
export const registeredCard = (id: number, mainKey: string) => BaseAxios.post<Card>(`/cards/${id}/registered`, { mainKey }).then(data).catch(throwCatch)
export const nameCard = (id: number, name: string) => BaseAxios.put<Card>(`/cards/${id}/name`, { name }).then(data).catch(throwCatch)

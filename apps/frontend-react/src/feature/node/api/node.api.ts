import type { AxiosResponse } from 'axios'
import { useQuery, type QueryClient } from '@tanstack/react-query'
import { BaseAxios, throwCatch, type CatchErrorResponse } from '@/common/api/api.util'
import { queryClient } from '@/common/api/queryClient'

// 백엔드: apps/core/cmd/supervisor/router/node.go(group "/nodes")·nodeDto.go·nodeRuns.go·nodeSuggest.go·nodeOrder.go. Vue feature/node/api/node.api.ts를 옮김
// 시각 값은 unix 초 그대로(Date로 바꾸지 않음)

export type NodeKind = 'FOLDER' | 'SCRIPT'

export interface NodeResponse {
  id: number
  parentId: number | null
  ownerUserId: number // 같은 소유자 판정(잘라내기 붙여넣기) — CP3(붙여넣기 제약)
  kind: NodeKind
  name: string
  ord: number
  deviceKey: string | null // FOLDER 전용
  content: string | null // SCRIPT 전용
  createdAt: number
  updatedAt: number | null
  permission?: number // 요청 계정의 단계(REST 응답만): 10 보기 · 20 조작 · 30 편집 · 40 주인
  ownerNickname?: string // 남의 노드 응답만
  parentVisible?: boolean // GET /nodes/:id만 — false면 경로가 여기서 멈춤(SD9(경로 줄 멈춤))
}

export const PERM = { view: 10, operate: 20, edit: 30, owner: 40 } as const

export interface CreateNodeRequest {
  kind: NodeKind
  name: string
  parentId?: number | null // null = 내 루트
  deviceKey?: string | null
  content?: string | null
}

// undefined = 안 건드림, null = 비움, 값 = 그 값(서버 patch.Field 3상태)
export type PatchNodeRequest = Partial<{ name: string | null; parentId: number | null; deviceKey: string | null; content: string | null }>
type PatchField<T> = { valid: true; value: T | null } | { valid: false }
const field = <T,>(v: T | null | undefined): PatchField<T> => (v === undefined ? { valid: false } : { valid: true, value: v })

// 폴더 자식 스크립트의 process(실행 목록 표식). cardId = 그 터미널 카드(누르면 그 카드로)
export interface RunResponse {
  uid: string
  nodeId: number | null // null = 장비 파일 실행
  name: string
  cwd?: string
  status: string
  permission: number
  startedBy: string
  startedByMe?: boolean
  terminating?: boolean
  forced?: boolean
  cardId: number | null
  boardHash: string | null
  hidden?: boolean
}

export type NodeSuggestResponse = { id: number | null; items: Array<{ id: number; name: string }>; more?: boolean }

const data = <T,>(r: AxiosResponse<T>): T => r.data

export const createNode = (body: CreateNodeRequest) => BaseAxios.post<NodeResponse>('/nodes', body).then(data).catch(throwCatch)
// parentId 없음 = 내 루트 목록
export const listChildren = (parentId?: number) => BaseAxios.get<NodeResponse[]>('/nodes', { params: { parentId } }).then(data).catch(throwCatch)
export const getNode = (id: number) => BaseAxios.get<NodeResponse>(`/nodes/${id}`).then(data).catch(throwCatch)
export const patchNode = (id: number, p: PatchNodeRequest) =>
  BaseAxios.patch<NodeResponse>(`/nodes/${id}`, { name: field(p.name), parentId: field(p.parentId), deviceKey: field(p.deviceKey), content: field(p.content) })
    .then(data)
    .catch(throwCatch)
export const deleteNode = (id: number) => BaseAxios.delete(`/nodes/${id}`).then(() => undefined).catch(throwCatch)
// 노드(폴더면 하위 전체)를 parentId 아래에 복사(null = 내 루트)
export const copyNode = (id: number, parentId: number | null) => BaseAxios.post<{ nodes: NodeResponse[] }>(`/nodes/${id}/copy`, { parentId }).then((r) => r.data.nodes).catch(throwCatch)
// ids를 형제 after 바로 뒤로(null = 맨 앞), parentId null = 내 루트
export const orderNodes = (parentId: number | null, ids: readonly number[], after: number | null) =>
  BaseAxios.post('/nodes/order', { parentId, ids, after }).then(() => undefined).catch(throwCatch)
// 경로 입력 후보(REF-path-input.md). baseId 0 = 기본 목록, max 생략 = names 끝 폴더만 찾기(Enter)
export const suggestNodes = (body: { baseId: number; names: string[]; prefix?: string; max?: number }) =>
  BaseAxios.post<NodeSuggestResponse>('/nodes/suggest', body).then(data).catch(throwCatch)
// id 0 = 루트 목록. deep = 하위 전체
export const listRuns = (folderId: number, deep = false) =>
  BaseAxios.get<RunResponse[]>(`/nodes/${folderId}/runs`, { params: deep ? { deep: 1 } : undefined }).then(data).catch(throwCatch)

// ===== react-query =====

export const NODE_KEY = {
  all: ['NODE'] as const,
  list: (parentId: number | null) => ['NODE', 'LIST', parentId] as const,
  detail: (id: number) => ['NODE', 'DETAIL', id] as const,
  path: (id: number | null) => ['NODE', 'PATH', id] as const,
  runs: ['NODE', 'RUNS'] as const,
}

const PATH_DEPTH_MAX = 64 // parentId 사이클 방어

// 루트부터 id까지(경로 API가 없어 getNode를 부모 따라 반복, 조상은 DETAIL 캐시를 같이 씀). 볼 수 없는 부모에서 멈춤
export async function fetchNodePath(qc: QueryClient, id: number) {
  const path: NodeResponse[] = []
  let cur: number | null = id
  while (cur !== null && path.length < PATH_DEPTH_MAX) {
    const nid: number = cur
    const node: NodeResponse = await qc.fetchQuery({ queryKey: NODE_KEY.detail(nid), queryFn: () => getNode(nid) })
    path.unshift(node)
    cur = node.parentVisible === false ? null : node.parentId
  }
  return path
}

// 404 = 볼 수 없음(지워짐·구역 밖) — 다시 시도하지 않고 바로 알림
const retry404 = (n: number, e: unknown) => (e as CatchErrorResponse)?.status !== 404 && n < 2

// queryFn은 키에서 값을 읽는다 — 같은 키 쿼리는 마지막 observer의 queryFn을 기억하므로 바깥 값을 읽으면 엉뚱한 폴더를 가져온다(Vue에서 겪음)
export const useListChildren = (parentId: number | null, enabled = true) =>
  useQuery({ enabled, queryKey: NODE_KEY.list(parentId), queryFn: ({ queryKey }) => listChildren(queryKey[2] ?? undefined), retry: retry404 })

export const useGetNode = (id: number | null) =>
  useQuery({ enabled: id !== null, queryKey: NODE_KEY.detail(id ?? 0), queryFn: ({ queryKey }) => getNode(queryKey[2]), retry: retry404 })

// 경로 줄(루트 -> id). id null(루트 목록) = 빈 배열
export const useNodePath = (id: number | null) =>
  useQuery({ queryKey: NODE_KEY.path(id), queryFn: ({ queryKey }) => (queryKey[2] === null ? [] : fetchNodePath(queryClient, queryKey[2])), retry: retry404 })

// 폴더(null = 루트 목록) 직접 자식 스크립트의 process. 다시 읽기 = nodeSignals(실행·종료·카드 바뀜)
export const useNodeRuns = (folderId: number | null, enabled = true) =>
  useQuery({ enabled, queryKey: [...NODE_KEY.runs, folderId] as const, queryFn: ({ queryKey }) => listRuns(queryKey[2] ?? 0) })

// ===== 무효화(다른 곳에서 바뀜·내가 바꿈) =====

// 부모 목록 + 그 노드를 담은 목록 전부 + 그 노드 + 경로 전부(조상 이름이 바뀌면 자손 경로도 바뀜)
export function invalidateNode(node: { id: number; parentId: number | null }) {
  void queryClient.invalidateQueries({
    queryKey: ['NODE', 'LIST'],
    predicate: (q) => q.queryKey[2] === node.parentId || (q.state.data as NodeResponse[] | undefined)?.some((n) => n.id === node.id) === true,
  })
  void queryClient.invalidateQueries({ queryKey: NODE_KEY.detail(node.id), exact: true })
  void queryClient.invalidateQueries({ queryKey: ['NODE', 'PATH'] })
}

// 여러 개를 옮기거나 복사한 뒤: 목록·경로 전부
export const invalidateNodeLists = () => {
  void queryClient.invalidateQueries({ queryKey: ['NODE', 'LIST'] })
  void queryClient.invalidateQueries({ queryKey: ['NODE', 'PATH'] })
}

export const invalidateRuns = () => void queryClient.invalidateQueries({ queryKey: NODE_KEY.runs })

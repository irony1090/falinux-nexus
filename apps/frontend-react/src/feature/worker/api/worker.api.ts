import type { AxiosResponse } from 'axios'
import { BaseAxios, throwCatch } from '@/common/api/api.util'

// 백엔드: apps/core/cmd/supervisor/router/workerApi.go(group "/workers")·workerDir.go·workerFile.go·workerMove.go·adopt.go·videoPos.go. Vue feature/worker/api/worker.api.ts를 옮김
// 인가는 서버가 폴더 id + 카드로 판정(S3, requireDeviceAccess) — 프론트는 옛 모양(인스턴스 키·folderId·path) 그대로 보냄

export interface WorkerResponse {
  mainKey: string
  subKey: string
  instanceKey: string // main#sub = 실행의 authKey
  os: string // linux | windows ...
  label?: string // 인스턴스 라벨(명부 응답에만)
}

export interface WorkerInstanceResponse extends WorkerResponse {
  online: boolean
  firstSeen: number // unix 초
  lastSeen: number
}

// main_key 하나의 명부 요약
export interface WorkerDevice {
  mainKey: string
  online: number
  instances: WorkerInstanceResponse[] // 접속 중 먼저, 그다음 최근 접속 순
}

export type DirKind = 'dir' | 'file' | 'link' | 'other'
export interface DirEntry {
  name: string
  path: string // worker가 이은 전체 경로
  kind: DirKind
  size: number
  modTime: number // unix 초
  exec?: boolean
  linkTarget?: string // 링크에 적힌 원문
  targetPath?: string // 링크 원본 절대 경로(끊긴 링크면 없음)
  targetDir?: boolean
}
export type DirCrumb = { name: string; path: string } // path "" = 최상위(Windows 드라이브 목록)
export interface DirListResponse {
  path: string
  parent: string | null // null = 위가 없음
  crumbs: DirCrumb[]
  cursor: string
  total: number
  offset: number
  entries: DirEntry[]
}
export type DirSuggestResponse = { dir: string; items: DirCrumb[]; more?: boolean }

// 미등록 process = 이 supervisor DB에 기록이 없는데 worker에서 살아 있는 것(REF-supervisor-move.md 주소-4)
export interface UnregisteredProcess {
  uid: string
  kind: 'EXEC' | 'EDIT'
  label: string
  cmd: string
  cwd: string
  pid: number
  startedAt: number // unix 초, 0 = 모름
}

const data = <T,>(r: AxiosResponse<T>): T => r.data

export const splitInstance = (instance: string) => {
  const i = instance.lastIndexOf('#')
  return { mainKey: instance.slice(0, i), subKey: instance.slice(i + 1) }
}
export const workerPath = (instance: string) => {
  const { mainKey, subKey } = splitInstance(instance)
  return `/workers/${encodeURIComponent(mainKey)}/${encodeURIComponent(subKey)}`
}

// 접속 중만(실행 대상). nodeId = 그 스크립트(또는 폴더)에 적용되는 장비의 인스턴스만, 장비가 없으면 404
export const listWorkers = (nodeId?: number) => BaseAxios.get<WorkerResponse[]>('/workers', { params: { nodeId } }).then(data).catch(throwCatch)
// 명부(끊긴 것 포함)
export const listWorkerInstances = (mainKey?: string) => BaseAxios.get<WorkerInstanceResponse[]>('/workers/instances', { params: { mainKey } }).then(data).catch(throwCatch)

// 첫 페이지 = path / 다음 = cursor + offset. 410 = 보관 목록 만료(처음부터 다시)
export const listWorkerDir = (instance: string, folderId: number, q: { path?: string; cursor?: string; offset?: number }) =>
  BaseAxios.get<DirListResponse>(`${workerPath(instance)}/dir`, { params: { folderId, ...q } }).then(data).catch(throwCatch)
// 폴더만. max 생략 = dir가 폴더인지만(정리된 경로를 돌려줌). 옛 worker = 502
export const suggestWorkerDir = (instance: string, folderId: number, q: { dir: string; prefix?: string; max?: number }) =>
  BaseAxios.get<DirSuggestResponse>(`${workerPath(instance)}/dir/suggest`, { params: { folderId, ...q } }).then(data).catch(throwCatch)

// <img>·<video> src에 그대로(쿠키 세션). 끊겨 있으면 이미지는 서버의 마지막 사본, 영상은 409
export const viewFileUrl = (instance: string, folderId: number, path: string) =>
  `${BaseAxios.defaults.baseURL}${workerPath(instance)}/file?folderId=${folderId}&path=${encodeURIComponent(path)}`
// 앞 8KB에 NUL이 있으면 바이너리. 화면 표시 실패의 원인 확인에도 씀
export const probeWorkerFile = (instance: string, folderId: number, path: string) =>
  BaseAxios.get<{ binary: boolean }>(`${workerPath(instance)}/file/probe`, { params: { folderId, path } }).then(data).catch(throwCatch)

export const listUnregistered = (instance: string, folderId: number) =>
  BaseAxios.get<UnregisteredProcess[]>(`${workerPath(instance)}/unregistered`, { params: { folderId } }).then(data).catch(throwCatch)
export const killUnregistered = (instance: string, folderId: number, uid: string, force: boolean) =>
  BaseAxios.post(`${workerPath(instance)}/unregistered/${encodeURIComponent(uid)}/kill`, { folderId, force }).then(() => undefined).catch(throwCatch)

// 영상 이어보기 위치(S1(이어보기)) — 키 = 파일, 계정마다. 그 파일의 영상 카드가 내게 안 보이면 서버가 저장 안 함(204)
const VIDEO_POS = '/viewers/video/position'
export const getVideoPosition = (instance: string, path: string) =>
  BaseAxios.get<{ pos: number | null }>(VIDEO_POS, { params: { instance, path } }).then(data).catch(throwCatch)
// keepalive = 창을 닫는 중에도 보냄(axios는 지원 안 해 fetch)
export const saveVideoPosition = (instance: string, path: string, pos: number, keepalive = false): Promise<unknown> => {
  const body = { instance, path, pos }
  if (!keepalive) return BaseAxios.put(VIDEO_POS, body).catch(throwCatch)
  return fetch(`${BaseAxios.defaults.baseURL}${VIDEO_POS}`, {
    method: 'PUT',
    keepalive: true,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

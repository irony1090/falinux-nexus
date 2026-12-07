import type { AxiosResponse } from 'axios'
import { BaseAxios, throwCatch } from '@/common/api/api.util'
import { splitInstance, workerPath, type DirEntry } from './worker.api'

// 백엔드: apps/core/cmd/supervisor/router/upload.go·transferList.go·download.go·copy.go — REF-transfer-ext.md, REF-transfer-down.md
// 서버 칸 이름 tileId(옛 타일) = 이제 시작한(받는) 카드 id를 글자로 넣음(Q27(카드 막대 범위))

export type TransferKind = 'upload' | 'download' | 'copy'
export type TransferPhase = 'upload' | 'send' | 'download' // 브라우저 -> supervisor / supervisor -> worker / worker -> 브라우저
export type TransferState = 'running' | 'done' | 'failed' | 'aborted'

export interface TransferInfo {
  id: string
  kind: TransferKind
  tileId?: string // 카드 id(글자)
  instanceKey: string // 받는 장비(내려받기 = 보내는 장비)
  dir: string // 받을 폴더(내려받기 = 내려받는 폴더)
  name: string
  size: number // -1 = 모름(zip)
  done: number // 지금 단계에서 옮긴 바이트
  fromKey?: string
  fromPath?: string
  phase: TransferPhase
  state: TransferState
  code?: string // exists | is_dir | no_parent | bad_path ...
  reason?: string
  startedAt: number // unix ms
}

// 앞단 nginx client_max_body_size 기본 1MB 아래(Q30(조각 업로드))
export const UPLOAD_CHUNK = 512 * 1024

const data = <T,>(r: AxiosResponse<T>): T => r.data

// 이미 있는 이름만(Q28(여러 파일 겹침))
export const dirExists = (instance: string, folderId: number, path: string, names: string[]) =>
  BaseAxios.post<DirEntry[]>(`${workerPath(instance)}/dir/exists`, { folderId, path, names }).then(data).catch(throwCatch)

export type UploadStart = { folderId: number; path: string; name: string; size: number; overwrite: boolean; tileId: string }
export const startUpload = (instance: string, body: UploadStart) => BaseAxios.post<TransferInfo>(`${workerPath(instance)}/uploads`, body).then(data).catch(throwCatch)
export const putUploadChunk = (id: string, offset: number, chunk: Blob, signal?: AbortSignal) =>
  BaseAxios.put<{ received: number }>(`/transfers/${encodeURIComponent(id)}/data`, chunk, { params: { offset }, signal, headers: { 'Content-Type': 'application/octet-stream' } })
    .then(data)
    .catch(throwCatch)
export const finishUpload = (id: string) => BaseAxios.post<TransferInfo>(`/transfers/${encodeURIComponent(id)}/finish`).then(data).catch(throwCatch)
export const abortTransfer = (id: string) => BaseAxios.delete(`/transfers/${encodeURIComponent(id)}`).then(() => undefined).catch(throwCatch)
export const listTransfers = () => BaseAxios.get<TransferInfo[]>('/transfers').then(data).catch(throwCatch)

// path가 있으면 그 파일 하나, 없으면 dir 안의 names를 zip으로(Q33(내려받기 범위))
export type DownloadStart = { folderId: number; dir: string; names: string[]; path?: string; tileId: string }
export const startDownload = (instance: string, body: DownloadStart) => BaseAxios.post<TransferInfo>(`${workerPath(instance)}/downloads`, body).then(data).catch(throwCatch)
// 브라우저 기본 다운로드가 받는 주소(한 번만, 쿠키 세션)
export const downloadUrl = (id: string) => `${BaseAxios.defaults.baseURL}/transfers/${encodeURIComponent(id)}/data`

// 장비 사이 = 파일 하나에 요청 하나(Q36(worker 간 폴더))
type DeviceRef = { folderId: number; mainKey: string; subKey: string }
export const deviceRef = (instance: string, folderId: number): DeviceRef => ({ folderId, ...splitInstance(instance) })
export type CopyStart = { from: DeviceRef & { path: string }; to: DeviceRef & { dir: string }; overwrite: boolean; tileId: string }
export const startCopy = (body: CopyStart) => BaseAxios.post<TransferInfo>('/transfers/copies', body).then(data).catch(throwCatch)

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { BaseAxios, getBaseURL, throwCatch, throwThen } from '@/common/api/api.util'
import { queryClient } from '@/common/api/queryClient'

// 백엔드: apps/core/cmd/supervisor/router/update.go · updateFiles.go · updateZip.go · updaterDeploy.go · updaterRun.go ("/admin/updates", vault REF-update-deploy.md)

export type BundleKind = 'build' | 'common'
export type FileScope = 'main' | 'sub'

export type ListParams = { q?: string; f?: string; page?: number; size?: number }
export type ListResponse<T> = { items: T[]; total: number; page: number; counts: Record<string, number> }

export type UpdDevice = {
  mainKey: string
  memo: string
  buildCount: number
  instanceCount: number
  lastBuildAt: number | null
  createdAt: number
  hasKey: boolean
  keyIssuedAt?: number | null
}

export type Updater = {
  subKey: string
  label: string
  memo: string
  os: string
  arch: string
  installDir: string
  installedVersion: string
  lastSeenAt: number | null
  online: boolean
  running: number | null
  deploying: number | null
  version: string
}

export type Bundle = {
  kind: BundleKind
  owner: string
  version: string
  note: string
  sha: string
  locked: boolean
  usedBy: number
  fileCount: number
  totalSize: number
  createdByName: string
  createdAt: number
  updatedAt: number
  lastDeployId: number // 0 = 배포 없음
}

export type UpdDeviceDetail = UpdDevice & { instances: Updater[]; builds: Bundle[] }
export type CommonGroup = { name: string; versions: Bundle[] }

export type UpdFile = { scope: FileScope; subKey: string; path: string; size: number; sha: string; text: boolean; mode: number; updatedAt: number }
export type UpdUse = { name: string; version: string; sha: string; locked: boolean; files: UpdFile[] }
export type UpdUser = { mainKey: string; version: string; locked: boolean }
// replace = 빌드 steps.json의 갈아치우기 폴더(단위-다(갈아치우기)), 없거나 오류면 []
export type BundleDetail = Bundle & { files: UpdFile[]; uses: UpdUse[]; users: UpdUser[]; lockable: boolean; replace: string[] }

export type Ref = { kind: BundleKind; owner: string; version: string }

const enc = encodeURIComponent
type Empty = Record<string, never>
const base = '/admin/updates'
export const bundlePath = (r: Ref) => `${base}/bundles/${r.kind}/${enc(r.owner)}/${enc(r.version)}`
export const refName = (r: Ref) => `${r.owner}/${r.version}`

// ---- 장비 루트 ----
export const listUpdDevices = (params: ListParams = {}) => BaseAxios.get(`${base}/devices`, { params }).then(throwThen<ListResponse<UpdDevice>>).catch(throwCatch)
export const getUpdDevice = (mainKey: string) => BaseAxios.get(`${base}/devices/${enc(mainKey)}`).then(throwThen<UpdDeviceDetail>).catch(throwCatch)
export type UpdKeyRes = { mainKey: string; apiKey: string }
// 만들 때 키 발급(응답에 원문) — 정-1(접속 인증)
export const createUpdDevice = (mainKey: string, memo = '') => BaseAxios.post(`${base}/devices`, { mainKey, memo }).then(throwThen<UpdKeyRes>).catch(throwCatch)
export const showUpdKey = (mainKey: string) => BaseAxios.get(`${base}/devices/${enc(mainKey)}/key`).then(throwThen<UpdKeyRes>).catch(throwCatch)
export const reissueUpdKey = (mainKey: string) => BaseAxios.post(`${base}/devices/${enc(mainKey)}/key`).then(throwThen<UpdKeyRes>).catch(throwCatch)
export const UPD_KEY_PREFIX = 'nxu_'

// ---- 인스턴스 ----
// targetDir = 설치 경로(정-5) — updater가 접속 중이고 실행 중이 아닐 때만, updater가 설정 파일을 고쳐 씀
export const patchInstance = (mainKey: string, subKey: string, body: { label?: string; memo?: string; targetDir?: string }) =>
  BaseAxios.patch(`${base}/devices/${enc(mainKey)}/instances/${enc(subKey)}`, body, { timeout: 15_000 }).then(throwThen<Empty>).catch(throwCatch)
export const deleteInstance = (mainKey: string, subKey: string) => BaseAxios.delete(`${base}/devices/${enc(mainKey)}/instances/${enc(subKey)}`).then(throwThen<Empty>).catch(throwCatch)

// updater.json 원문 — supervisor 주소 = 이 화면의 API 주소(/api 앞, http -> ws)
export const updaterConfigText = (mainKey: string, apiKey: string, targetDir = '') =>
  JSON.stringify({ supervisor: getBaseURL().replace(/\/api$/, '').replace(/^http/, 'ws'), mainKey, apiKey, targetDir }, null, 2)
export const patchUpdDevice = (mainKey: string, memo: string) => BaseAxios.patch(`${base}/devices/${enc(mainKey)}`, { memo }).then(throwThen<Empty>).catch(throwCatch)
export const deleteUpdDevice = (mainKey: string) => BaseAxios.delete(`${base}/devices/${enc(mainKey)}`).then(throwThen<Empty>).catch(throwCatch)
export const listCommons = (params: ListParams = {}) => BaseAxios.get(`${base}/commons`, { params }).then(throwThen<ListResponse<CommonGroup>>).catch(throwCatch)

// ---- 번들 ----
// from = 복사할 번들(같은 종류). 없으면 빈 번들
export const createBundle = (kind: BundleKind, owner: string, version: string, note = '', from?: { owner: string; version: string }) =>
  BaseAxios.post(`${base}/bundles/${kind}/${enc(owner)}`, { version, note, from }).then(throwThen<{ version: string }>).catch(throwCatch)
export const getBundle = (r: Ref) => BaseAxios.get(bundlePath(r)).then(throwThen<BundleDetail>).catch(throwCatch)
export const patchBundle = (r: Ref, note: string) => BaseAxios.patch(bundlePath(r), { note }).then(throwThen<Empty>).catch(throwCatch)
export const deleteBundle = (r: Ref) => BaseAxios.delete(bundlePath(r)).then(throwThen<Empty>).catch(throwCatch)

// ---- 파일 ----
export type CodeIssue = { line: number; col?: number; level: 'error' | 'warn'; msg: string }
export type IssuesResult = { issues: CodeIssue[]; file?: UpdFile }
export type SaveError = { message?: string; status?: number; issues?: CodeIssue[] }

// 422 = steps.json 검증 오류(저장 안 됨) — 줄 목록을 그대로 돌려준다
const withIssues = <T>(p: Promise<{ data: T }>) =>
  p.then((r) => r.data).catch((e) => {
    const res = e?.response
    if (res?.status === 422 && res.data?.issues) throw { message: '검증 오류가 있어 저장하지 않았습니다', status: 422, issues: res.data.issues } as SaveError
    return throwCatch(e) as never
  })

export const readText = (r: Ref, path: string, scope: FileScope = 'main', sub = '') =>
  BaseAxios.get(`${bundlePath(r)}/file`, { params: { path, scope, sub }, responseType: 'text', transformResponse: (x) => x }).then(throwThen<string>).catch(throwCatch)
export const saveText = (r: Ref, path: string, content: string, create = false) => withIssues<IssuesResult>(BaseAxios.put(`${bundlePath(r)}/text`, { path, content, create }))
// 폴더 행 토글 — 서버가 steps.json의 replace 자리만 고쳐 저장(없으면 404)
export const setReplace = (r: Ref, replace: string[]) => withIssues<IssuesResult>(BaseAxios.put(`${bundlePath(r)}/replace`, { replace }))
export const checkSteps = (r: Ref, content: string) => BaseAxios.post(`${bundlePath(r)}/check`, { content }).then(throwThen<IssuesResult>).catch(throwCatch)
export const setMode = (r: Ref, path: string, mode: number) => BaseAxios.patch(`${bundlePath(r)}/mode`, { path, mode }).then(throwThen<{ mode: number }>).catch(throwCatch)
export const modeText = (m: number) => m.toString(8).padStart(3, '0')
export const deleteFile = (r: Ref, path: string) => BaseAxios.delete(`${bundlePath(r)}/file`, { params: { path } }).then(throwThen<Empty>).catch(throwCatch)

// 받기 주소(쿠키로 인가) — a[download]로 연다
export const fileUrl = (r: Ref, path: string) => `${BaseAxios.defaults.baseURL}${bundlePath(r)}/file?path=${enc(path)}&dl=1`
export const zipUrl = (r: Ref, merged: boolean) => `${BaseAxios.defaults.baseURL}${bundlePath(r)}/zip${merged ? '?merged=1' : ''}`
export const openDownload = (url: string) => {
  const a = document.createElement('a')
  a.href = url
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

// ---- 조각 업로드(512KB — 앞단 nginx 1MB 아래) ----
export const UPD_CHUNK = 512 * 1024
export const startUpload = (r: Ref, path: string, size: number, overwrite: boolean) =>
  BaseAxios.post(`${bundlePath(r)}/uploads`, { path, size, overwrite })
    .then((res) => res.data as { id: string })
    .catch((e) => {
      if (e?.response?.status === 409 && e.response.data?.exists) return { exists: true as const }
      return throwCatch(e) as never
    })
type ChunkResult = { received: number; done: boolean; file?: UpdFile; issues?: CodeIssue[] }
const putChunk = (id: string, offset: number, data: Blob) =>
  withIssues<ChunkResult>(BaseAxios.put(`${base}/uploads/${enc(id)}`, data, { params: { offset }, headers: { 'Content-Type': 'application/octet-stream' }, timeout: 60_000 }))
export const cancelUpload = (id: string) => BaseAxios.delete(`${base}/uploads/${enc(id)}`).catch(() => undefined)

// 파일 하나 올리기. exists = 같은 이름이 있어 확인이 필요함(overwrite로 다시 부른다)
export const uploadFile = async (r: Ref, path: string, file: File, overwrite: boolean, onProgress?: (done: number) => void): Promise<'exists' | ChunkResult> => {
  const st = await startUpload(r, path, file.size, overwrite)
  if ('exists' in st) return 'exists'
  let off = 0
  try {
    for (;;) {
      const res = await putChunk(st.id, off, file.slice(off, off + UPD_CHUNK))
      off = res.received
      onProgress?.(off)
      if (res.done) return res
    }
  } catch (e) {
    void cancelUpload(st.id)
    throw e
  }
}

// ---- 배포·Run·Log ----
export type RunResult = 'wait' | 'running' | 'ok' | 'fail' | 'timeout' | 'cancel' | 'skip'
export type DeployResult = 'running' | 'ok' | 'fail' | 'cancel'
export type StepList = 'deploy' | 'rollback'
export type UpdRun = {
  id: number; mainKey: string; subKey: string; version: string; list: StepList; stepId: string; kind: 'script' | 'builtin'
  result: RunResult; exitCode: number | null; startedAt: number; endedAt: number | null; log?: string; logEnd?: number
}
export type StepDef = { id: string; kind: 'script' | 'builtin'; name: string; manual: boolean; interactive: boolean; timeoutSec: number }
export type Deployment = {
  id: number; mainKey: string; subKey: string; version: string; sha: string
  result: DeployResult; rollbackResult: '' | DeployResult; autoRollback: boolean; msg: string
  startedByName: string; startedAt: number; endedAt: number | null
  build: boolean; buildSha: string; buildLocked: boolean; lockable: boolean
  online: boolean; busy: boolean; rollbackBlock: string // 되돌리기를 막는 이유(빈 값 = 가능)
  deploy: StepDef[]; rollback: StepDef[]; runs: UpdRun[]; manual: UpdRun[]
}
export type DeployItem = { subKey: string; deployId?: number; error?: string }
export type TermSize = { cols: number; rows: number }

export const deployBuild = (r: Ref, subKeys: string[], size?: TermSize) =>
  BaseAxios.post(`${bundlePath(r)}/deploy`, { subKeys, ...size }, { timeout: 30_000 }).then(throwThen<{ items: DeployItem[] }>).catch(throwCatch)
export const lockBuild = (r: Ref) => BaseAxios.post(`${bundlePath(r)}/lock`).then(throwThen<Empty>).catch(throwCatch)
export const getDeployment = (id: number) => BaseAxios.get(`${base}/deployments/${id}`).then(throwThen<Deployment>).catch(throwCatch)
export const rollbackDeployment = (id: number, size?: TermSize) =>
  BaseAxios.post(`${base}/deployments/${id}/rollback`, { ...size }, { timeout: 30_000 }).then(throwThen<{ deployId: number }>).catch(throwCatch)
export const cancelDeployment = (id: number) => BaseAxios.post(`${base}/deployments/${id}/cancel`).then(throwThen<Empty>).catch(throwCatch)
// 단계 하나 개별 실행 — 배포 문맥(deployId = d<id>)이면 그 배포의 백업을 쓴다(잠금 판정엔 안 들어감)
export const startStepRun = (mainKey: string, subKey: string, body: { version: string; list: StepList; stepId: string; deployId?: string; cols?: number; rows?: number }) =>
  BaseAxios.post(`${base}/devices/${enc(mainKey)}/instances/${enc(subKey)}/runs`, body, { timeout: 30_000 }).then(throwThen<{ runId: number }>).catch(throwCatch)
export const getRun = (id: number) => BaseAxios.get(`${base}/runs/${id}`).then(throwThen<UpdRun>).catch(throwCatch)
export const runInput = (id: number, data: string) => BaseAxios.post(`${base}/runs/${id}/input`, { data }).then(throwThen<Empty>).catch(throwCatch)
export const cancelRun = (id: number) => BaseAxios.post(`${base}/runs/${id}/cancel`).then(throwThen<Empty>).catch(throwCatch)
// 시험 카드 — 단계 정의 + 그 인스턴스의 시험 기록(배포 밖 단독 실행, 시험-1(서버 조회))
export type Trial = { deploy: StepDef[]; rollback: StepDef[]; stepsIssue: string; runs: UpdRun[] }
export const getTrial = (r: Ref, sub: string) => BaseAxios.get(`${bundlePath(r)}/trial`, { params: sub ? { sub } : {} }).then(throwThen<Trial>).catch(throwCatch)

// ---- 조회 훅 ----
export const invalidateUpdates = () => queryClient.invalidateQueries({ queryKey: ['UPDATES'] })

const POLL_MS = 60_000 // 평소엔 UPD:CHANGE 알림으로 다시 조회(useUpdWatch), 폴링은 안전망
const retry = (n: number, e: unknown) => (e as { status?: number })?.status !== 404 && n < 2

export const useUpdDevices = (params: ListParams) =>
  useQuery({ queryKey: ['UPDATES', 'DEVICES', params], queryFn: () => listUpdDevices(params), placeholderData: keepPreviousData })
export const useCommons = (params: ListParams) =>
  useQuery({ queryKey: ['UPDATES', 'COMMONS', params], queryFn: () => listCommons(params), placeholderData: keepPreviousData })
export const useUpdDevice = (mainKey: string, enabled = true) =>
  useQuery({ queryKey: ['UPDATES', 'DEVICE', mainKey], queryFn: () => getUpdDevice(mainKey), retry, refetchInterval: POLL_MS, enabled })
export const useDeployment = (id: number, enabled = true) =>
  useQuery({ queryKey: ['UPDATES', 'DEPLOY', id], queryFn: () => getDeployment(id), retry, refetchInterval: POLL_MS, enabled })
export const useTrial = (r: Ref, sub: string) => useQuery({ queryKey: ['UPDATES', 'TRIAL', r.owner, r.version, sub], queryFn: () => getTrial(r, sub), retry })
export const useBundle = (r: Ref) => useQuery({ queryKey: ['UPDATES', 'BUNDLE', r.kind, r.owner, r.version], queryFn: () => getBundle(r), retry })

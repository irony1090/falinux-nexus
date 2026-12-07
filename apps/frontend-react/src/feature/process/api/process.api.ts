import type { AxiosResponse } from 'axios'
import { BaseAxios, throwCatch } from '@/common/api/api.util'
import type { Card } from '@/feature/desk/api/desk.api'

// 백엔드: apps/core/cmd/supervisor/router/processApi.go(group "/processes")·processDto.go·procCard.go — 약속 = vault REF-react-rework-s2.md·-f3.md
// 시각 값은 unix 초(서버 그대로)

export type ProcessType = 'EXEC' | 'EDIT'
export type ProcessStatus = 'PENDING' | 'PROCESS' | 'COMPLETED' | 'FAILED' | 'DROPPED'

export interface ProcessResponse {
  uid: string
  type: ProcessType
  nodeId: number | null // null = 장비 파일 실행
  deviceKey: string
  cmd: string
  args: string[]
  env: string[]
  cwd: string
  rows: number
  cols: number
  status: ProcessStatus
  pid: number | null
  exitCode: number | null
  createdAt: number
  startedAt: number | null
  finishedAt: number | null
  updatedAt: number | null
  terminating?: boolean // 종료 요청됨 — 상태 값은 그대로 PENDING/PROCESS(KP2(상태 표현))
  forced?: boolean // 강제 종료(SIGKILL)까지 요청됨
  // 아래는 요청 탭·계정 기준이라 REST 응답에만 있고 소켓 PROCESS:UPDATE에는 없음
  sizeOwner?: boolean
  permission?: number
  ownerNickname?: string
  startedBy?: string
  startedByMe?: boolean
  nodeName?: string // 스크립트 실행의 노드 이름(노드를 못 읽는 방문자도 받음)
}

// 터미널 카드 자리: 실행한 카드가 있는 탁자와 그 카드. 없으면 기본 탁자·모아 보기 카드 주변
export interface ExecPlace {
  hash?: string
  parentId?: number
  at?: { x: number; y: number }
  view?: { x: number; y: number } // OpenCardRequest.view와 같음
}

export interface ExecResponse {
  process: ProcessResponse
  card: Card
}

export interface ProcessSnapshot {
  data: string // base64(최근 출력)
  off: number // data 끝의 누적 바이트. off > data 길이면 앞이 밀려남
  alt: boolean
  redraw: boolean // 서버가 전체 화면 다시 그리기를 시킴(그 출력은 off 뒤 DATA로 옴)
  cols: number
  rows: number
}

const data = <T>(r: AxiosResponse<T>): T => r.data
const workerPath = (instance: string) => {
  const i = instance.lastIndexOf('#')
  return `/workers/${encodeURIComponent(instance.slice(0, i))}/${encodeURIComponent(instance.slice(i + 1))}`
}

// 내가 볼 수 있는 살아 있는 process. sizeOwner는 요청 탭 기준
export const listProcesses = () => BaseAxios.get<ProcessResponse[]>('/processes').then(data).catch(throwCatch)

// 요청한 uid만, 상태 무관(끝난 것 포함). 볼 수 없는·없는 uid는 빠짐. 반복 형식(uids=a&uids=b)으로 보냄
export const lookupProcesses = (uids: string[]) =>
  BaseAxios.get<ProcessResponse[]>('/processes/lookup', { params: { uids }, paramsSerializer: { indexes: null } }).then(data).catch(throwCatch)

// 노드 실행. authKey = worker 인스턴스 키(main#sub). 요청 탭이 크기 주인이 됨
// presetIds = 넣을 환경 변수 프리셋(없음 = 기본 프리셋, 빈 배열 = 없이) — vault REF-user-env.md
export const execProcess = (body: { nodeId: number; authKey: string; type?: ProcessType; place?: ExecPlace; presetIds?: number[] }) =>
  BaseAxios.post<ExecResponse>('/processes/exec', body).then(data).catch(throwCatch)

// 장비 디렉토리 파일 실행. cmd = 파일 전체 경로 또는 셸·편집 토큰, cwd = 보고 있던 폴더
export const execWorkerFile = (instance: string, body: { folderId: number; cmd: string; cwd: string; args?: string[]; place?: ExecPlace; presetIds?: number[] }) =>
  BaseAxios.post<ExecResponse>(`${workerPath(instance)}/exec`, body).then(data).catch(throwCatch)

// 미등록 process 가져오기
export const adoptUnregistered = (instance: string, uid: string, body: { folderId: number; place?: ExecPlace }) =>
  BaseAxios.post<ExecResponse>(`${workerPath(instance)}/unregistered/${encodeURIComponent(uid)}/adopt`, body).then(data).catch(throwCatch)

// 종료 요청(force = SIGKILL). 장비가 끊겨 있으면 기록해 두고 재접속 때 전달
export const killProcess = (uid: string, force = false) => BaseAxios.post<ProcessResponse>(`/processes/kill/${uid}`, { force }).then(data).catch(throwCatch)

// PTY 크기 변경. 크기 주인 탭이 아니면 403
export const resizeProcess = (uid: string, body: { rows: number; cols: number }) =>
  BaseAxios.post<ProcessResponse>(`/processes/resize/${uid}`, body).then(data).catch(throwCatch)

// 크기 주인을 이 탭으로. 결과는 PROCESS:SIZE_OWNER 이벤트로 옴
export const takeSizeOwner = (uid: string) => BaseAxios.post(`/processes/size-owner/${uid}`).then(data).catch(throwCatch)

// 화면 복원 스냅샷. 실행 중만 — 끝났거나 서버 재시작으로 버퍼가 없으면 404
export const getProcessSnapshot = (uid: string) => BaseAxios.get<ProcessSnapshot>(`/processes/snapshot/${uid}`).then(data).catch(throwCatch)

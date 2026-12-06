import type { CatchErrorResponse } from '@/common/api/api.util'
import { alertDialog } from '@/common/dialog/dialog'
import { createStore, type ReadStore } from '@/common/util/store'
import { adoptUnregistered, execProcess, execWorkerFile, type ExecPlace, type ExecResponse, type ProcessType } from '@/feature/process/api/process.api'
import { registerExec } from '@/feature/process/store/term.store'
import { listWorkerInstances, listWorkers, type WorkerInstanceResponse, type WorkerResponse } from '@/feature/worker/api/worker.api'
import { pickPresets } from '@/feature/env/presetPick'
import { folderIdOf, goCard as apiGoCard, type Card, type GoCardRequest, type OpenCardRequest } from './api/desk.api'
import { deskViewCenter } from './drag/cellDrag'
import { applyCard, deskStore, openCard } from './store/desk.store'

// 카드 몸통이 같이 쓰는 동작(F4-1(공용 바탕), vault REF-react-rework-f4.md): 새 카드 열기 · 실행 -> 터미널 카드 · 열린 카드로 가기 · 카드별 진행 표시

// ===== 열린 카드로 가기(Table이 받아 고르고 화면 밖이면 카메라를 옮김, 결정-E) =====
const reveal = createStore<{ id: number; seq: number } | null>(null)
export const revealStore: ReadStore<{ id: number; seq: number } | null> = reveal
let revealSeq = 0
export const revealCard = (id: number) => reveal.set({ id, seq: ++revealSeq })

// ===== 카드별 요청 중(몸통 위 진행 막대) =====
const busy = createStore<ReadonlySet<number>>(new Set())
export const busyStore: ReadStore<ReadonlySet<number>> = busy
const setBusy = (id: number, on: boolean) => {
  const next = new Set(busy.get())
  if (on) next.add(id)
  else next.delete(id)
  busy.set(next)
}

const errText = (e: unknown) => (e as CatchErrorResponse)?.message || '요청에 실패했습니다'

// 카드 하나에 걸린 요청: 진행 표시 + 실패 알림. 실패하면 undefined
export async function runOn<T>(cardId: number, job: () => Promise<T>): Promise<T | undefined> {
  setBusy(cardId, true)
  try {
    return await job()
  } catch (e) {
    void alertDialog(errText(e))
  } finally {
    setBusy(cardId, false)
  }
}

// ===== 카드 안 이동(폴더 = nodeId·root, 장비 = path, 둘 다 = 뒤로·앞으로) — 서버 카드 JSON이 원본, 응답으로 반영 =====
export async function goIn(card: Card, body: GoCardRequest) {
  const c = await runOn(card.id, () => apiGoCard(card.id, body))
  if (c) applyCard(c)
  return c
}

// ===== 새 카드 열기 =====

// 부모 카드 옆에 새 카드(자리는 서버 — 화면 가운데 쪽부터, 이음선은 parentId). 이미지·영상은 같은 탁자에 같은 파일 카드가 있으면 그리로(F4-Q3(같은 파일 카드))
export async function openFrom(parent: Card, req: Omit<OpenCardRequest, 'parentId'>) {
  if (req.kind === 'image' || req.kind === 'video') {
    const same = [...deskStore.get().cards.values()].find((c) => c.kind === req.kind && c.instance === req.instance && c.path === req.path)
    if (same) {
      revealCard(same.id)
      return same
    }
  }
  const c = await runOn(parent.id, async () => {
    const r = await openCard({ ...req, parentId: parent.id, view: deskViewCenter() })
    if (!r) throw { message: '카드를 열지 못했습니다' }
    return r
  })
  if (c) revealCard(c.id)
  return c
}

// ===== 실행 -> 터미널 카드(S2 "실행 -> 카드") =====

// place = 지금 탁자 + 실행한 카드. 응답의 process를 터미널 스토어에 먼저 등록하고(그 전에 온 출력은 보관함에서) 카드를 반영
async function execFrom(card: Card, run: (place: ExecPlace) => Promise<ExecResponse>) {
  const hash = deskStore.get().hash ?? undefined
  const r = await runOn(card.id, () => run({ hash, parentId: card.id, view: deskViewCenter() }))
  if (!r) return
  registerExec(hash, r.process)
  applyCard(r.card)
  revealCard(r.card.id)
  return r
}

// ===== 인스턴스 고르기(접속 0개 = 안내 / 1개 = 바로 / 여럿 = 고르기 창, Vue nodeOps.exec와 같음) =====

export interface PickReq {
  title: string
  workers: WorkerResponse[]
  offline: WorkerInstanceResponse[] // 명부에 있지만 지금 끊긴 것(흐리게만)
  resolve(instanceKey: string | null): void
}
const pick = createStore<PickReq | null>(null)
export const pickStore: ReadStore<PickReq | null> = pick
export function answerPick(key: string | null) {
  const cur = pick.get()
  if (!cur) return
  pick.set(null)
  cur.resolve(key)
}

// nodeId(스크립트 또는 폴더)에 적용되는 장비의 접속 인스턴스 중 하나. 취소·없음 = null
async function chooseInstance(card: Card, nodeId: number, title: string, none: string): Promise<string | null> {
  const workers = await runOn(card.id, () => listWorkers(nodeId))
  if (!workers) return null
  if (!workers.length) {
    void alertDialog(none, { title, tone: 'warning' })
    return null
  }
  if (workers.length === 1) return workers[0]!.instanceKey
  const live = new Set(workers.map((w) => w.instanceKey))
  const roster = await listWorkerInstances(workers[0]!.mainKey).catch(() => [] as WorkerInstanceResponse[])
  pick.get()?.resolve(null)
  return new Promise((resolve) => pick.set({ title, workers, offline: roster.filter((i) => !live.has(i.instanceKey)), resolve }))
}

const typeLabel = (type: ProcessType) => (type === 'EDIT' ? 'vi로 편집' : '실행')

// 폴더 카드: 스크립트 실행·vi 편집
export async function execScript(card: Card, node: { id: number; name: string }, type: ProcessType = 'EXEC') {
  const title = `${typeLabel(type)}할 장비: ${node.name}`
  const key = await chooseInstance(card, node.id, title, `이 스크립트를 ${typeLabel(type)}할 장비가 접속해 있지 않습니다.`)
  if (key) return execFrom(card, (place) => execProcess({ nodeId: node.id, authKey: key, type, place }))
}

// 폴더 카드: 프리셋 골라 실행(E7(메뉴 위치)) — 장비를 먼저 고르고 프리셋 창, 취소면 안 함
export async function execScriptPreset(card: Card, node: { id: number; name: string }) {
  const key = await chooseInstance(card, node.id, `실행할 장비: ${node.name}`, '이 스크립트를 실행할 장비가 접속해 있지 않습니다.')
  if (!key) return
  const presetIds = await pickPresets(node.name, key)
  if (presetIds) return execFrom(card, (place) => execProcess({ nodeId: node.id, authKey: key, type: 'EXEC', place, presetIds }))
}

// 폴더 카드: 그 폴더(장비가 지정되거나 상속된)의 장비 디렉토리 카드를 엶
export async function openDeviceDir(card: Card, folder: { id: number; name: string }) {
  const key = await chooseInstance(card, folder.id, `장비 디렉토리 열기: ${folder.name}`, '이 폴더의 장비가 접속해 있지 않습니다.')
  if (key) return openFrom(card, { kind: 'device', nodeId: folder.id, instance: key, path: '' })
}

// 모아 보기 카드 `내 장비` 탭: 내 장비의 디렉토리 카드를 폴더 없이 엶(nodeId 없음 = 주인 전용, REF-root-devices.md).
// 접속 중 인스턴스 1개 = 바로, 여럿 = 고르기 창. 이미 연 카드가 있으면 그 카드로
export async function openOwnDeviceDir(card: Card, d: { mainKey: string; instances: WorkerInstanceResponse[] }): Promise<unknown> {
  const workers = d.instances.filter((i) => i.online)
  if (!workers.length) return
  let key: string | null = workers[0]!.instanceKey
  if (workers.length > 1) {
    pick.get()?.resolve(null)
    key = await new Promise((resolve) => pick.set({ title: `장비 디렉토리 열기: ${d.mainKey}`, workers, offline: d.instances.filter((i) => !i.online), resolve }))
  }
  if (!key) return
  // 이 모아 보기 카드에서 그 instance로 이미 연 카드가 있으면 그 카드로(장비 상세 카드와 같음)
  const same = [...deskStore.get().cards.values()].find((c) => c.kind === 'device' && c.nodeId === null && c.instance === key && c.parentId === card.id)
  if (same) return revealCard(same.id)
  return openFrom(card, { kind: 'device', instance: key, path: '' })
}

// 장비 카드: 파일 실행·셸·편집기(cmd = 파일 경로 또는 셸·편집 토큰, cwd = 보고 있던 폴더)
export const SHELL_CMD = '{WORKER_SHELL}'
export const EDITOR_CMD = '{WORKER_EDITOR}'
export function execFile(card: Card, cmd: string, cwd: string, args?: string[], presetIds?: number[]) {
  if (!card.instance) return
  const instance = card.instance, folderId = folderIdOf(card)
  return execFrom(card, (place) => execWorkerFile(instance, { folderId, cmd, cwd, args, place, presetIds }))
}

// 장비 카드: 파일을 프리셋 골라 실행
export async function execFilePreset(card: Card, path: string, name: string, cwd: string) {
  if (!card.instance) return
  const presetIds = await pickPresets(name, card.instance)
  if (presetIds) return execFile(card, path, cwd, undefined, presetIds)
}

// 장비 카드: 미등록 process 가져오기(F4-Q6(장비 카드 메뉴)) — 장비 카드 옆에 터미널 카드
export function adoptProcess(card: Card, uid: string) {
  if (!card.instance) return
  const instance = card.instance, folderId = folderIdOf(card)
  return execFrom(card, (place) => adoptUnregistered(instance, uid, { folderId, place }))
}

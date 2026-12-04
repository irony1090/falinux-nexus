import type { SocketContext } from '@/common/socket/socket'
import { alertDialog, openDialog } from '@/common/dialog/dialog'
import { createStore, type ReadStore } from '@/common/util/store'
import { isGuest } from '@/feature/user/store/auth.store'
import {
  abortTransfer, deviceRef, dirExists, downloadUrl, finishUpload, listTransfers, putUploadChunk, startCopy, startDownload, startUpload, UPLOAD_CHUNK,
  type TransferInfo,
} from '../api/transfer.api'
import type { DirEntry } from '../api/worker.api'
import { isFileLike } from '../util/workerDir'

// 전송 목록(폴더-8(전송 상태)) — 서버 목록(메모리)을 TRANSFER:* 이벤트로 따라감. Vue worker/store/transfers.store.ts를 옮김(REF-transfer-ext.md)

const CHUNK_TRIES = 3 // 조각 하나를 네트워크 오류로 다시 보내는 횟수

// 장비 카드 하나가 지금 보는 폴더 — 올리기·내려받기·장비 사이 전송의 출발·도착. cardId = 진행 줄을 그릴 카드
export type DeviceSpot = { cardId: number; instance: string; folderId: number; dir: string }

export interface TransfersSnapshot {
  items: Readonly<Record<string, TransferInfo>>
  lastDone: { instanceKey: string; dir: string; at: number } | null // 끝난 전송의 받을 폴더 — 그 폴더를 보는 장비 카드가 다시 읽음
  spots: Readonly<Record<number, DeviceSpot>> // 탁자에 열린 장비 카드가 보는 폴더(올릴 수 있을 때만) — "다른 장비로 보내기" 받을 곳
  dragging: { src: DeviceSpot; entries: DirEntry[] } | null // 장비 카드 사이 끌어 놓기 중(dragover에서 dataTransfer를 못 읽어서)
}

const store = createStore<TransfersSnapshot>({ items: {}, lastDone: null, spots: {}, dragging: null })
export const transfersStore: ReadStore<TransfersSnapshot> = store
const patch = (p: Partial<TransfersSnapshot>) => store.set({ ...store.get(), ...p })

const uploading = new Map<string, AbortController>() // 이 탭이 조각을 올리는 중 — 중단하면 남은 조각을 안 보냄
// 내려받기를 받는 숨은 iframe — 끝나고 조금 뒤에 뺌(a 링크로 받으면 서버 오류 응답에 앱 화면이 넘어감)
const frames = new Map<string, HTMLIFrameElement>()

// 늦게 온 옛 이벤트·응답이 새 상태를 덮지 않게: 끝남 > 진행, 보내는 중 > 올리는 중, 같으면 많이 옮긴 쪽
const rank = (t: TransferInfo) => [t.state === 'running' ? 0 : 1, t.phase === 'upload' ? 0 : 1, t.done] as const
const newer = (a: TransferInfo, b: TransferInfo) => {
  const ra = rank(a), rb = rank(b)
  for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i]! > rb[i]!
  return true
}
const errMsg = (err: unknown) => (err as { message?: string })?.message || '알 수 없는 오류'

function put(t: TransferInfo) {
  const s = store.get()
  const old = s.items[t.id]
  if (old && !newer(t, old)) return
  const next: Partial<TransfersSnapshot> = { items: { ...s.items, [t.id]: t } }
  if (t.state === 'done' && old?.state !== 'done' && t.kind !== 'download') next.lastDone = { instanceKey: t.instanceKey, dir: t.dir, at: Date.now() }
  patch(next)
  const frame = frames.get(t.id)
  if (frame && t.state !== 'running') {
    frames.delete(t.id)
    setTimeout(() => frame.remove(), 30_000)
  }
}

async function load() {
  if (isGuest()) return // 손님은 전송을 못 함(보기까지) — GET /transfers = 회원만(초대-5(손님 경계 = 읽기만))
  try {
    const list = await listTransfers()
    patch({ items: Object.fromEntries(list.map((t) => [t.id, t])) })
  } catch (err) {
    console.log('[TRANSFERS] load', err)
  }
}

// 앱 시작 때 한 번
export function bindTransfers(s: SocketContext) {
  s.on<TransferInfo>('TRANSFER:UPDATE', (t) => t && put(t))
  s.on<{ id: string }>('TRANSFER:GONE', (ev) => {
    if (!ev) return
    const { [ev.id]: _, ...rest } = store.get().items
    patch({ items: rest })
  })
  s.status.subscribe(() => s.status.get() === 'CONNECTED' && void load()) // 끊긴 동안 놓친 변경
}

export const transferList = (s: TransfersSnapshot) => Object.values(s.items).sort((a, b) => a.startedAt - b.startedAt)
export const byCard = (s: TransfersSnapshot, cardId: number) => transferList(s).filter((t) => t.tileId === String(cardId))

type Choice = 'overwrite' | 'skip' | 'cancel'

// Q28(여러 파일 겹침): 한 창에 모아서. 같은 이름 폴더는 덮어쓸 수 없어 늘 뺌. verb = '올리' | '보내'
async function askConflict(files: string[], dirs: string[], verb: string): Promise<Choice> {
  const lines = [
    ...(files.length ? [`이미 있는 파일 ${files.length}개: ${files.join(', ')}`] : []),
    ...(dirs.length ? [`같은 이름의 폴더가 있어 ${verb}지 않음: ${dirs.join(', ')}`] : []),
  ]
  const k = await openDialog({
    tone: 'warning',
    title: '같은 이름',
    lines,
    buttons: files.length
      ? [{ key: 'cancel', text: '취소' }, { key: 'skip', text: '겹치는 것 건너뛰기' }, { key: 'overwrite', text: '모두 덮어쓰기', tone: 'primary', enter: true }]
      : [{ key: 'cancel', text: '취소' }, { key: 'skip', text: `나머지 ${verb}기`, tone: 'primary', enter: true }],
  })
  return (k as Choice | null) ?? 'cancel'
}

// 받을 폴더의 같은 이름 확인 -> 겹침 창. 보낼 이름과 덮어쓸지를 돌려줌(취소·실패 = undefined)
async function resolveNames(dst: DeviceSpot, names: string[], verb: string) {
  let found: DirEntry[]
  try {
    found = await dirExists(dst.instance, dst.folderId, dst.dir, names)
  } catch (err) {
    void alertDialog(`${verb}지 못했습니다: ${errMsg(err)}`)
    return
  }
  const dirs = new Set(found.filter((e) => e.kind === 'dir').map((e) => e.name))
  const same = new Set(found.filter((e) => e.kind !== 'dir').map((e) => e.name))
  let todo = names.filter((n) => !dirs.has(n))
  let overwrite = false
  if (same.size || dirs.size) {
    if (!todo.length) {
      void alertDialog(`같은 이름의 폴더가 있어 ${verb}지 않았습니다: ${[...dirs].join(', ')}`, { tone: 'warning' })
      return
    }
    const c = await askConflict([...same], [...dirs], verb)
    if (c === 'cancel') return
    if (c === 'skip') todo = todo.filter((n) => !same.has(n))
    overwrite = c === 'overwrite'
  }
  return { todo: new Set(todo), overwrite: (name: string) => overwrite && same.has(name) }
}

// 파일 하나: 시작 -> 조각 -> finish. 실패 메시지를 돌려줌(없으면 성공 또는 중단)
async function uploadOne(src: DeviceSpot, file: File, overwrite: boolean): Promise<string | undefined> {
  let info: TransferInfo
  try {
    info = await startUpload(src.instance, { folderId: src.folderId, path: src.dir, name: file.name, size: file.size, overwrite, tileId: String(src.cardId) })
  } catch (err) {
    return `${file.name}: ${errMsg(err)}`
  }
  put(info)
  const ac = new AbortController()
  uploading.set(info.id, ac)
  try {
    for (let offset = 0; offset < file.size; offset += UPLOAD_CHUNK) {
      const chunk = file.slice(offset, offset + UPLOAD_CHUNK)
      for (let tryNo = 1; ; tryNo++) {
        if (ac.signal.aborted) return
        try {
          await putUploadChunk(info.id, offset, chunk, ac.signal)
          break
        } catch (err) {
          // 서버가 답한 오류(409 중단됨 등)·탭이 중단 = 그만 / 네트워크 오류만 다시
          if (ac.signal.aborted) return
          if ((err as { status?: number }).status || tryNo >= CHUNK_TRIES) throw err
          await new Promise((r) => setTimeout(r, 1000 * tryNo))
        }
      }
    }
    put(await finishUpload(info.id))
  } catch (err) {
    // 다른 탭·기기에서 중단했으면 조각이 409로 거절됨 — 실패로 알리지 않음
    if (ac.signal.aborted || store.get().items[info.id]?.state !== 'running') return
    void abortTransfer(info.id).catch(() => {})
    return `${file.name}: ${errMsg(err)}`
  } finally {
    uploading.delete(info.id)
  }
}

// 올리기(버튼·끌어 놓기) — 겹침 확인 뒤 한 파일씩
export async function upload(src: DeviceSpot, files: File[]) {
  if (!files.length) return
  const r = await resolveNames(src, files.map((f) => f.name), '올리')
  if (!r) return
  const errors: string[] = []
  for (const f of files.filter((x) => r.todo.has(x.name))) {
    const e = await uploadOne(src, f, r.overwrite(f.name))
    if (e) errors.push(e)
  }
  if (errors.length) void alertDialog(errors, { title: '올리기 실패' })
}

// 내려받기 — 파일 하나는 그대로, 여러 개·폴더는 zip(Q33(내려받기 범위)). 본문은 브라우저 기본 다운로드가 받음
export async function download(src: DeviceSpot, entries: DirEntry[]) {
  if (!entries.length) return
  const one = entries.length === 1 && isFileLike(entries[0]!) ? entries[0] : undefined
  let info: TransferInfo
  try {
    info = await startDownload(src.instance, { folderId: src.folderId, dir: src.dir, names: entries.map((e) => e.name), path: one?.path, tileId: String(src.cardId) })
  } catch (err) {
    void alertDialog(`내려받지 못했습니다: ${errMsg(err)}`)
    return
  }
  const frame = document.createElement('iframe')
  frame.hidden = true
  frame.src = downloadUrl(info.id)
  document.body.appendChild(frame)
  frames.set(info.id, frame)
  put(info)
}

// 장비 사이 전송 — 파일만(Q36(worker 간 폴더)), 겹침 확인 뒤 파일마다 요청. 받는 카드에 진행 줄
export async function copyTo(src: DeviceSpot, entries: DirEntry[], dst: DeviceSpot) {
  const files = entries.filter(isFileLike)
  const skipped = entries.filter((e) => !isFileLike(e)).map((e) => e.name)
  const notes = skipped.length ? [`파일이 아니라 보내지 않음: ${skipped.join(', ')}`] : []
  if (!files.length) return void alertDialog(notes, { tone: 'warning' })
  const r = await resolveNames(dst, files.map((e) => e.name), '보내')
  if (!r) return
  const errors: string[] = []
  for (const e of files.filter((x) => r.todo.has(x.name))) {
    try {
      put(
        await startCopy({
          from: { ...deviceRef(src.instance, src.folderId), path: e.path },
          to: { ...deviceRef(dst.instance, dst.folderId), dir: dst.dir },
          overwrite: r.overwrite(e.name),
          tileId: String(dst.cardId),
        }),
      )
    } catch (err) {
      errors.push(`${e.name}: ${errMsg(err)}`)
    }
  }
  if (errors.length || notes.length) void alertDialog([...notes, ...errors], { title: '보내기', tone: errors.length ? 'error' : 'warning' })
}

export function setSpot(cardId: number, spot: DeviceSpot | undefined) {
  const { [cardId]: _, ...rest } = store.get().spots
  patch({ spots: spot ? { ...rest, [cardId]: spot } : rest })
}

export const setDragging = (d: TransfersSnapshot['dragging']) => patch({ dragging: d })

// 중단 — 올리는 중이면 이 탭의 남은 조각부터 멈춤
export async function abort(id: string) {
  uploading.get(id)?.abort()
  try {
    await abortTransfer(id)
  } catch (err) {
    void alertDialog(`중단하지 못했습니다: ${errMsg(err)}`)
  }
}

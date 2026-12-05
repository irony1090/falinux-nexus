import '@fontsource/cousine/400.css'
import '@fontsource/cousine/700.css'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import type { CatchErrorResponse } from '@/common/api/api.util'
import type { SocketContext } from '@/common/socket/socket'
import { createStore, type ReadStore } from '@/common/util/store'
import { TERMINAL } from '@/theme/tokens'
import * as api from '../api/process.api'
import type { ProcessResponse, ProcessSnapshot, ProcessStatus } from '../api/process.api'
import { bindClipboard } from '../util/clipboard'
import { passDeskKey } from '../util/keysOff'
import { bindMouseKeep } from '../util/mouseKeep'
import { bindScaleMouse } from '../util/scaleMouse'
import { afterOff, fromStart, liveCut, type Chunk } from '../util/seam'
import { blockImeRecommit } from '../util/xtermIme'
import { muteQueries } from '../util/xtermQuery'
import { applyMods } from './keyMods'

// 터미널 스토어(React 밖, 로그인 동안 하나 — 새-1(스토어 수명)). uid -> process 상태·크기 주인 여부·xterm.
// 약속 = vault REF-react-rework-f3.md(지킴-1 ~ 지킴-10). 옛 Vue = processTerm.store.ts(M-5에서 지움, git 기록)
//
// 재발 방지 — 지킴-1(xterm은 스토어에): xterm은 컴포넌트가 아니라 여기서 가진다. 카드는 끌 때 사본이 생기고 탁자를 바꾸면
// 다시 마운트되므로 컴포넌트가 가지면 화면이 사라진다. 컴포넌트는 attach/detach로 DOM만 붙였다 뗀다

type DataEvent = { uid: string; data: string; off?: number } // data = base64, off = 이 묶음까지의 누적 바이트
type StatusEvent = { uid: string; status: number; pid?: number; exitCode: number }
type SizeOwnerEvent = { uid: string; lost?: boolean; by?: string }

const STATUS_BY_CODE: ProcessStatus[] = ['PENDING', 'PROCESS', 'COMPLETED', 'FAILED', 'DROPPED'] // 서버 CommandStatus 순서와 같게
const ALT_SCREEN_ENTER = '\x1b[?1049h'
const TAKEN_MS = 4000
const HOLD_BYTES = 64 * 1024
const HOLD_MS = 10_000

export interface TermHandle {
  term: Terminal
  fit: FitAddon
  mounts: HTMLElement[] // 붙인 곳을 쌓아 둠(새-2(끄는 동안 모습)) — 맨 위에 xterm DOM이 있다
  opened(): void
}

export interface TermSnapshot {
  procs: Readonly<Record<string, ProcessResponse>>
  owners: Readonly<Record<string, boolean>> // 이 탭이 크기 주인인가
  takenBy: Readonly<Record<string, string>> // 다른 계정이 크기를 가져감(잠깐 표시)
  gone: Readonly<Record<string, true>> // 볼 수 없는 터미널(서버가 process를 안 돌려줌)
}

const empty: TermSnapshot = { procs: {}, owners: {}, takenBy: {}, gone: {} }
const store = createStore<TermSnapshot>(empty)
export const termStore: ReadStore<TermSnapshot> = store

const patch = (p: Partial<TermSnapshot>) => store.set({ ...store.get(), ...p })
const setIn = <K extends 'procs' | 'owners' | 'takenBy' | 'gone'>(key: K, uid: string, value: TermSnapshot[K][string] | undefined) => {
  const next = { ...store.get()[key] } as Record<string, unknown>
  if (value === undefined) delete next[uid]
  else next[uid] = value
  patch({ [key]: next } as Partial<TermSnapshot>)
}
const procOf = (uid: string) => store.get().procs[uid]
const isOwner = (uid: string) => !!store.get().owners[uid]

export const isRunning = (status?: ProcessStatus) => status === 'PROCESS' || status === 'PENDING'

let socket: SocketContext | null = null
const handles = new Map<string, TermHandle>() // 반응 값에 넣지 않는다(xterm 객체)
const boardOf = new Map<string, string>() // uid -> 그 카드를 본 탁자(prune 범위)
const loading = new Set<string>() // ensure가 받는 중인 uid
const takenTimers = new Map<string, ReturnType<typeof setTimeout>>()
const lastOff = new Map<string, number>() // 이 xterm에 쓴 마지막 off
const replaying = new Set<string>() // 복원 출력을 쓰는 중 — 스냅샷 속 옛 질의에 xterm이 답한 응답이 실행 중인 process로 가지 않게(지킴-4)
const resyncing = new Map<string, Chunk[]>() // 다시 받는 중 — 그 사이 출력을 모음(지킴-3)

// 모르는 uid의 출력·상태를 잠깐 보관했다가 등록할 때 쓴다(다른 탭·다른 사람이 실행한 터미널, 응답보다 먼저 온 출력)
interface Held { chunks: Chunk[]; size: number; overflow: boolean; at: number; status?: StatusEvent }
const held = new Map<string, Held>()
const expired = new Set<string>() // 보관 시간이 지나 버린 uid — 다시 보관해도 처음부터가 아님
const holdOf = (uid: string) => {
  let h = held.get(uid)
  if (!h) {
    h = { chunks: [], size: 0, overflow: expired.has(uid), at: Date.now() }
    held.set(uid, h)
  }
  return h
}

const base64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
const bytesToBase64 = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}
const utf8 = new TextEncoder()

// 터미널 글꼴·크기 고정: 기기·브라우저 글꼴 설정과 무관하게 칸 크기를 같게(주인과 보는 쪽 칸 수가 같아도 폰에서만 넘쳤음, vault REF-term-font.md)
const TERM_FONT_SIZE = 14
const TERM_FONT = 'Cousine, courier-new, courier, monospace'
const TERM_FONT_WAIT = 'courier-new, courier, monospace' // 받기 전(xterm 기본)
// 순서 의존: 받기 전에 연 터미널은 옛 글꼴로 칸을 잼 -> 다 받은 뒤 fontFamily를 실제로 바꿔야 xterm이 다시 잼(같은 값 대입은 무시됨).
// 그다음 주인은 칸 수를 다시 맞춰야 함 = TermView가 termFontReady() 뒤 layout
let fontOk = false, fontReady: Promise<void> | null = null
export const termFontReady = () =>
  (fontReady ??= Promise.all([document.fonts.load(`${TERM_FONT_SIZE}px Cousine`), document.fonts.load(`700 ${TERM_FONT_SIZE}px Cousine`)])
    .catch(() => undefined)
    .then(() => {
      fontOk = true
      for (const h of handles.values()) h.term.options.fontFamily = TERM_FONT
    }))

// 상태가 PROCESS일 때만 보낸다(서버도 버리지만 불필요한 전송 방지, I3(PENDING 중 입력))
const sendInput = (uid: string, bytes: Uint8Array) => {
  if (procOf(uid)?.status !== 'PROCESS' || replaying.has(uid)) return
  socket?.emit('PROCESS:INPUT', { uid, data: bytesToBase64(bytes) })
}

function createHandle(uid: string): TermHandle {
  void termFontReady()
  const term = new Terminal({ convertEol: true, fontSize: TERM_FONT_SIZE, fontFamily: fontOk ? TERM_FONT : TERM_FONT_WAIT, theme: { background: TERMINAL.bg, foreground: TERMINAL.fg } })
  const fit = new FitAddon()
  term.loadAddon(fit)
  const clip = bindClipboard(term, { allow: () => !replaying.has(uid), passKey: (ev) => passDeskKey(ev, uid) })
  bindMouseKeep(term)
  muteQueries(term, () => isOwner(uid)) // 질의 응답은 크기 주인 탭만(지킴-4). term.dispose()가 같이 해제
  term.onData((d) => sendInput(uid, utf8.encode(applyMods(d)))) // 키 줄의 Ctrl·Alt(F6-2(키 줄))
  // 지킴-8(바이트 그대로): onBinary = 문자 하나가 바이트 하나(마우스 보고 등) — UTF-8로 다시 인코딩하면 안 됨
  term.onBinary((d) => sendInput(uid, Uint8Array.from(d, (ch) => ch.charCodeAt(0) & 0xff)))
  return { term, fit, mounts: [], opened: clip.opened }
}

const writeNotice = (uid: string, text: string) => handles.get(uid)?.term.write(`\r\n\x1b[2m[${text}]\x1b[0m\r\n`)
const exitNotice = (uid: string, status: ProcessStatus, code: number | null | undefined) =>
  writeNotice(uid, status === 'DROPPED' ? 'process dropped: worker offline' : `process exited: ${code ?? '?'}`)

const writeLive = (uid: string, term: Terminal, bytes: Uint8Array, off?: number) => {
  const r = liveCut(bytes, off, lastOff.get(uid))
  if (r.last !== undefined) lastOff.set(uid, r.last)
  if (!r.bytes) return
  if (r.gap) writeNotice(uid, 'earlier output not shown')
  term.write(r.bytes)
}

// 보관분 중 from(스냅샷 off) 뒤만 쓴다
const writeHeld = (uid: string, term: Terminal, chunks: readonly Chunk[], from?: number) => {
  const r = afterOff(chunks, from)
  if (r.gap) writeNotice(uid, 'earlier output not shown')
  r.parts.forEach((b) => term.write(b))
  if (r.end !== undefined) lastOff.set(uid, r.end)
}

// 스냅샷을 xterm에 쓴다 — PTY 크기로 맞춘 뒤에(커서 위치 지정 출력이 어긋나지 않게).
// 안 잘렸으면(off = data 길이) 처음부터라 그대로. 잘렸고 전체 화면이면 진입만(다시 그리기 출력이 off 뒤 DATA로 옴),
// 다시 그리기를 못 시켰으면(worker 끊김) data라도 쓴다
const writeSnapshot = (term: Terminal, uid: string, snap: ProcessSnapshot) => {
  if (snap.cols > 0 && snap.rows > 0) term.resize(snap.cols, snap.rows)
  const data = base64ToBytes(snap.data)
  if (snap.off === data.length) return term.write(data)
  if (!snap.alt) writeNotice(uid, 'earlier output truncated')
  else term.write(ALT_SCREEN_ENTER)
  if (!(snap.alt && snap.redraw)) term.write(data)
}

const applyStatus = (ev: StatusEvent) => {
  const proc = procOf(ev.uid)
  const status = STATUS_BY_CODE[ev.status]
  if (!proc || !status) return
  const done = !isRunning(status)
  setIn('procs', ev.uid, { ...proc, status, pid: ev.pid ? ev.pid : proc.pid, exitCode: done ? ev.exitCode : proc.exitCode })
  // 실행 중 -> 끝남일 때만 — 복원 때 이미 쓴 종료 줄을 같은 상태 이벤트로 또 쓰지 않게
  if (done && isRunning(proc.status)) exitNotice(ev.uid, status, ev.exitCode)
}

// 주인 표시(PROCESS:SIZE_OWNER)가 응답보다 먼저 왔으면 응답의 false로 덮지 않는다. from = 스냅샷 off — 없으면 보관분 전부
function register(proc: ProcessResponse, from?: number) {
  setIn('procs', proc.uid, proc)
  setIn('owners', proc.uid, !!proc.sizeOwner || isOwner(proc.uid))
  setIn('gone', proc.uid, undefined)
  if (!handles.has(proc.uid)) handles.set(proc.uid, createHandle(proc.uid))
  const h = handles.get(proc.uid)!
  const kept = held.get(proc.uid)
  held.delete(proc.uid)
  writeHeld(proc.uid, h.term, kept?.chunks ?? [], from)
  if (kept?.status) applyStatus(kept.status)
}

// ===== 소켓 =====

function onData(ev: DataEvent) {
  const bytes = base64ToBytes(ev.data)
  const r = resyncing.get(ev.uid)
  if (r) return void r.push({ bytes, off: ev.off })
  const h = handles.get(ev.uid)
  if (h) return writeLive(ev.uid, h.term, bytes, ev.off)
  const k = holdOf(ev.uid)
  k.chunks.push({ bytes, off: ev.off })
  k.size += bytes.length
  while (k.size > HOLD_BYTES && k.chunks.length > 1) {
    k.size -= k.chunks.shift()!.bytes.length
    k.overflow = true
  }
}

function onUpdate(dto: ProcessResponse) {
  const old = procOf(dto.uid)
  if (!old) return
  // 지킴-7(늦은 UPDATE): 종료 STATUS보다 늦게 온 UPDATE로 실행 중에 되돌리지 않는다
  if (!isRunning(old.status) && isRunning(dto.status)) return
  const { sizeOwner, permission, ownerNickname, startedBy, startedByMe, nodeName } = old // 탭·계정 기준 값은 REST 응답에만 있어 이벤트로 덮지 않는다
  setIn('procs', dto.uid, { ...dto, sizeOwner, permission, ownerNickname, startedBy, startedByMe, nodeName })
  // 재발 방지 — 지킴-6(크기 즉시 반영): 주인 아닌 탭은 뒤이어 오는 다시 그리기 출력보다 먼저 크기를 맞춘다.
  // 화면 쪽의 150ms 모음을 기다리면 새 크기용 출력이 옛 크기에 그려져 밀린 화면이 남는다(vault REF-size-take.md "실측-3 결과")
  const h = handles.get(dto.uid)
  if (h && !isOwner(dto.uid) && dto.cols > 0 && dto.rows > 0 && (h.term.cols !== dto.cols || h.term.rows !== dto.rows)) h.term.resize(dto.cols, dto.rows)
}

// 등록 전(받는 중)에 와도 기록한다 — register가 이 값을 유지. lost = 다른 탭이 가져감
function onSizeOwner(ev: SizeOwnerEvent) {
  setIn('owners', ev.uid, !ev.lost)
  clearTimeout(takenTimers.get(ev.uid))
  if (ev.lost && ev.by) {
    setIn('takenBy', ev.uid, ev.by)
    takenTimers.set(ev.uid, setTimeout(() => setIn('takenBy', ev.uid, undefined), TAKEN_MS))
  } else setIn('takenBy', ev.uid, undefined)
}

// 끊긴 사이 주인이 바뀌었을 수 있다(원래 주인은 되찾지 않음) — 다시 붙으면 서버 기준으로 맞춘다
const syncOwners = () =>
  api.listProcesses().then(
    (list) => {
      const owners = { ...store.get().owners }
      list.forEach((p) => {
        if (procOf(p.uid)) owners[p.uid] = !!p.sizeOwner
      })
      patch({ owners })
    },
    (err) => console.log('[TERM] syncOwners', err),
  )

function flushResync(uid: string, from?: number) {
  const chunks = resyncing.get(uid) ?? []
  resyncing.delete(uid)
  const h = handles.get(uid)
  if (!h) return
  if (from === undefined) chunks.forEach((c) => writeLive(uid, h.term, c.bytes, c.off))
  else writeHeld(uid, h.term, chunks, from)
}

async function redraw(uid: string) {
  const snap = await api.getProcessSnapshot(uid).catch((err) => {
    console.log('[TERM] resync snapshot', uid, err)
    return null
  })
  const h = handles.get(uid)
  if (!snap || !h) return flushResync(uid)
  replaying.add(uid)
  h.term.reset()
  writeSnapshot(h.term, uid, snap)
  lastOff.set(uid, snap.off)
  flushResync(uid, snap.off)
  h.term.write('', () => replaying.delete(uid)) // 앞서 넣은 쓰기가 모두 해석된 뒤에 불림
}

// 끊긴 사이 출력은 버려져 전체 화면 프로그램의 화면이 옛 상태로 남는다 -> 다시 붙으면 실행 중 터미널을 스냅샷으로 다시 그린다.
// 순서 의존 — 지킴-3(재연결 순서): resyncing 표시는 동기로 먼저. 다시 붙은 직후 오는 DATA가 스냅샷보다 먼저 xterm에 쓰이면
// 스냅샷이 그 위를 덮어 출력이 사라지거나 두 번 그려진다
function resync() {
  const uids = [...handles.keys()].filter((uid) => isRunning(procOf(uid)?.status))
  uids.forEach((uid) => resyncing.set(uid, []))
  void syncOwners()
  if (!uids.length) return
  api.lookupProcesses(uids).then(
    (list) => {
      const now = new Map(list.map((p) => [p.uid, p]))
      return Promise.all(
        uids.map((uid) => {
          const p = now.get(uid)
          if (p && isRunning(p.status)) return redraw(uid)
          flushResync(uid)
          if (p) applyStatus({ uid, status: STATUS_BY_CODE.indexOf(p.status), pid: p.pid ?? undefined, exitCode: p.exitCode ?? 0 })
        }),
      )
    },
    (err) => {
      console.log('[TERM] resync', err)
      uids.forEach((uid) => flushResync(uid))
    },
  )
}

// 앱 시작 때 한 번
export function bindTerm(s: SocketContext) {
  socket = s
  bindScaleMouse()
  s.on<DataEvent>('DATA', onData)
  s.on<StatusEvent>('STATUS', (ev) => {
    if (procOf(ev.uid)) applyStatus(ev)
    else holdOf(ev.uid).status = ev // 최신 것 하나면 충분
  })
  s.on<ProcessResponse>('PROCESS:UPDATE', onUpdate)
  s.on<SizeOwnerEvent>('PROCESS:SIZE_OWNER', onSizeOwner)
  // 한 번 붙었다가 끊긴 뒤 다시 붙음 = resync, 처음 붙음 = 주인만 맞춤(화면은 ensure가 그림)
  let was = s.status.get(), dropped = false
  s.status.subscribe(() => {
    const now = s.status.get()
    if (was === 'CONNECTED' && now !== 'CONNECTED') dropped = true
    was = now
    if (now !== 'CONNECTED') return
    const again = dropped
    dropped = false
    if (!Object.keys(store.get().procs).length) return
    if (again) resync()
    else void syncOwners()
  })
  setInterval(() => {
    const now = Date.now()
    held.forEach((h, uid) => {
      if (now - h.at <= HOLD_MS) return
      held.delete(uid)
      expired.add(uid)
    })
  }, HOLD_MS / 2)
}

// ===== 등록 =====

// 탁자에 놓인 터미널 카드의 process를 등록한다(내가 실행하지 않은 것 포함: 새로고침·다른 탭·다른 사람). 이미 있거나 받는 중이면 건너뜀.
// 실행 중이면 스냅샷 + 그 off 뒤 보관분. 스냅샷을 받은 **뒤에** xterm을 만든다 — 그 사이 출력이 xterm이 아니라 보관함으로 가야 off로 거를 수 있다
export async function ensure(hash: string, uids: readonly string[]) {
  uids.forEach((uid) => boardOf.set(uid, hash))
  const want = uids.filter((uid) => !handles.has(uid) && !loading.has(uid))
  if (!want.length) return
  want.forEach((uid) => loading.add(uid))
  try {
    const list = await api.lookupProcesses(want)
    const seen = new Set(list.map((p) => p.uid))
    const snaps = await Promise.all(
      list.map((p) =>
        isRunning(p.status)
          ? api.getProcessSnapshot(p.uid).catch((err: CatchErrorResponse) => {
              console.log('[TERM] snapshot', p.uid, err?.message)
              return null
            })
          : null,
      ),
    )
    list.forEach((p, i) => {
      if (handles.has(p.uid)) return // 스냅샷을 받는 사이 이 탭에서 실행해 등록됨
      const h = createHandle(p.uid)
      handles.set(p.uid, h)
      const snap = snaps[i]
      const kept = held.get(p.uid)
      replaying.add(p.uid)
      if (snap) writeSnapshot(h.term, p.uid, snap)
      else if (isRunning(p.status) && !fromStart(kept?.chunks ?? [], !!kept?.overflow)) writeNotice(p.uid, 'earlier output not shown')
      register(p, snap?.off)
      // 보관한 출력 뒤에 — 상태 이벤트는 실행 중 -> 끝남 전이 때만 종료 줄을 쓰므로 이미 끝난 건 여기서
      if (!isRunning(p.status)) exitNotice(p.uid, p.status, p.exitCode)
      h.term.write('', () => replaying.delete(p.uid))
    })
    want.filter((uid) => !seen.has(uid)).forEach((uid) => setIn('gone', uid, true))
  } catch (err) {
    console.log('[TERM] ensure', err)
  } finally {
    want.forEach((uid) => loading.delete(uid))
  }
}

// 이 탭에서 실행한 직후(응답의 process). 그 전에 온 출력은 보관함에서 꺼내 쓴다
export function registerExec(hash: string | undefined, proc: ProcessResponse) {
  if (hash) boardOf.set(proc.uid, hash)
  register(proc)
}

// 그 탁자에서 카드가 사라진 터미널 정리: 끝났거나 종료 요청된 것만(실행 중은 남김 — 이 탭 실행 직후 카드 반영 전일 수 있음)
export function prune(hash: string, keep: ReadonlySet<string>) {
  boardOf.forEach((b, uid) => {
    if (b !== hash || keep.has(uid)) return
    const p = procOf(uid)
    if (p && isRunning(p.status) && !p.terminating) return
    dispose(uid)
  })
}

export function dispose(uid: string) {
  handles.get(uid)?.term.dispose()
  handles.delete(uid)
  lastOff.delete(uid)
  boardOf.delete(uid)
  resyncing.delete(uid)
  replaying.delete(uid)
  setIn('procs', uid, undefined)
  setIn('owners', uid, undefined)
  setIn('gone', uid, undefined)
}

// 계정이 바뀜(로그아웃): 이전 계정의 xterm·상태를 비운다
export function resetTerms() {
  handles.forEach((h) => h.term.dispose())
  handles.clear()
  ;[lastOff, boardOf, held, resyncing, takenTimers].forEach((m) => m.clear())
  ;[replaying, expired, loading].forEach((m) => m.clear())
  store.set(empty)
}

// ===== 조작 =====

// 응답의 상태는 쓰지 않는다 — 종료 STATUS가 응답보다 먼저 올 수 있어서. 종료 요청 표시만
export const kill = (uid: string, force = false) =>
  api.killProcess(uid, force).then((res) => {
    const old = procOf(uid)
    if (old) setIn('procs', uid, { ...old, terminating: res.terminating, forced: res.forced })
  })

// 지킴-10(fit): 주인만 보낸다. 실패하면(403 포함) 서버 기준으로 주인을 다시 맞춘다
export function syncSize(uid: string, cols: number, rows: number) {
  const proc = procOf(uid)
  if (!proc || !isOwner(uid) || !isRunning(proc.status)) return
  if (proc.cols === cols && proc.rows === rows) return
  api.resizeProcess(uid, { cols, rows }).then(
    (res) => {
      const old = procOf(uid)
      if (old) setIn('procs', uid, { ...old, cols: res.cols, rows: res.rows })
    },
    (err) => {
      console.log('[TERM] resize', err)
      void syncOwners()
    },
  )
}

// 주인 표시는 응답이 아니라 이벤트로 바꾼다 — 응답보다 늦게 다른 탭이 가져갔을 수 있어서
export const takeSize = (uid: string) => api.takeSizeOwner(uid)

export const handleOf = (uid: string) => handles.get(uid)
export const sendText = (uid: string, text: string) => sendInput(uid, utf8.encode(text))
export const appCursor = (uid: string) => !!handles.get(uid)?.term.modes.applicationCursorKeysMode // 방향키를 ESC O 로 보내는 모드

// 화면에 붙은 xterm만 — 붙었으면 true
export function focusTerm(uid: string) {
  const term = handles.get(uid)?.term
  if (!term?.element?.isConnected) return false
  term.focus()
  return true
}

// 첫 attach에서 open(한 번만 가능), 이후엔 xterm이 만든 element를 옮겨 붙인다.
// 새-2(끄는 동안 모습): 붙인 곳을 쌓는다 — 끄는 동안 사본이 위에 쌓여 화면을 가져가고, 사본이 내려가면 detach가 바로 아래(원본)에 돌려준다
export function attach(uid: string, el: HTMLElement) {
  const h = handles.get(uid)
  if (!h) return false
  h.mounts = h.mounts.filter((m) => m !== el).concat(el)
  if (!h.term.element) {
    h.term.open(el)
    blockImeRecommit(h.term) // 지킴-5(한글): 입력창이 open 때 생김
    h.opened()
  } else if (h.term.element.parentElement !== el) el.appendChild(h.term.element)
  return true
}

export function detach(uid: string, el: HTMLElement) {
  const h = handles.get(uid)
  if (!h) return
  h.mounts = h.mounts.filter((m) => m !== el)
  const node = h.term.element
  if (node?.parentElement !== el) return
  el.removeChild(node)
  h.mounts[h.mounts.length - 1]?.appendChild(node)
}

// 개발 확인용(headless 시험이 xterm 버퍼·선택을 읽음)
if (import.meta.env.DEV) (window as unknown as { __term?: unknown }).__term = { handleOf, store: termStore }

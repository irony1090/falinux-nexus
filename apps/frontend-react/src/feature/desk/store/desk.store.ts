import type { CatchErrorResponse } from '@/common/api/api.util'
import type { SocketContext } from '@/common/socket/socket'
import { createStore, type ReadStore } from '@/common/util/store'
import { readTabId } from '@/common/util/tabId.util'
import { isGuest } from '@/feature/user/store/auth.store'
import * as api from '../api/desk.api'
import type { Board, Card, PatchCardRequest, SharedBoard, Zone } from '../api/desk.api'

// 지금 보는 탁자 하나의 상태(React 밖). 서버 = 정답, 화면 = 신호를 받으면 다시 읽음(서버-6(실시간 알림 범위)) — 약속 vault REF-react-rework-s1.md "바뀜 신호"
// 순서 규칙: 카드 응답·다시 읽기는 rev가 지금 것보다 작으면 버림(늦게 온 응답). 내가 보낸 바뀜의 신호(by = 내 탭)는 응답으로 이미 받아 건너뜀

export type DeskStatus = 'idle' | 'loading' | 'ready' | 'missing'

export interface DeskSnapshot {
  hash: string | null
  status: DeskStatus
  board: Board | null
  owner: boolean // 내 탁자인가(방문자 = 남의 탁자의 내 구역)
  cards: ReadonlyMap<number, Card>
  zones: readonly Zone[]
  notice: string | null // 화면 아래 알림(실패한 요청)
}

export interface BoardsSnapshot {
  mine: readonly Board[]
  shared: readonly SharedBoard[]
  loaded: boolean
}

const empty: DeskSnapshot = { hash: null, status: 'idle', board: null, owner: true, cards: new Map(), zones: [], notice: null }
const store = createStore<DeskSnapshot>(empty)
export const deskStore: ReadStore<DeskSnapshot> = store
const boards = createStore<BoardsSnapshot>({ mine: [], shared: [], loaded: false })
export const boardsStore: ReadStore<BoardsSnapshot> = boards

const patch = (p: Partial<DeskSnapshot>) => store.set({ ...store.get(), ...p })
let socket: SocketContext | null = null
let loadSeq = 0 // 탁자를 바꾸거나 다시 읽을 때마다 +1 -> 앞 읽기의 늦은 응답을 버림

const errText = (e: unknown) => (e as CatchErrorResponse)?.message || '요청에 실패했습니다'
export const notify = (msg: string | null) => patch({ notice: msg })

// ===== 카드 반영 =====

function upsert(c: Card) {
  const s = store.get()
  if (!s.board || c.boardId !== s.board.id) return remove(c.id) // 다른 탁자로 옮겨 감
  const cur = s.cards.get(c.id)
  if (cur && cur.rev > c.rev) return
  const next = new Map(s.cards)
  next.set(c.id, c)
  patch({ cards: next })
}

function remove(id: number) {
  const s = store.get()
  if (!s.cards.has(id)) return
  const next = new Map(s.cards)
  next.delete(id)
  patch({ cards: next })
}

// 신호를 받은 카드 다시 읽기: 404 = 지움(닫힘·구역을 나감·권한이 없어짐)
export const applyCard = (c: Card) => upsert(c) // 다른 API 응답에 실려 온 카드(실행 -> 터미널 카드 등)
// 응답에 실려 온 구역(던져 맞추기로 나눔이 바뀜). 내 단계·사람 목록은 지금 것을 유지
export const applyZone = (z: Pick<Zone, 'id'> & Partial<Zone>) => patch({ zones: store.get().zones.map((x) => (x.id === z.id ? { ...x, ...z, level: x.level, members: x.members } : x)) })

async function refetch(ids: readonly number[]) {
  const seq = loadSeq
  await Promise.all(
    ids.map((id) =>
      api.getCard(id).then(
        (c) => seq === loadSeq && upsert(c),
        (e: CatchErrorResponse) => seq === loadSeq && (e?.status === 404 || e?.status === 403) && remove(id),
      ),
    ),
  )
}

// ===== 탁자 =====

export async function reload() {
  const hash = store.get().hash
  if (!hash) return
  const seq = ++loadSeq
  try {
    const r = await api.readBoard(hash)
    if (seq !== loadSeq) return
    const mine = boards.get().mine.some((b) => b.hash === hash)
    patch({ status: 'ready', board: r.board, cards: new Map(r.cards.map((c) => [c.id, c])), zones: r.zones, owner: mine || r.zones.every((z) => z.level === 40) })
  } catch (e) {
    if (seq !== loadSeq) return
    if ((e as CatchErrorResponse)?.status === 404) patch({ status: 'missing', board: null, cards: new Map(), zones: [] })
    else notify(errText(e))
  }
}

// 보는 탁자를 바꿈: 서버에 TAB:VIEW(신호 구독) -> 읽기. hash = null이면 보지 않음
export function view(hash: string | null) {
  if (store.get().hash === hash) return
  loadSeq++
  store.set({ ...empty, hash, status: hash ? 'loading' : 'idle' })
  socket?.emit('TAB:VIEW', { hash: hash ?? '' })
  void reload()
}

export async function loadBoards() {
  try {
    // 손님은 내 탁자가 없고 GET /boards가 403 — 나를 넣은 탁자만 읽음(비운 mine으로 이전 계정 값도 지움)
    const [mine, shared] = await Promise.all([isGuest() ? [] : api.listBoards(), api.listSharedBoards()])
    boards.set({ mine, shared, loaded: true })
  } catch (e) {
    notify(errText(e))
  }
}

// ===== 카드 조작 =====

// 자리·크기: 화면에 먼저 반영하고 응답으로 맞춤, 실패하면 서버 값을 다시 읽음
export async function moveCard(id: number, body: PatchCardRequest) {
  const cur = store.get().cards.get(id)
  if (!cur) return
  const { front: _front, snap: _snap, ...rect } = body // 맞춤은 서버가 자리를 정함 -> 응답으로만 반영
  if (Object.keys(rect).length) {
    const next = new Map(store.get().cards)
    next.set(id, { ...cur, ...rect })
    patch({ cards: next })
  }
  try {
    upsert(await api.patchCard(id, body))
  } catch (e) {
    notify(errText(e))
    void refetch([id])
  }
}

export const frontCard = (id: number) => moveCard(id, { front: true })

// 여러 장 같이 옮기기(선택 모드): 화면에 먼저 반영(맞춘 카드는 맞춤이 풀리고 맞추기 전 크기), 실패하면 전부 서버 값으로
export async function moveCards(moves: readonly { id: number; x: number; y: number }[]) {
  const { hash, cards } = store.get()
  if (!hash || !moves.length) return
  const next = new Map(cards)
  for (const m of moves) {
    const c = next.get(m.id)
    const pre = c && api.heldSize(c)
    if (c) next.set(m.id, pre ? { ...c, x: m.x, y: m.y, w: pre.preW, h: pre.preH, snap: null, area: null } : { ...c, x: m.x, y: m.y })
  }
  patch({ cards: next })
  try {
    for (const c of (await api.moveCards(hash, moves)).cards) upsert(c)
  } catch (e) {
    notify(errText(e))
    void refetch(moves.map((m) => m.id))
  }
}

// 닫기 중복(장비 상세 카드 = 삭제 성공 + 장비 404가 둘 다 닫음, 다른 창이 먼저 닫음): 같은 카드 요청 중이면 안 보냄, 404 = 이미 닫힘으로 조용히 지움 — REF-root-devices.md
const closing = new Set<number>()
export async function closeCard(id: number, all = false) {
  if (closing.has(id)) return
  closing.add(id)
  try {
    const r = await api.closeCard(id, all)
    if ('kind' in r) return upsert(r as Card) // 터미널 카드: 내 화면에서만 치움(hidden)
    remove(id)
    if (r.raised?.length) void refetch(r.raised)
  } catch (e) {
    if ((e as CatchErrorResponse)?.status === 404) remove(id)
    else notify(errText(e))
  } finally {
    closing.delete(id)
  }
}

// 내가 치운 터미널 카드를 다시 보기(각자 닫음)
export async function showCard(id: number) {
  try {
    upsert(await api.showCard(id))
  } catch (e) {
    notify(errText(e))
  }
}

// 이름을 고치는 중인 카드(머리 띠 제목 두 번 누르기 = 보드 제스처라 Table이 켬, CardFrame이 입력칸을 그림)
const naming = createStore<number | null>(null)
export const namingStore: ReadStore<number | null> = naming
export const startNaming = (id: number | null) => naming.set(id)

// 카드 이름: 화면에 먼저 반영하고 응답으로 맞춤, 실패하면 서버 값을 다시 읽음
export async function nameCard(id: number, name: string) {
  const cur = store.get().cards.get(id)
  if (!cur) return
  const next = name.trim() || null
  if (next === cur.name) return
  upsert({ ...cur, name: next })
  try {
    upsert(await api.nameCard(id, name))
  } catch (e) {
    notify(errText(e))
    void refetch([id])
  }
}

export async function openCard(body: api.OpenCardRequest) {
  const hash = store.get().hash
  if (!hash) return
  try {
    const c = await api.openCard(hash, body)
    upsert(c)
    return c
  } catch (e) {
    notify(errText(e))
  }
}

// ===== 신호 =====

type CardsChange = { hash: string; ids: number[]; by?: string }
type ZonesChange = { hash: string; by?: string }
type BoardsChange = { by?: string }

const mineTab = (by?: string) => !!by && by === readTabId()

// 앱 시작 때 한 번: 신호 받기 + 다시 붙으면 TAB:VIEW를 다시 보내고 통째로 읽음(S1 약속 "재연결")
export function bindDesk(s: SocketContext) {
  socket = s
  s.on<CardsChange>('CARDS:CHANGE', (d) => {
    if (!d || d.hash !== store.get().hash || mineTab(d.by)) return
    void refetch(d.ids)
  })
  // 구역 바뀜은 내가 바꿨어도 다시 읽음: 카드의 구역·방문자 목록이 서버 계산이라
  s.on<ZonesChange>('ZONES:CHANGE', (d) => {
    if (d?.hash === store.get().hash) void reload()
  })
  s.on<BoardsChange>('BOARDS:CHANGE', (d) => {
    if (!mineTab(d?.by)) void loadBoards()
  })
  s.status.subscribe(() => {
    if (s.status.get() !== 'CONNECTED') return
    const hash = store.get().hash
    if (hash) s.emit('TAB:VIEW', { hash })
  })
  s.onResync(() => {
    void reload()
    void loadBoards()
  })
}

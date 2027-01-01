import type { Rect } from '@/board'
import { createStore, type ReadStore } from '@/common/util/store'
import { camMemo } from './kbCamMemo'

// KL(부모·자식 라벨 · 포커스 기록 · 카드별 카메라, vault REF-card-nav.md)의 계산과 상태. 화면 연결 = pages/Table.tsx, 라벨 = component/NavLabels.tsx

// ===== 포커스 기록(KL3): 카드 순서만. at = 지금 자리, last = 마지막 포커스 카드(기록에 안 남는 루트로 가기 포함) =====
export interface NavHist { hist: readonly string[]; at: number; last?: string }
export const NAV_MAX = 50
export const NAV_INIT: NavHist = { hist: [], at: -1 }

// 새 포커스: 되돌아간 자리 뒤의 기록은 버리고 붙임. 지금 자리와 같은 카드면 안 붙임
export function pushNav(n: NavHist, id: string, max = NAV_MAX): NavHist {
  if (n.hist[n.at] === id) return { ...n, last: id }
  const hist = [...n.hist.slice(0, n.at + 1), id].slice(-max)
  return { hist, at: hist.length - 1, last: id }
}

// 이전·앞으로·가장 최근(기록 맨 끝)의 자리. cur = 지금 카드, alive = 갈 수 있는 카드(닫힌 카드는 건너뜀). 없으면 -1
// 지금 카드가 기록 자리와 다르면(루트로 갔거나 포커스를 풂) 이전 = 그 자리로 돌아가기
export type NavMove = 'back' | 'fwd' | 'last'
export function navAt(n: NavHist, move: NavMove, cur: string | undefined, alive: (id: string) => boolean): number {
  const step = move === 'fwd' ? 1 : -1
  for (let i = move === 'last' ? n.hist.length - 1 : move === 'fwd' ? n.at + 1 : n.at; i >= 0 && i < n.hist.length; i += step) {
    const id = n.hist[i]!
    if (alive(id) && (move === 'last' || id !== cur)) return i
  }
  return -1
}

// peek = 바뀔 때마다 라벨을 잠깐 보임(KL12)
export interface NavState extends NavHist { peek: number }
const store = createStore<NavState>({ ...NAV_INIT, peek: 0 })
export const navStore: ReadStore<NavState> = store
export const resetNav = () => store.set({ ...NAV_INIT, peek: 0 })
export const peekLabels = () => store.set({ ...store.get(), peek: store.get().peek + 1 })
export const recordNav = (id: string) => store.set({ ...pushNav(store.get(), id), peek: store.get().peek + 1 })
// 기록에 안 남기고 감(루트), at을 주면 기록의 그 자리로(이전·앞으로·가장 최근)
export const visitNav = (id: string, at = store.get().at) => store.set({ ...store.get(), at, last: id, peek: store.get().peek + 1 })

// ===== 카드별 카메라(KL5): 이 브라우저, 화면 폭마다 =====
export const cardCam = camMemo('desk.cardCam', 200)

// ===== 라벨 자리(KL2·KL6): 화면 가운데에서 카드 가운데로 그은 선이 가장자리와 만나는 곳 =====
export const LABEL_H = 32
export const LABEL_SEE = 24 // 카드가 이만큼은 보여야 화면 안(카드가 더 작으면 카드 크기)
export const GROUP_W = 92 // "자식 5" 라벨의 폭(대략, 안 겹치게 놓는 데만 씀)
const FOOT = 46 // 아래 알약 띠
const SIDE = 10, TOP = 8, GAP = 8
export type Wall = 'l' | 'r' | 't' | 'b'
export interface LabelIn { id: string; parent: boolean; r: Rect; w: number } // r = 카드의 화면 px, w = 라벨 폭
export interface LabelOut { ids: string[]; parent: boolean; wall: Wall; x: number; y: number; w: number; angle: number } // angle = 위쪽 화살표를 돌릴 각도

export const offScreen = (r: Rect, W: number, H: number) =>
  Math.min(r.x + r.w, W) - Math.max(r.x, 0) < Math.min(LABEL_SEE, r.w) || Math.min(r.y + r.h, H) - Math.max(r.y, 0) < Math.min(LABEL_SEE, r.h)

const flat = (l: LabelOut) => l.wall === 'l' || l.wall === 'r'
const near = (a: LabelOut, b: LabelOut) => a.wall === b.wall && (flat(a) ? Math.abs(a.y - b.y) < LABEL_H + 6 : a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP)

const TOUCH = 12 // 라벨이 머리 띠에서 떨어질 거리: 누름 영역 6 + 브라우저가 터치 대상을 옮기는 몫(ES5에서 라벨 밖 9px까지 라벨로 감)

// blocks = 라벨이 피할 화면 조각(위치 판·십자키). 겹치면 그 위로 올림. head = 포커스 카드의 머리 띠(EB, REF-edge-snap.md): 덮으면 가까운 위·아래로 비킴
export function placeLabels(list: readonly LabelIn[], W: number, H: number, blocks: readonly Rect[] = [], head?: Rect): LabelOut[] {
  const bot = H - FOOT, hw = W / 2, hh = bot / 2
  const clampX = (x: number, w: number) => Math.max(SIDE, Math.min(W - w - SIDE, x))
  const avoid = (l: LabelOut): LabelOut => {
    const x = l.wall === 'l' ? 0 : l.wall === 'r' ? W - l.w : l.x
    let y = l.y
    for (const b of blocks) if (x < b.x + b.w && x + l.w > b.x && y < b.y + b.h && y + LABEL_H > b.y) y = b.y - LABEL_H - GAP
    return { ...l, y: Math.max(TOP, y) }
  }
  const on = list.flatMap((c): LabelOut[] => {
    if (!offScreen(c.r, W, H)) return []
    const dx = c.r.x + c.r.w / 2 - hw, dy = c.r.y + c.r.h / 2 - hh
    const kx = hw / Math.abs(dx || 1e-6), ky = hh / Math.abs(dy || 1e-6), k = Math.min(kx, ky)
    const wall: Wall = kx <= ky ? (dx < 0 ? 'l' : 'r') : dy < 0 ? 't' : 'b'
    const y = wall === 't' ? TOP : wall === 'b' ? bot - LABEL_H : Math.max(48, Math.min(bot - LABEL_H - 44, hh + dy * k - LABEL_H / 2))
    return [{ ids: [c.id], parent: c.parent, wall, x: clampX(hw + dx * k - c.w / 2, c.w), y, w: c.w, angle: (Math.atan2(dy, dx) * 180) / Math.PI + 90 }]
  })
  // 겹치는 자식끼리 하나로(부모는 안 묶음)
  const sets: LabelOut[][] = []
  for (const k of on.filter((l) => !l.parent).sort((a, b) => (flat(a) ? a.y - b.y : a.x - b.x))) {
    const s = sets.find((s) => s.some((m) => near(m, k)))
    if (s) s.push(k)
    else sets.push([k])
  }
  const parent = on.find((l) => l.parent), out = parent ? [avoid(parent)] : []
  const order = new Map(list.map((c, i) => [c.id, i]))
  for (const s of sets) {
    const mid = s[Math.floor(s.length / 2)]!
    const g: LabelOut = s.length === 1 ? mid : { ...mid, w: GROUP_W, x: clampX(mid.x + (mid.w - GROUP_W) / 2, GROUP_W), ids: s.flatMap((l) => l.ids).sort((a, b) => order.get(a)! - order.get(b)!) }
    const m = avoid(g), p = out[0]
    if (parent && p && near(p, m)) {
      // 부모 라벨 옆으로 비킴. 벽 끝이라 자리가 없으면 반대쪽
      if (flat(m)) m.y = m.y < p.y && p.y - LABEL_H - GAP >= TOP ? p.y - LABEL_H - GAP : p.y + LABEL_H + GAP
      else m.x = m.x < p.x && p.x - m.w - GAP >= SIDE ? p.x - m.w - GAP : clampX(p.x + p.w + GAP, m.w)
    }
    out.push(m)
  }
  return head ? offHead(out, W, H, blocks, head) : out
}

// 머리 띠에 닿은 라벨만 옮기고, 그 자리와 겹치게 된 다음 라벨도 비킴. 빈자리가 없으면 그대로
function offHead(list: readonly LabelOut[], W: number, H: number, blocks: readonly Rect[], head: Rect): LabelOut[] {
  const out: LabelOut[] = []
  const band: Rect = { x: head.x, y: head.y - TOUCH, w: head.w, h: head.h + 2 * TOUCH }
  for (const l of list.map((l) => ({ ...l, x: l.wall === 'l' ? 0 : l.wall === 'r' ? W - l.w : l.x }))) {
    const no = [band, ...blocks, ...out.map((o) => ({ x: o.x - GAP, y: o.y - GAP + 1, w: o.w + 2 * GAP, h: LABEL_H + 2 * GAP - 2 }))]
    const free = (y: number) => !no.some((b) => l.x < b.x + b.w && l.x + l.w > b.x && y < b.y + b.h && y + LABEL_H > b.y)
    const moved = out.some((o, i) => o.y !== list[i]!.y)
    const hit = l.x < band.x + band.w && l.x + l.w > band.x && l.y < band.y + band.h && l.y + LABEL_H > band.y
    const ys = hit || (moved && !free(l.y)) ? no.flatMap((b) => [b.y - LABEL_H, b.y + b.h]).filter((y) => y >= 0 && y <= H - FOOT - LABEL_H && free(y)) : []
    out.push(ys.length ? { ...l, y: ys.reduce((a, b) => (Math.abs(b - l.y) < Math.abs(a - l.y) ? b : a)) } : l)
  }
  return out
}

import type { CatchErrorResponse } from '@/common/api/api.util'
import { createStore, type ReadStore } from '@/common/util/store'
import type { Cam } from '@/board/core/types'
import { heldSize, type Card, type SnapSlot } from '../api/desk.api'
import * as deskApi from '../api/desk.api'
import { CARD_MAX, KINDS } from '../kinds'
import { applyCard, deskStore, notify, reload } from '../store/desk.store'
import { edgeCell, edgeSlotAt, type Box, type EdgeSlot } from './edgeSnap'
import { clearSnap, zoneLiveStore } from './zone.store'

// ES(화면 가장자리 맞춤, vault REF-edge-snap.md): 머리 띠를 누른 채 가만히 있으면 켜지고(보드의 still), 가장자리로 끌면 칸 미리보기, 놓으면 그 칸 크기로.
// 저장 = 위치 영역과 같은 길(자리·크기 + 놓기 전 크기). 열쇠를 따로 써서 위치 영역(A~Z)의 카드로 세지 않음
const SCREEN_KEY = 'screen'
export const LINGER_MS = 600 // 켜질 때 이미 손 밑에 있던 칸은 이만큼 더 머물러야 골라짐(눌렀다 떼는 것만으로 안 맞춰지게)

interface View { w: number; h: number; k: Cam } // 화면 px 크기 · 지금 카메라
export interface EdgeLive { cardId: number; view: View; hit: { slot: EdgeSlot; box: Box } | null }
const store = createStore<EdgeLive | null>(null)
export const edgeLiveStore: ReadStore<EdgeLive | null> = store

let lock: EdgeSlot | null = null, timer = 0, last: { x: number; y: number } | null = null // last = 끄기 시작한 뒤의 포인터(없으면 아직 안 끎)

export function openEdge(cardId: number, at: { x: number; y: number }, view: View, dragging: boolean) {
  closeEdge()
  lock = edgeSlotAt(at, view)
  last = dragging ? at : null
  store.set({ cardId, view, hit: null })
  if (lock) timer = window.setTimeout(() => {
    lock = null
    const e = store.get()
    if (e && last) moveEdge(e.cardId, last, e.view)
  }, LINGER_MS)
}

// 끄는 동안: 구역·위치 영역의 칸이 잡혀 있으면 그쪽이 먼저
export function moveEdge(cardId: number, at: { x: number; y: number }, view: View) {
  const e = store.get(), card = deskStore.get().cards.get(cardId)
  if (!e || e.cardId !== cardId || !card) return
  last = at
  const slot = edgeSlotAt(at, view)
  if (slot !== lock) lock = null
  const min = KINDS[card.kind].min, s = view.k.s
  const hit = slot && !lock && !zoneLiveStore.get().snap ? { slot, box: edgeCell(slot, view, s, { w: min.w * s, h: min.h * s }, CARD_MAX * s) } : null
  if (hit?.slot === e.hit?.slot && view.w === e.view.w && view.h === e.view.h && s === e.view.k.s) return
  store.set({ cardId, view, hit })
}

export function closeEdge() {
  window.clearTimeout(timer)
  lock = last = null
  if (store.get()) store.set(null)
}

// 놓음: 미리보기가 있으면 그 칸으로. k = 놓는 순간의 카메라(CS4: 그때 화면으로 한 번만). true = 처리함
export function dropEdge(cardId: number, k: Cam): boolean {
  const e = store.get(), card = deskStore.get().cards.get(cardId), hash = deskStore.get().hash
  closeEdge()
  if (!e?.hit || e.cardId !== cardId || !card || !hash) return false
  void put(hash, card, e.hit.slot, e.hit.box, k)
  return true
}

const serverSlot = (k: EdgeSlot): SnapSlot => (k === 'c' ? 'full' : k) // 서버 칸 이름에 한가운데가 없음(자리는 준 값 그대로라 뜻만 다름)
async function put(hash: string, card: Card, slot: EdgeSlot, b: Box, k: Cam) {
  const min = KINDS[card.kind].min, pre = heldSize(card), x = Math.round((b.x - k.tx) / k.s), y = Math.round((b.y - k.ty) / k.s)
  // 크기 = 오른쪽·아래 끝을 반올림한 자리까지(크기를 따로 반올림하면 끝이 1px 넘칠 수 있음)
  const size = (end: number, at: number, least: number) => Math.min(CARD_MAX, Math.max(least, Math.round(end / k.s) - at))
  const r = { x, y, w: size(b.x + b.w - k.tx, x, min.w), h: size(b.y + b.h - k.ty, y, min.h) }
  applyCard({ ...card, ...r, snap: null, area: { key: SCREEN_KEY, slot: serverSlot(slot), preW: pre?.preW ?? card.w, preH: pre?.preH ?? card.h } })
  clearSnap() // 순서 의존: 새 크기를 넣은 뒤 끌어낸 표시를 지움(먼저 지우면 한 프레임 옛 칸 크기로 튐)
  try {
    const res = await deskApi.areaCards(hash, { key: SCREEN_KEY, items: [{ id: card.id, slot: serverSlot(slot), ...r }], free: [], front: card.id })
    res.cards.forEach(applyCard)
  } catch (e) {
    notify((e as CatchErrorResponse)?.message || '요청에 실패했습니다')
    void reload()
  }
}

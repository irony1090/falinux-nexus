import { useEffect, useRef, useState } from 'react'
import { DragSession, type DragPoint } from '@/common/util/dragSession'
import { createStore, type ReadStore } from '@/common/util/store'
import type { BoardHandle } from '@/board'
import type { DirEntry } from '@/feature/worker/api/worker.api'
import type { DeviceSpot } from '@/feature/worker/store/transfers'
import type { ClipNode } from '@/feature/folder/util/rules'
import type { Card, OpenCardRequest } from '../api/desk.api'
import { openFrom } from '../cardActs'
import { GRID, KINDS } from '../kinds'

// 카드 안 칸 끌기 공용 바탕 — F4-5a(끌기 바탕), vault REF-react-rework-f4.md "F4-5(끌기) 물음".
// 마우스 = 6px 움직이면 끌기 / 터치 = 0.5초 길게 눌러 들고 8px 움직이면 끌기(안 움직이고 떼면 체크, 칸끌기-A). 끌기-Q1(장비 칸) = 같은 길
// 놓을 곳 = ① 출발 카드 자기 목록(쓰는 쪽 ownJudge: 순서·머물러 넣기) ② 다른 카드의 놓을 곳(useDropTarget 등록) ③ 탁자 빈 곳 = 새 카드(F4-Q2(끌어서 새 카드))

export type DragPayload = { type: 'nodes'; nodes: ClipNode[] } | { type: 'entries'; src: DeviceSpot; entries: DirEntry[] }
export type NewCard = Omit<OpenCardRequest, 'parentId' | 'at'>

// 놓으면 일어날 일. cardId = 강조할 카드(null = 탁자 빈 곳), key = 그 카드 안 강조할 칸(칸 id 글자) 또는 'card'(카드 전체)
export interface Into {
  cardId: number | null
  key: string
  label: string // 칩 둘째 줄(→ 뒤 글자: "폴더 이름", "폴더 이름에 복사")
  run(): unknown
}

export interface DropTarget {
  cardId: number
  el(): HTMLElement | null // 이 카드에서 받는 영역(목록 몸통)
  judge(p: DragPayload, hit: Element, copy: boolean): Into | null
  land?(key: string): void // 받은 칸·카드 젤리
}

export interface DragChip {
  icon: string
  color: string // 테마 팔레트 이름(warning·primary·text)
  name: string
  more: number
}

export interface DragView {
  chip: DragChip | null
  to: string // 칩 둘째 줄
  into: { cardId: number | null; key: string } | null
  from: number | null // 출발 카드
  copy: boolean
}

const IDLE: DragView = { chip: null, to: '', into: null, from: null, copy: false }
const view = createStore<DragView>(IDLE)
export const dragView: ReadStore<DragView> = view
// 칩 자리는 따로 — 재발 방지(시험-F4-1(끄는 동안 느림)): 한 store에 두면 포인터가 움직일 때마다 구독한 카드 전부(500칸)가 다시 그려짐
const pos = createStore<DragPoint>({ x: 0, y: 0 })
export const dragPos: ReadStore<DragPoint> = pos

// ===== 탁자 보드(빈 곳에 놓을 때 좌표 바꾸기·가장자리 카메라 밀기) =====
let boardOf: () => BoardHandle | null = () => null
export const setDeskBoard = (get: () => BoardHandle | null) => void (boardOf = get)

// ===== 다른 카드의 놓을 곳 =====
const targets = new Set<DropTarget>()
export function useDropTarget(t: DropTarget | null) {
  const cur = useRef(t)
  cur.current = t
  const on = !!t
  const cardId = t?.cardId
  useEffect(() => {
    if (!on || cardId === undefined) return
    const proxy: DropTarget = {
      cardId,
      el: () => cur.current?.el() ?? null,
      judge: (p, hit, copy) => cur.current?.judge(p, hit, copy) ?? null,
      land: (k) => cur.current?.land?.(k),
    }
    targets.add(proxy)
    return () => void targets.delete(proxy)
  }, [on, cardId])
}

const HOLD_MS = 500
const LIFT_SLOP = 8 // 터치: 들린 뒤 이만큼 움직이면 끌기
const SCROLL_EDGE = 32 // 목록 위·아래 끝 이만큼 안이면 자동 스크롤
const SCROLL_SPEED = 12
const PAN_EDGE = 28 // 탁자 가장자리 이만큼 안이면 카메라 이동
const PAN_SPEED = 14

export interface CellDragOpts<T> {
  card: Card
  root(): HTMLElement | null // 출발 카드 목록 몸통(터치 스크롤 막기)
  group(t: T): T[] // 끌 칸들(선택 중이면 고른 전부, 끌기-Q4)
  chip(items: T[]): Omit<DragChip, 'more'>
  payload(items: T[]): DragPayload
  newCard(items: T[]): NewCard | null // 빈 곳에 놓으면 열 카드(없음 = 못 놓음, 끌기-Q2)
  check(t: T): void // 터치로 길게 눌렀다 안 움직이고 뗌
  // 자기 목록 위: undefined = 자기 목록 밖(다른 곳 판정으로), null = 놓을 곳 없음, Into = 넣기
  ownJudge?(pt: DragPoint, hit: Element | null, copy: boolean): Into | null | undefined
  begin?(items: T[]): void
  dropOwn?(): void // 넣기 없이 자기 목록에 놓음(순서 저장)
  dropped?(into: Into, copy: boolean, done: Promise<unknown>): void // 어디든 넣은 뒤(출발 칸 줄어들기·되살리기)
  end?(): void
}

export function useCellDrag<T>(o: CellDragOpts<T>) {
  const opts = useRef(o)
  opts.current = o
  const [lifted, setLifted] = useState<T | null>(null)
  const [active, setActive] = useState(false)
  const s = useRef({
    session: null as DragSession | null,
    wait: null as T | null,
    lift: null as DragPoint | null,
    items: [] as T[],
    payload: null as DragPayload | null,
    last: { x: 0, y: 0 } as DragPoint,
    into: null as Into | null,
    copy: false,
    raf: 0,
    pointer: 'mouse',
  }).current

  const judge = () => {
    if (!s.payload) return
    const o = opts.current
    const hit = document.elementFromPoint(s.last.x, s.last.y)
    let into: Into | null = null
    let landing = false
    const own = o.ownJudge?.(s.last, hit, s.copy)
    if (own !== undefined) into = own
    else if (hit && !hit.closest(`[data-board-item="${o.card.id}"]`)) {
      const t = [...targets].find((t) => t.cardId !== o.card.id && t.el()?.contains(hit))
      if (t) into = t.judge(s.payload, hit, s.copy)
      else if (!hit.closest('[data-board-item], [data-board-ui]') && hit.closest('[data-board-host]')) {
        const nc = o.newCard(s.items)
        const w = boardOf()?.clientToWorld(s.last)
        if (nc && w) {
          const at = { x: Math.round((w.x - 24) / GRID) * GRID, y: Math.round((w.y - 24) / GRID) * GRID }
          const size = KINDS[nc.kind].def
          boardOf()?.showLanding({ ...at, ...size })
          landing = true
          const parent = o.card
          into = { cardId: null, key: 'new', label: '새 카드로 열기', run: () => openFrom(parent, { ...nc, at }) }
        }
      }
    }
    if (!landing) boardOf()?.showLanding(undefined)
    s.into = into
    const cur = view.get()
    const to = into?.label ?? ''
    if (!cur.chip || (cur.to === to && cur.copy === s.copy && cur.into?.cardId === into?.cardId && cur.into?.key === into?.key)) return // 같으면 안 알림
    view.set({ ...cur, to, into: into && { cardId: into.cardId, key: into.key }, copy: s.copy })
  }

  // 목록 끝 자동 스크롤 + 탁자 가장자리 카메라 이동 — 움직였으면 다시 판정
  const tick = () => {
    if (!s.payload) return
    const p = s.last
    let moved = false
    const hit = document.elementFromPoint(p.x, p.y)
    const sc = hit?.closest<HTMLElement>('[data-board-scroll]')
    if (sc) {
      const r = sc.getBoundingClientRect()
      const d = p.y < r.top + SCROLL_EDGE ? p.y - (r.top + SCROLL_EDGE) : p.y > r.bottom - SCROLL_EDGE ? p.y - (r.bottom - SCROLL_EDGE) : 0
      if (d) {
        const before = sc.scrollTop
        sc.scrollTop += Math.sign(d) * Math.min(SCROLL_SPEED, (Math.abs(d) / SCROLL_EDGE) * SCROLL_SPEED)
        moved ||= sc.scrollTop !== before
      }
    }
    const host = document.querySelector<HTMLElement>('[data-board-host]')
    const board = boardOf()
    if (host && board) {
      const r = host.getBoundingClientRect()
      const k = (v: number) => Math.min(PAN_SPEED, (v / PAN_EDGE) * PAN_SPEED)
      const dx = p.x < r.left + PAN_EDGE ? k(r.left + PAN_EDGE - p.x) : p.x > r.right - PAN_EDGE ? -k(p.x - (r.right - PAN_EDGE)) : 0
      const dy = p.y < r.top + PAN_EDGE ? k(r.top + PAN_EDGE - p.y) : p.y > r.bottom - PAN_EDGE ? -k(p.y - (r.bottom - PAN_EDGE)) : 0
      if (dx || dy) {
        board.nudge(dx, dy)
        moved = true
      }
    }
    if (moved) judge()
    s.raf = requestAnimationFrame(tick)
  }

  const begin = (t: T, p: DragPoint) => {
    const o = opts.current
    const items = o.group(t)
    s.lift = null
    setLifted(null)
    s.items = items
    s.payload = o.payload(items)
    s.last = p
    s.copy = false
    o.begin?.(items)
    pos.set(p)
    view.set({ chip: { ...o.chip(items), more: items.length - 1 }, to: '', into: null, from: o.card.id, copy: false })
    setActive(true)
    document.documentElement.classList.add('cell-dragging')
    s.raf = requestAnimationFrame(tick)
    judge()
  }

  const end = () => {
    cancelAnimationFrame(s.raf)
    s.wait = null
    s.lift = null
    setLifted(null)
    if (s.payload) {
      s.payload = null
      s.items = []
      s.into = null
      boardOf()?.showLanding(undefined)
      view.set(IDLE)
      setActive(false)
      document.documentElement.classList.remove('cell-dragging')
      opts.current.end?.()
    }
  }

  const sessionOf = () => {
    if (s.session) return s.session
    const ses = new DragSession({ holdMs: HOLD_MS })
    ses.on('start', (p) => {
      if (!s.wait) return ses.cancel()
      if (!s.lift && s.pointer !== 'mouse') {
        s.lift = p // 터치 = 들기만, 움직여야 끌기
        setLifted(s.wait)
        return
      }
      begin(s.wait, p)
    })
    ses.on('move', (p) => {
      if (s.lift && s.wait && !s.payload) {
        if (Math.hypot(p.x - s.lift.x, p.y - s.lift.y) < LIFT_SLOP) return
        begin(s.wait, p)
      }
      if (!s.payload) return
      s.last = p
      pos.set(p)
      judge()
    })
    ses.on('drop', () => {
      const t = s.wait,
        into = s.into,
        dragging = !!s.payload
      if (s.lift && t && !dragging) {
        end()
        return opts.current.check(t)
      }
      if (into && into.cardId !== null) [...targets].find((x) => x.cardId === into.cardId)?.land?.(into.key)
      const o = opts.current,
        copy = s.copy
      const own = !into && dragging ? o.dropOwn : undefined
      end()
      if (into) {
        const done = Promise.resolve(into.run()) // 재발 방지: o.dropped?.(…, into.run())로 쓰면 dropped가 없을 때 run도 안 불림
        o.dropped?.(into, copy, done)
      }
      else own?.()
    })
    ses.on('cancel', end)
    s.session = ses
    return ses
  }

  // Ctrl은 끄는 중 바뀔 수 있다 — 넣기 대상을 다시 판정(칸Q4(Ctrl 복사))
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent | PointerEvent) => {
      const copy = e.ctrlKey || e.metaKey
      if (copy === s.copy) return
      s.copy = copy
      judge()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKey, true)
    window.addEventListener('pointermove', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keyup', onKey, true)
      window.removeEventListener('pointermove', onKey, true)
    }
    // judge는 ref만 읽음
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  // 터치 스크롤 막기는 터치 시작 전부터 비수동 리스너가 있어야 함 -> 목록 몸통에 미리
  const rootEl = o.root()
  useEffect(() => {
    if (!rootEl) return
    return sessionOf().blockTouch(rootEl)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootEl])
  useEffect(
    () => () => {
      s.session?.dispose()
      end()
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // 칸 pointerdown — 칸 안 버튼·라벨은 각자 동작
  const down = (e: React.PointerEvent, t: T) => {
    if ((e.target as Element).closest('button, a, input, [data-dg-lbl]')) return
    s.pointer = e.pointerType
    s.wait = t
    if (!sessionOf().down(e.nativeEvent)) s.wait = null
  }

  return { down, lifted, active, rejudge: judge }
}

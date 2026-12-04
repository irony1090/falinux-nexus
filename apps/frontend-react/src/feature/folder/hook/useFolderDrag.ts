import { mdiConsole, mdiFolder, mdiFolderAccount } from '@mdi/js'
import { useEffect, useRef, useState } from 'react'
import { alertDialog } from '@/common/dialog/dialog'
import type { DragPoint } from '@/common/util/dragSession'
import { useStoreSel } from '@/common/util/useStore'
import type { Card } from '@/feature/desk/api/desk.api'
import { dragView, useCellDrag, useDropTarget, type DragPayload, type Into } from '@/feature/desk/drag/cellDrag'
import { LEVEL } from '@/feature/desk/kinds'
import { invalidateNode, orderNodes, type NodeResponse } from '@/feature/node/api/node.api'
import { pasteNodes } from '../store/nodeOps'
import { levelOf, pasteBlock, toClip, type ClipMode, type ClipNode, type PasteDest } from '../util/rules'

// 폴더 칸 끌기 — F4-5b(폴더 칸 끌기). 원본 = Vue cellDrag.hook.ts(칸-2(node 칸 끌기)), 규칙 = REF-tile-drag.md 칸Q1~Q5
// 자기 목록: 칸 가장자리 = 순서 미리보기(칸이 비켜 감), 넣을 수 있는 폴더 칸 가운데에 0.6초 머묾 = 넣기. 다른 폴더 카드 = 그 폴더(칸 위면 그 칸)로 넣기
// 놓기 = 이동, Ctrl = 복사(넣기에만, 칸Q4(Ctrl 복사)). 빈 곳 = 폴더 하나면 새 폴더 카드(F4-Q2(끌어서 새 카드)), 스크립트는 못 놓음(끌기-Q2)
const DWELL_MS = 600
const LAND_ANIM_MS = 240 // 넣은 칸 줄어드는 시간(CSS dg-land와 같게)
const LAND_MS = 3000 // 넣은 칸 사라지는 표시를 목록이 다시 올 때까지 두는 최대 시간

export type CellDrag = 'slot' | 'lifted' | 'dwell' | 'into' | 'landing' | 'land'

interface Opts {
  card: Card
  root: HTMLElement | null // 스크롤 몸통
  list: readonly NodeResponse[] // 서버 순서
  here: PasteDest | null // 이 카드 폴더(경로를 아직 모르면 null). node.permission = 이 카드에서의 단계
  path: readonly NodeResponse[]
  canOrder: boolean // 이 목록 순서 바꾸기(편집 이상)
  group(n: NodeResponse): NodeResponse[] // 끌 칸들(선택 중이면 고른 전부)
  check(n: NodeResponse): void
  done?(mode: ClipMode, ids: number[]): void // 넣은 뒤(선택 끝내기 등)
}

const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i])
const modeOf = (copy: boolean): ClipMode => (copy ? 'copy' : 'cut')
const movable = (n: NodeResponse) => !n.ownerNickname // 남이 공유한 루트는 순서에 안 듦(칸Q3(루트 목록))

export function useFolderDrag(o: Opts) {
  const opts = useRef(o)
  opts.current = o
  const nodeId = o.here?.id ?? o.card.nodeId
  const destOf = (n: NodeResponse): PasteDest => ({ id: n.id, node: { ...n, permission: levelOf(opts.current.card.level, n.permission) }, path: [...opts.current.path, n] })
  const okInto = (mode: ClipMode, nodes: readonly ClipNode[], dest: PasteDest | null) => !!dest && !pasteBlock(mode, nodes, dest) && (dest.id === null ? opts.current.card.level : (dest.node?.permission ?? 0)) >= LEVEL.edit

  // ===== 보이는 순서 = 넣는 중 > 끄는 중 미리보기 > 저장 대기 > 서버 순서 =====
  const [preview, setPreview] = useState<number[] | null>(null)
  const [pending, setPending] = useState<number[] | null>(null)
  const [held, setHeld] = useState<readonly NodeResponse[] | null>(null)
  const [landing, setLanding] = useState<ReadonlySet<number>>(new Set())
  const [dwell, setDwell] = useState<number | null>(null)
  const [landed, setLanded] = useState<string | null>(null)
  const live = useRef({ base: [] as number[], order: [] as number[], moving: [] as number[], nodes: [] as ClipNode[], dwell: null as number | null, ready: null as number | null })
  const dwellTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const landTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const settled = useRef(false)

  const shown = (() => {
    if (held) return held
    const seq = preview ?? pending
    if (!seq) return o.list
    const byId = new Map(o.list.map((n) => [n.id, n]))
    const out = seq.map((id) => byId.get(id)).filter((n): n is NodeResponse => !!n)
    return out.length === o.list.length ? out : o.list // 그새 목록이 바뀌었으면 서버 것
  })()

  const release = () => {
    clearTimeout(landTimer.current)
    setHeld(null)
    setLanding(new Set())
  }
  const landingRef = useRef(landing)
  landingRef.current = landing
  useEffect(() => {
    setPending(null)
    if (settled.current && !o.list.some((n) => landingRef.current.has(n.id))) release()
  }, [o.list])
  useEffect(() => () => (clearTimeout(dwellTimer.current), clearTimeout(landTimer.current)), [])

  const clearDwell = () => {
    clearTimeout(dwellTimer.current)
    dwellTimer.current = undefined
    live.current.ready = null
    if (live.current.dwell !== null) {
      live.current.dwell = null
      setDwell(null)
    }
  }
  const setOrder = (next: number[]) => {
    if (same(next, live.current.order)) return
    live.current.order = next
    setPreview(next)
  }

  // moving을 빼고 target 앞(before)/뒤에. target 없음 = 순서에 드는 칸 맨 뒤
  const placeAt = (order: readonly number[], moving: readonly number[], target: number | null, before: boolean) => {
    const rest = order.filter((id) => !moving.includes(id))
    let at: number
    if (target === null) {
      const byId = new Map(opts.current.list.map((n) => [n.id, n]))
      at = rest.reduce((a, id, i) => (byId.get(id) && movable(byId.get(id)!) ? i + 1 : a), 0)
    } else at = rest.indexOf(target) + (before ? 0 : 1)
    const pick = order.filter((id) => moving.includes(id))
    return [...rest.slice(0, at), ...pick, ...rest.slice(at)]
  }

  // 배치 위치(offset, 비켜 가는 transform 무시)로 칸을 찾음 — 흔들림 방지 ①. 카드가 탁자 배율로 그려지므로 화면 px를 배율로 나눔
  const cellAt = (grid: HTMLElement, p: DragPoint) => {
    const r = grid.getBoundingClientRect()
    const k = grid.offsetWidth ? r.width / grid.offsetWidth : 1
    const x = (p.x - r.left) / k,
      y = (p.y - r.top) / k
    for (const c of grid.children) {
      const el = c as HTMLElement
      if (!el.dataset.nodeId) continue
      if (x >= el.offsetLeft && x < el.offsetLeft + el.offsetWidth && y >= el.offsetTop && y < el.offsetTop + el.offsetHeight) return { id: Number(el.dataset.nodeId), fx: (x - el.offsetLeft) / el.offsetWidth }
    }
    return x >= 0 && y >= 0 && x < grid.offsetWidth && y < grid.offsetHeight ? ('empty' as const) : null
  }

  // 넣기 실행: 받는 쪽(자기 카드 또는 다른 카드)이 만든 Into의 run
  const intoRun = (nodes: ClipNode[], destId: number | null, copy: boolean) => async () => {
    const done = await pasteNodes(modeOf(copy), nodes, destId)
    opts.current.done?.(modeOf(copy), done)
    return done
  }
  const intoOf = (n: NodeResponse | null, copy: boolean, nodes: ClipNode[]): Into | null => {
    const o = opts.current
    const dest = n ? destOf(n) : o.here
    if (!okInto(modeOf(copy), nodes, dest)) return null
    const name = n?.name ?? o.here?.node?.name ?? '기본'
    return { cardId: o.card.id, key: n ? String(n.id) : 'card', label: copy ? `${name}에 복사` : name, run: intoRun(nodes, dest!.id, copy) }
  }

  const drag = useCellDrag<NodeResponse>({
    card: o.card,
    root: () => opts.current.root,
    group: (n) => opts.current.group(n),
    chip: (items) => {
      const n = items[0]!
      return { icon: n.kind === 'FOLDER' ? (n.ownerNickname ? mdiFolderAccount : mdiFolder) : mdiConsole, color: n.kind === 'FOLDER' ? 'warning' : 'primary', name: n.name }
    },
    payload: (items): DragPayload => ({ type: 'nodes', nodes: items.map(toClip) }),
    newCard: (items) => (items.length === 1 && items[0]!.kind === 'FOLDER' && opts.current.card.level >= LEVEL.operate ? { kind: 'folder', nodeId: items[0]!.id } : null),
    check: (n) => opts.current.check(n),
    begin: (items) => {
      const base = opts.current.list.map((n) => n.id)
      live.current = { base, order: base, moving: items.map((n) => n.id), nodes: items.map(toClip), dwell: null, ready: null }
      setPreview(base)
    },
    ownJudge: (pt, hit, copy) => {
      const o = opts.current,
        l = live.current
      if (!hit || !o.root?.contains(hit)) {
        clearDwell()
        setOrder(l.base) // 목록 밖 = 원래 순서
        return undefined
      }
      const grid = o.root.querySelector<HTMLElement>('[data-folder-list]')
      const at = grid ? cellAt(grid, pt) : null
      const orderable = o.canOrder && l.moving.every((id) => o.list.some((c) => c.id === id && movable(c)))
      if (!at || (at === 'empty' && !orderable)) {
        clearDwell()
        return null
      }
      if (at === 'empty') {
        clearDwell()
        setOrder(placeAt(l.order, l.moving, null, false))
        return null
      }
      if (l.moving.includes(at.id)) {
        clearDwell() // 빈 자리 위 = 그대로 — 흔들림 방지 ②
        return null
      }
      const n = o.list.find((c) => c.id === at.id)
      if (!n) return null
      const folder = n.kind === 'FOLDER' && okInto(modeOf(copy), l.nodes, destOf(n))
      // 넣을 수 있는 폴더 = 가장자리 ¼만 순서, 가운데 = 머물면 넣기 / 그 밖 = 반씩 앞·뒤
      const zone = folder ? (at.fx < 0.25 ? 'before' : at.fx > 0.75 ? 'after' : 'center') : at.fx < 0.5 ? 'before' : 'after'
      if (zone === 'center') {
        if (l.ready === n.id) return intoOf(n, copy, l.nodes)
        if (l.dwell === n.id) return null
        clearDwell()
        l.dwell = n.id
        setDwell(n.id)
        dwellTimer.current = setTimeout(() => {
          if (live.current.dwell !== n.id) return
          live.current.ready = n.id
          // 빈 자리는 원래 자리로 — 단 그러면 이 폴더 칸이 커서 밑에서 비켜 나가는 때는 그대로
          if (live.current.base.indexOf(n.id) === live.current.order.indexOf(n.id)) setOrder(live.current.base)
          drag.rejudge()
        }, DWELL_MS)
        return null
      }
      clearDwell()
      if (!orderable || !movable(n)) return null
      setOrder(placeAt(l.order, l.moving, n.id, zone === 'before'))
      return null
    },
    dropOwn: () => {
      const l = live.current
      if (same(l.order, l.base)) return
      const first = l.order.findIndex((id) => l.moving.includes(id))
      const ids = l.order.filter((id) => l.moving.includes(id))
      setPending(l.order)
      const parentId = nodeId ?? null
      orderNodes(parentId, ids, l.order[first - 1] ?? null)
        .catch((e: { message?: string }) => {
          setPending(null)
          void alertDialog(e?.message || '순서를 바꾸지 못했습니다', { tone: 'error' })
        })
        .finally(() => invalidateNode({ id: ids[0]!, parentId }))
    },
    // 옮겨 가는 칸은 줄어들며 사라지고(넣는 동안 놓을 때 목록 그대로), 못 옮긴 칸은 되살림 — 칸Q5(애니메이션)
    dropped: (_into, copy, done) => {
      if (copy) return
      const ids = live.current.moving
      clearTimeout(landTimer.current)
      setHeld(shownRef.current)
      setLanding(new Set(ids))
      settled.current = false
      landTimer.current = setTimeout(release, LAND_MS)
      void Promise.all([done, new Promise((r) => setTimeout(r, LAND_ANIM_MS))]).then(([res]) => {
        const moved = Array.isArray(res) ? (res as number[]) : []
        const left = new Set(ids.filter((id) => moved.includes(id)))
        setLanding(left)
        settled.current = true
        if (!opts.current.list.some((n) => left.has(n.id))) release()
      })
    },
    end: () => {
      clearDwell()
      setPreview(null)
    },
  })
  const shownRef = useRef(shown)
  shownRef.current = shown

  // 다른 카드에서 끌어온 칸을 받음: 폴더 칸 위면 그 폴더, 아니면 이 카드 폴더
  useDropTarget({
    cardId: o.card.id,
    el: () => opts.current.root,
    judge: (p, hit, copy) => {
      if (p.type !== 'nodes') return null // 끌기-Q3(섞인 놓기) = 막음
      const row = hit.closest<HTMLElement>('[data-node-kind="FOLDER"]')
      const n = row ? opts.current.list.find((c) => c.id === Number(row.dataset.nodeId)) : undefined
      return (n && !p.nodes.some((d) => d.id === n.id) && intoOf(n, copy, p.nodes)) || intoOf(null, copy, p.nodes)
    },
    land: (key) => {
      setLanded(null) // 같은 칸에 연달아 넣어도 다시 튀게 한 프레임 비움
      requestAnimationFrame(() => setLanded(key))
      setTimeout(() => setLanded((k) => (k === key ? null : k)), 600)
    },
  })

  const intoKey = useStoreSel(dragView, (v) => (v.into?.cardId === o.card.id ? v.into.key : null))
  const mine = useStoreSel(dragView, (v) => v.from === o.card.id)
  const moving = mine ? live.current.moving : []

  const dragOf = (n: NodeResponse): CellDrag | undefined => {
    const k = String(n.id)
    if (landing.has(n.id)) return 'landing'
    if (intoKey === k) return 'into'
    if (mine && moving.includes(n.id)) return 'slot'
    if (drag.lifted?.id === n.id) return 'lifted'
    if (dwell === n.id) return 'dwell'
    if (landed === k) return 'land'
    return undefined
  }

  return { down: drag.down, shown, dragOf, cardInto: intoKey === 'card', active: drag.active }
}

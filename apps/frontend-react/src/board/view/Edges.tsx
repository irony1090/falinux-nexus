import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { arrowPath, clampRect, endClip, route } from '../core/route'
import type { BoardEdge, EdgeEnd, LineStyle, Pt, Rect } from '../core/types'
import { flatten, type BoardLook } from './look'
import { setWinTip, winArrowK } from './winAnim'

// 연결선 층. 앵커 위치는 그려진 DOM에서 재므로 렌더 뒤에 path를 직접 고친다(프로토 Links.tsx 방식).
// PF3: memo라 카메라가 움직여도 다시 재지 않음 -> 카드 안 내용 크기가 바뀌어 앵커가 옮겨 가는 건 ResizeObserver로 잰다

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
// 선은 화살표 길이의 이만큼 앞에서 끝남(점선이 꼭짓점 밖으로 안 나감). 그 자리 화살표 반폭 0.35 x 9 = 3.15 > hot 반굵기 1.6이라 이음매 안 보임
const ARROW_IN = 0.7
// clipEnds 클립 테두리 = 양 끝 항목을 감싼 사각형 + 이만큼(시작점 원·선 굵기). 곡선은 제어점이 160까지 바깥으로 나감(route의 k)
const CLIP_PAD = 8, CLIP_PAD_CURVE = 176
// visibility: hidden도 offsetParent는 있음 -> checkVisibility(없는 브라우저는 offsetParent만)
const shown = (el: HTMLElement) => !!el.offsetParent && (el.checkVisibility?.({ visibilityProperty: true }) ?? true)
const anchorIn = (item: HTMLElement, a: string | readonly string[]) => {
  for (const k of typeof a === 'string' ? [a] : a) {
    const el = item.querySelector<HTMLElement>(`[data-board-anchor="${CSS.escape(k)}"]`)
    if (el && shown(el)) return el
  }
}

interface Props {
  edges: readonly BoardEdge[]
  rects: ReadonlyMap<string, Rect> // 보드 좌표(끌기·크기 조절 중 값 포함)
  world: RefObject<HTMLDivElement | null>
  scale(): number // 지금 그려진 배율(앵커의 화면 거리 -> 보드 거리)
  style: LineStyle
  focus: ReadonlySet<string> // 이 항목에 닿는 선만 진하게(REF-table-ui.md 9절)
  look: BoardLook['edge']
  bg: string // 흐린 선 색을 섞을 바탕색
  z?: number // 층 순서(카드 위에 그릴 때)
  clipEnds?: boolean // 양 끝 항목 사각형 안 구간을 가림(카드 위 층에서 글자 위로 지나가지 않게)
  moveMs?: number // 앵커가 없다가 생기면(카드 내용이 늦게 옴) 출발점을 이 시간 동안 옮김
}

const easeOut = (t: number) => 1 - (1 - t) ** 3
const GROW_STEPS = 48 // WA 그리는 중 선 = 경로 위 점들을 이은 꺾은선(점선 무늬를 그대로 쓰려고)

// WA: 선을 처음부터 k만큼만(창 열림 = 화살표가 먼저 창까지 그려짐, 닫힘 = 거꾸로). 화살표는 그린 끝에 붙음
function drawPart(path: SVGPathElement, head: Element, d: string, k: number, gap: number, size: number, dir0: Pt): Pt {
  path.setAttribute('d', d)
  const L = path.getTotalLength(), at = L * k
  const pts = Array.from({ length: GROW_STEPS + 1 }, (_, i) => path.getPointAtLength((at * i) / GROW_STEPS))
  const q = pts[GROW_STEPS], b = path.getPointAtLength(Math.max(0, at - 2)), n = Math.hypot(q.x - b.x, q.y - b.y)
  const dir = n > 0.01 ? { x: (q.x - b.x) / n, y: (q.y - b.y) / n } : dir0
  path.setAttribute('d', 'M' + pts.map((p) => `${p.x},${p.y}`).join(' L'))
  head.setAttribute('d', arrowPath({ x: q.x + dir.x * gap, y: q.y + dir.y * gap }, dir, size))
  return q
}

export const Edges = memo(function Edges({ edges, rects, world, scale, style, focus, look, bg, z, clipEnds, moveMs = 0 }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const uid = useId()
  const clipId = (id: string) => `bc${uid}${id}`.replace(/[^a-zA-Z0-9_-]/g, '_') // url(#..)에 그대로 쓸 수 있는 글자만
  const clipPad = style === 'curve' ? CLIP_PAD_CURVE : CLIP_PAD
  // hot 점선은 시작점 -> 끝점 방향으로 흐름(dashoffset 한 마디 -> 0). 움직임 줄이기 설정이면 멈춘 점선
  const period = look.dashHot.split(/[\s,]+/).map(Number).filter((n) => n > 0).reduce((a, b) => a + b, 0)
  const flow = period > 0 && look.flowMs > 0 ? `board-edge-flow-${period}` : undefined
  const faintCol = useMemo(() => ({ solid: flatten(look.color, bg, look.faint), dashed: flatten(look.colorDashed, bg, look.faint) }), [look, bg])
  // 선마다 출발점(항목 기준 offset): 앵커 없이 나간 자리를 기억했다가 앵커가 생기면 거기서 앵커로 옮김(툭 끊기는 이동 금지). 앵커끼리 옮겨 가는 것(안 스크롤)은 그대로
  const starts = useRef(new Map<string, { bare?: Pt; from?: Pt; t0?: number; part?: boolean }>())
  const raf = useRef(0)

  const layout = (onlyEl = false) => {
    // 재발 방지: 보드와 같은 커밋에 처음 그려지면 부모 world ref가 아직 비어 있음(자식 layout effect가 부모 ref보다 먼저).
    // w는 앵커 재기에만 쓰므로 없어도 선은 그리고, 앵커 선은 아래 ResizeObserver 첫 호출이 다시 잰다
    const w = world.current, g = svg.current
    if (!g) return
    // GP-0: svg = 보드 (0,0)의 1px -> 화면 원점·배율(창 안 보드면 부모 배율 포함). DOM 끝(fromEl·toEl)을 보드 좌표로
    const o = g.getBoundingClientRect(), k0 = o.width || scale()
    let animating = false
    const toBoard = (r: DOMRect): Rect => ({ x: (r.left - o.left) / k0, y: (r.top - o.top) / k0, w: r.width / k0, h: r.height / k0 })
    const endRect = (f: (() => EdgeEnd | undefined) | undefined): Rect | undefined => {
      const x = f?.()
      if (!x?.el?.isConnected) return
      const r = toBoard(x.el.getBoundingClientRect())
      return x.clip?.isConnected ? clampRect(r, toBoard(x.clip.getBoundingClientRect())) : r
    }
    for (const e of edges) {
      const byEl = !!(e.fromEl || e.toEl)
      if (onlyEl && !byEl) continue
      const el = g.querySelector(`g[data-k="${CSS.escape(e.id)}"]`)
      const A = (e.fromEl && endRect(e.fromEl)) || rects.get(e.from)
      let B = (e.toEl && endRect(e.toEl)) || rects.get(e.to)
      const toW = e.toEl?.()?.el, grow = toW ? winArrowK(toW) : undefined // WA: 창으로 들어가는 선 = 창 연출 시간표대로 그림
      if (byEl) el?.setAttribute('visibility', A && B && grow !== 0 ? 'visible' : 'hidden') // 끝 요소가 없어진 사이(창 닫힘) 옛 선이 남지 않게
      if (!el || !A || !B) continue
      if (e.toAnchor && w) {
        const item = w.querySelector<HTMLElement>(`[data-board-item="${CSS.escape(e.to)}"]`)
        const an = item && anchorIn(item, e.toAnchor)
        if (item && an) {
          const ir = item.getBoundingClientRect(), ar = an.getBoundingClientRect(), k = ir.width / (item.offsetWidth || 1) || scale() // 화면 px / 보드 px(창 안 보드면 부모 배율 포함, GT1)
          B = { x: B.x + (ar.left - ir.left) / k, y: B.y + (ar.top - ir.top) / k, w: ar.width / k, h: ar.height / k } // 항목 안 작은 요소의 사각형(보드 좌표)
        }
      }
      let P: Pt | undefined
      if (e.anchor && w) {
        const item = w.querySelector<HTMLElement>(`[data-board-item="${CSS.escape(e.from)}"]`)
        const an = item && anchorIn(item, e.anchor)
        if (item && an) {
          const ir = item.getBoundingClientRect(), ar = an.getBoundingClientRect(), k = ir.width / (item.offsetWidth || 1) || scale() // 화면 px / 보드 px(창 안 보드면 부모 배율 포함, GT1)
          // 안쪽 스크롤로 앵커가 카드 밖에 있어도 선은 카드 가장자리 안에서 나간다
          P = { x: A.x + (ar.left - ir.left + ar.width / 2) / k, y: A.y + clamp((ar.top - ir.top + ar.height / 2) / k, 12, A.h - 12) }
        }
      }
      const st = starts.current.get(e.id) ?? {}
      starts.current.set(e.id, st)
      if (e.anchor && P && st.bare && moveMs > 0) (st.from = st.bare, st.t0 = performance.now(), (st.bare = undefined))
      if (P && st.from && st.t0 !== undefined) {
        const t = (performance.now() - st.t0) / moveMs
        if (t >= 1) st.from = st.t0 = undefined
        else {
          const k = easeOut(t), to = { x: P.x - A.x, y: P.y - A.y }
          P = { x: A.x + st.from.x + (to.x - st.from.x) * k, y: A.y + st.from.y + (to.y - st.from.y) * k }
          animating = true
        }
      }
      const R = route(A, B, style, P, look.arrow * ARROW_IN)
      if (e.anchor && !P) st.bare = { x: R.s.x - A.x, y: R.s.y - A.y }
      const [path, dot, head, end] = Array.from(el.children)
      if (toW) setWinTip(toW, R.e)
      if (grow !== undefined && grow < 1) {
        st.part = true
        const q = drawPart(path as SVGPathElement, head, R.d, grow, look.arrow * ARROW_IN, look.arrow, R.dir)
        dot.setAttribute('cx', `${R.s.x}`)
        dot.setAttribute('cy', `${R.s.y}`)
        end.setAttribute('cx', `${q.x}`)
        end.setAttribute('cy', `${q.y}`)
        continue
      }
      if (onlyEl && !st.part && path.getAttribute('d') === R.d) continue // 매 프레임 = 바뀐 것만 씀
      st.part = false
      path.setAttribute('d', R.d)
      dot.setAttribute('cx', `${R.s.x}`)
      dot.setAttribute('cy', `${R.s.y}`)
      head.setAttribute('d', arrowPath(R.e, R.dir, look.arrow))
      end.setAttribute('cx', `${R.e.x}`)
      end.setAttribute('cy', `${R.e.y}`)
    }
    if (animating && !raf.current) raf.current = requestAnimationFrame(() => ((raf.current = 0), L.current()))
  }
  const L = useRef(layout)
  L.current = layout
  useEffect(() => () => cancelAnimationFrame(raf.current), [])
  useLayoutEffect(() => layout())
  // GP-0: DOM 끝 선은 매 프레임(창 이동·창 안 카메라·글라이드는 이 보드 렌더를 안 거침)
  const live = edges.some((e) => e.fromEl || e.toEl)
  useEffect(() => {
    if (!live) return
    let id = 0
    const tick = () => (L.current(true), (id = requestAnimationFrame(tick)))
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [live])
  // 안쪽 스크롤 때 앵커 위치가 바뀜(scroll은 버블링 안 됨 = 캡처)
  useEffect(() => {
    const w = world.current
    if (!w) return
    const on = () => L.current()
    w.addEventListener('scroll', on, true)
    return () => w.removeEventListener('scroll', on, true)
  }, [world])
  // 앵커를 가진 카드의 내용 크기(스크롤 칸 안 내용 포함)가 바뀌면 다시 잼(예: 사진이 늦게 읽혀 글귀가 내려감)
  useEffect(() => {
    const w = world.current
    if (!w || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => L.current())
    for (const id of new Set(edges.flatMap((e) => [...(e.anchor ? [e.from] : []), ...(e.toAnchor ? [e.to] : [])]))) {
      const item = w.querySelector<HTMLElement>(`[data-board-item="${CSS.escape(id)}"]`)
      if (!item) continue
      ro.observe(item)
      item.querySelectorAll('[data-board-scroll] > *').forEach((el) => ro.observe(el))
    }
    return () => ro.disconnect()
  }, [edges, world])

  return (
    <svg ref={svg} width={1} height={1} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none', zIndex: z }}>
      {flow && <style>{`@keyframes ${flow}{from{stroke-dashoffset:${period}}to{stroke-dashoffset:0}}@media (prefers-reduced-motion: reduce){[data-board-flow]{animation:none!important}}`}</style>}
      {clipEnds && (
        <defs>
          {/* 재발 방지(E1): <mask>는 칠할 때마다 선 개수만큼 따로 그려 선택 중 끌기·확대가 멎었다(선 40개 = 100배) -> 도형 클립(clipPath).
              클립 테두리는 선 크기만큼만: 크게 잡으면 선이 따로 합성될 때 그 크기의 레이어가 생긴다. vault REF-util-board-edge-clip.md */}
          {edges.map((e) => {
            const A = rects.get(e.from), B = rects.get(e.to)
            return A && B && (
              <clipPath key={e.id} id={clipId(e.id)} clipPathUnits="userSpaceOnUse">
                <path clipRule="evenodd" d={endClip(A, B, clipPad)} />
              </clipPath>
            )
          })}
        </defs>
      )}
      {edges.map((e) => {
        const on = e.hot || focus.has(e.from) || focus.has(e.to)
        const faint = !on && (focus.size > 0 || !!e.dim)
        const col = on ? look.colorOn : faint ? (e.dashed ? faintCol.dashed : faintCol.solid) : e.dashed ? look.colorDashed : look.color
        return (
          <g key={e.id} data-k={e.id} data-on={on ? '' : undefined} data-faint={faint ? '' : undefined} clipPath={clipEnds && rects.has(e.from) && rects.has(e.to) ? `url(#${clipId(e.id)})` : undefined}>
            <path
              fill="none" stroke={col} strokeWidth={e.hot ? look.widthHot : on ? look.widthOn : look.width}
              strokeDasharray={e.hot && period > 0 ? look.dashHot : e.dashed ? look.dash : undefined}
              data-board-flow={e.hot && flow ? '' : undefined} style={e.hot && flow ? { animation: `${flow} ${look.flowMs}ms linear infinite` } : undefined}
            />
            <circle r={look.dot} fill={col} />
            <path fill={col} />
            <circle r={look.dotEnd} fill={col} />
          </g>
        )
      })}
    </svg>
  )
})

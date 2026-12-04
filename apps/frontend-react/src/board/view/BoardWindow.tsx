import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode, type RefObject } from 'react'
import { insetCss, RESIZE_IN, RESIZE_ZONE, resizeCorner, winStartInset, type Corner } from '../core/place'
import type { Pt, Rect } from '../core/types'
import { PressRelayCtx, type PressRelay } from './Press'
import { setWinAnim, WIN_ANIM, winTip } from './winAnim'

// GT1 탁자 위 창: 바깥 보드의 over 층(보드 좌표)에 얹혀 확대·축소를 따라감. 몸 안 작은 보드는 부모 배율을 스스로 보정(core/scale.ts)
// 이동 = 머리 칸(head)·data-win-move 요소(컨트롤 제외)를 끎, 크기 = 네 꼭짓점 바깥 zone을 끎(WF-D1, 카드 CH1과 같음), 누르면 onRaise. 겉모양·내용은 사용처(children). 설계 = vault REF-table-gt-window.md

// PW-0: 머리 칸 DOM. 내용 쪽 머리 부품이 여기로 portal(머리 내용은 창 내용이 가진 상태로 정해지므로)
const HeadSlot = createContext<HTMLElement | null>(null)
/** 창 안이면 머리 칸 요소, 아니면 null */
export const useWinHead = () => useContext(HeadSlot)
const Closing = createContext(false)
/** WA: 이 창이 닫힘 연출 중(내용의 Esc 등 키 처리를 끌 때) */
export const useWinClosing = () => useContext(Closing)

/** x·y·w·h = 보드 좌표, u = 창 1px의 보드 크기(열 때 1/배율 -> 그때 화면에서 보통 크기, 그 뒤 탁자 배율을 따라감) */
export interface WinRect extends Rect { u: number }

export interface BoardWindowProps {
  rect: WinRect
  z: number
  onRect(r: WinRect): void // 이동·크기 조절이 끝났을 때
  onLive?(r: WinRect | undefined): void // 끄는 중 자리(창 px 아님, 보드 좌표). 끝나면 undefined(onRect 뒤)
  onRaise?(): void // 창 안을 누름(GT-D8 맨 위로)
  min?: { w: number; h: number } // 창 px
  from?: Rect // 열림 연출: 이 보드 사각형(부모)에서 커짐(GT-D7, WA 시작 모양 = core/place winStartInset)
  arrow?: boolean // WA: 부모에서 이음선이 들어옴 = 화살표가 먼저 그려지고(arrowMs) 그 끝에서 드러남
  ms?: number // 연출 전체 시간(화살표 포함)
  arrowMs?: number
  closing?: boolean // WA: 열림을 거꾸로 돌린 뒤 onGone. 다시 false = 거기서 다시 열림
  onGone?(): void
  shake?: number // 값이 바뀔 때마다 살짝 흔듦(GT-D9 이미 열린 창 알림)
  head?: number // PW-0 머리 칸 높이(창 px). 주면 위에 칸을 두고 내용 크기에서 뺌
  bodyZoom?: { minW: number } // IC2: 몸 위 핀치·휠·두 번 탭 유지 끌기 = 창 크기(내용 비율 유지, 기준점 = 손가락 가운데, 폭 하한 = 창 px), 한 손가락 끌기 = 옮기기
  style?: CSSProperties // 창 몸(창 px 칸)의 겉모양
  shadow?: CSSProperties // WF-D6 창 몸 아래 그림자 층 겉모양(몸은 clip-path라 자기 그림자가 잘림)
  frame?: CSSProperties // 머리·내용 위에 덮는 테두리 층(눌림 없음)
  attrs?: Record<string, string> // data-* 등 창 바깥 칸에 붙일 속성
  label: string
  children: ReactNode | ((size: { w: number; h: number }) => ReactNode) // 함수 = 끄는 중에도 지금 내용 크기(창 px, 머리 칸 뺌)를 받음(PW-1 ③)
}

const NO_MOVE = 'button, input, select, textarea, a[href], label, [contenteditable=""], [contenteditable="true"]'
const TAP = 6 // 화면 px, 이보다 덜 움직이고 뗀 머리 누름 = 탭(안 옮김)
const ZONE_START = 8 // 화면 px, zone을 누르고 이만큼 넘게 움직여야 크기(카드 zone과 같음). 그 전에 떼면 누름(onRaise)만
const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se']
const ZONE = `calc(${2 * RESIZE_ZONE}px / var(--board-s, 1))`, ZONE_OUT = `calc(${-RESIZE_ZONE}px / var(--board-s, 1))`

export function BoardWindow(p: BoardWindowProps) {
  const root = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [slot, setSlot] = useState<HTMLDivElement | null>(null)
  const [live, setLive] = useState<WinRect>()
  const r = live ?? p.rect
  const op = useRef<{ kind: 'move' | Corner; x: number; y: number; k: number; r0: WinRect; on: boolean; g: boolean } | null>(null) // g = 잡기 표시를 띄움(GR3)
  const shadowEl = useRef<HTMLDivElement>(null)
  const anim = useRef<Animation[]>([])
  const onGone = useRef(p.onGone)
  onGone.current = p.onGone
  const total = p.ms ?? WIN_ANIM.arrowMs + WIN_ANIM.revealMs, aMs = p.arrow ? Math.min(p.arrowMs ?? WIN_ANIM.arrowMs, total) : 0
  // WA 시간표 하나 = 창 몸 clip + 그림자. 닫힘 = 같은 애니메이션을 거꾸로(재생 중이면 그 자리에서 돌아섬). 이음선은 winArrowK로 같은 시간을 읽음
  const play = (tip?: Pt) => {
    const b = body.current, f = p.from, el = root.current
    if (!b || !f || !el) return
    const st = insetCss(winStartInset(f, latest.current, !!p.arrow, tip)), full = 'inset(0px 0px 0px 0px)', a = aMs / total
    const kf = (from: string | number, to: string | number, k: 'clipPath' | 'opacity') =>
      a > 0 ? [{ [k]: from, offset: 0 }, { [k]: from, offset: a, easing: 'ease-out' }, { [k]: to, offset: 1 }] : [{ [k]: from, easing: 'ease-out' }, { [k]: to }]
    const opt = { duration: total, fill: 'both' as const }
    anim.current = [b.animate(kf(st, full, 'clipPath'), opt), ...(shadowEl.current ? [shadowEl.current.animate(kf(0, 1, 'opacity'), opt)] : [])]
    const main = anim.current[0]
    setWinAnim(el, { anim: main, arrowMs: aMs })
    main.onfinish = () => {
      if (main.playbackRate < 0) return onGone.current?.()
      anim.current.forEach((x) => x.cancel()) // 열림 끝 = 평소 모양(style)으로
      anim.current = []
      setWinAnim(el)
    }
    return main
  }
  const still = () => !p.from || !total || matchMedia('(prefers-reduced-motion: reduce)').matches
  useLayoutEffect(() => void (!still() && play()), []) // 첫 칠하기 전에 시작 모양
  useEffect(() => {
    const main = anim.current[0]
    if (!p.closing) {
      if (main && main.playbackRate < 0) anim.current.forEach((x) => x.reverse()) // 닫는 중 다시 열림
      return
    }
    if (still()) return void onGone.current?.()
    if (main && main.playState === 'running') return void anim.current.forEach((x) => x.reverse()) // 열리는 중 닫힘 = 그 자리에서 돌아섬
    const n = play(root.current ? winTip(root.current) : undefined) // 열린 창 = 지금 자리·화살표 끝 기준으로 다시 만들어 끝에서부터 거꾸로
    if (!n) return void onGone.current?.()
    anim.current.forEach((x) => ((x.currentTime = total), x.reverse()))
  }, [p.closing])
  const shake0 = useRef(p.shake)
  useEffect(() => {
    if (p.shake === shake0.current) return
    shake0.current = p.shake
    body.current?.animate([{ translate: '0 0' }, { translate: '-8px 0' }, { translate: '8px 0' }, { translate: '-5px 0' }, { translate: '0 0' }], { duration: 360, easing: 'ease-out' })
  }, [p.shake])

  const start = (kind: 'move' | Corner, e: RPointerEvent<HTMLDivElement>) => {
    const el = root.current
    if (!el) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    // 화면 px / 보드 px(지금 바깥 배율). 창 바깥 칸의 레이아웃 크기 = 보드 좌표 크기
    const k = el.getBoundingClientRect().width / (el.offsetWidth || 1) || 1
    op.current = { kind, x: e.clientX, y: e.clientY, k, r0: r, on: kind === 'move', g: false }
    ring?.start({ x: e.clientX, y: e.clientY }) // GR3 창 머리·꼭짓점 누름 = 기본 고리
  }
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const o = op.current
    if (!o) return
    if (!o.on) {
      if (Math.hypot(e.clientX - o.x, e.clientY - o.y) <= ZONE_START) return
      o.on = true
    }
    const c = { x: e.clientX, y: e.clientY }
    if (o.g) ring?.grabMove(c)
    else if (Math.hypot(c.x - o.x, c.y - o.y) > (o.kind === 'move' ? TAP : ZONE_START)) (o.g = true), ring?.grab(c, o.kind) // GR2 옮기기 = 꺾쇠 4개, 꼭짓점 = 대각선 2개
    const dx = (e.clientX - o.x) / o.k, dy = (e.clientY - o.y) / o.k, a = o.r0
    const n = o.kind === 'move' ? { ...a, x: a.x + dx, y: a.y + dy } : resizeCorner(a, o.kind, dx, dy, (p.min?.w ?? 160) * a.u, (p.min?.h ?? 120) * a.u)
    setLive(n)
    p.onLive?.(n)
  }
  const end = (e: RPointerEvent<HTMLDivElement>) => {
    const o = op.current
    if (!o) return
    op.current = null
    const tap = o.kind === 'move' && Math.hypot(e.clientX - o.x, e.clientY - o.y) < TAP && e.type === 'pointerup'
    if (o.g) ring?.grabEnd()
    else if (tap) ring?.tap()
    else ring?.cancel()
    if (live && !tap) p.onRect(live)
    setLive(undefined)
    if (live) p.onLive?.(undefined)
  }
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const t = e.target instanceof Element ? e.target : null
    const mv = t?.closest('[data-win-move]'), host = t?.closest('[data-board-host]') // 창 몸 안 보드는 그 보드가
    if (!mv || !root.current?.contains(mv) || t?.closest(NO_MOVE) || (host && root.current.contains(host))) return
    start('move', e)
  }

  const latest = useRef(r)
  latest.current = r
  const zoomBody = useRef<HTMLDivElement>(null)
  const ring = useContext(PressRelayCtx)
  useBodyZoom(zoomBody, root, latest, p.bodyZoom, p.head ?? 0, (n) => (setLive(n), p.onLive?.(n)), (n) => (p.onRect(n), setLive(undefined), p.onLive?.(undefined)), ring)

  const W = r.w / r.u, H = r.h / r.u, HD = p.head ?? 0
  return (
    <div
      ref={root} data-board-ui="" data-board-window="" role="dialog" aria-label={p.label} {...p.attrs}
      onPointerDownCapture={() => p.onRaise?.()} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      data-win-closing={p.closing ? '' : undefined}
      style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, zIndex: p.z, pointerEvents: p.closing ? 'none' : 'auto', touchAction: 'none' }}
    >
      {/* WF-D1 바깥 zone: 창 몸보다 DOM에서 먼저 = 안쪽은 몸이 가림(안쪽 8px = 아래 data-win-corner-in). 크기는 화면 px 고정이라 보드가 주는 --board-s로 나눔(카메라만 바뀌면 창을 다시 안 그림) */}
      {CORNERS.map((c) => (
        <div
          key={c} role="separator" aria-label={`${p.label} 크기 조절`} data-win-corner={c} onPointerDown={(e) => (e.pointerType !== 'mouse' || e.button === 0) && start(c, e)}
          style={{ position: 'absolute', [c[1] === 'w' ? 'left' : 'right']: ZONE_OUT, [c[0] === 'n' ? 'top' : 'bottom']: ZONE_OUT, width: ZONE, height: ZONE, cursor: c === 'nw' || c === 'se' ? 'nwse-resize' : 'nesw-resize', touchAction: 'none' }}
        />
      ))}
      {p.shadow && <div ref={shadowEl} data-win-shadow="" style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, transform: `scale(${r.u})`, transformOrigin: '0 0', pointerEvents: 'none' }}><div style={{ position: 'absolute', inset: 0, ...p.shadow }} /></div>}
      <div
        ref={body}
        style={{
          position: 'absolute', left: 0, top: 0, width: W, height: H, transform: `scale(${r.u})`, transformOrigin: '0 0', boxSizing: 'border-box',
          clipPath: 'inset(0 0 0 0)', ...p.style,
        }}
      >
        {HD > 0 && <div ref={setSlot} data-win-move="" data-win-head="" style={{ position: 'absolute', left: 0, top: 0, width: W, height: HD, cursor: 'move' }} />}
        <div ref={zoomBody} style={{ position: 'absolute', left: 0, top: HD, width: W, height: H - HD, isolation: 'isolate' }}>{/* 내용 안 z-index가 테두리 층을 넘지 않게 */}
          <Closing.Provider value={!!p.closing}><HeadSlot.Provider value={slot}>{typeof p.children === 'function' ? p.children({ w: W, h: H - HD }) : p.children}</HeadSlot.Provider></Closing.Provider>
        </div>
        {p.frame && <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', boxSizing: 'border-box', zIndex: 2, ...p.frame }} />}
      </div>
      {/* WF-Q6 안쪽 zone: 화면 가장자리에 붙은 창도 잡게. 몸 위라 DOM에서 뒤 */}
      {CORNERS.map((c) => {
        const side = `min(calc(${RESIZE_IN}px / var(--board-s, 1)), ${RESIZE_IN * r.u}px)`
        return <div key={'in' + c} data-win-corner-in={c} onPointerDown={(e) => (e.pointerType !== 'mouse' || e.button === 0) && start(c, e)} style={{ position: 'absolute', [c[1] === 'w' ? 'left' : 'right']: 0, [c[0] === 'n' ? 'top' : 'bottom']: 0, width: side, height: side, cursor: c === 'nw' || c === 'se' ? 'nwse-resize' : 'nesw-resize', touchAction: 'none' }} />
      })}
    </div>
  )
}

const DBL_MS = 300, DBL_TOL = 40, DT_GAIN = 0.01, WHEEL_GAIN = 0.0022, TRACKPAD_GAIN = 0.01, WHEEL_IDLE = 160 // 보드 제스처와 같은 값(core/gesture.ts)

/** a를 보드 좌표 pivot 기준 f배(폭 하한 minW 보드 px). 머리 칸(hd 창 px)은 그대로라 내용 칸만 같은 비율로 */
export function scaleWin(a: WinRect, f: number, pivot: { x: number; y: number }, minW: number, hd: number): WinRect {
  const hu = hd * a.u, w = Math.max(minW, a.w * f), fx = w / a.w, h = (a.h - hu) * fx + hu, fy = h / a.h
  return { ...a, x: pivot.x - (pivot.x - a.x) * fx, y: pivot.y - (pivot.y - a.y) * fy, w, h }
}

// IC2: 몸 위 입력(창 밖 보드는 data-board-ui라 이 입력을 안 받음). 휠만 네이티브로 막아야 보드 확대(ctrl+휠)로 안 감
function useBodyZoom(body: RefObject<HTMLDivElement | null>, root: RefObject<HTMLDivElement | null>, latest: RefObject<WinRect>, opt: { minW: number } | undefined, hd: number, live: (r: WinRect) => void, done: (r: WinRect) => void, ring: PressRelay | null) {
  const cb = useRef({ live, done, minW: opt?.minW ?? 0, hd, ring })
  cb.current = { live, done, minW: opt?.minW ?? 0, hd, ring }
  const on = !!opt
  useEffect(() => {
    const el = body.current, rt = root.current
    if (!on || !el || !rt) return
    const pts = new Map<number, { x: number; y: number }>()
    let mode: 'idle' | 'press' | 'move' | 'pinch' | 'dt' = 'idle', dt = false, moved = false
    let r0 = latest.current!, b0 = { left: 0, top: 0 }, k = 1, start = { x: 0, y: 0 }, d0 = 1, m0 = { x: 0, y: 0 }, cur = r0
    let lastTap = { t: -Infinity, x: 0, y: 0 }, wheelT = 0
    const begin = () => {
      const b = rt.getBoundingClientRect()
      r0 = cur = latest.current!
      b0 = { left: b.left, top: b.top }
      k = b.width / (rt.offsetWidth || 1) || 1
    }
    const board = (c: { x: number; y: number }) => ({ x: r0.x + (c.x - b0.left) / k, y: r0.y + (c.y - b0.top) / k }) // 시작 때 화면 좌표 -> 보드 좌표
    const two = () => {
      const [a, b] = [...pts.values()]
      return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
    }
    const show = (n: WinRect) => ((cur = n), cb.current.live(n))
    const minW = () => cb.current.minW * r0.u
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pts.size === 2) {
        if (dt) cb.current.ring?.end(false), (dt = false) // 핀치로 바뀜 = 고리 거둠
        else if (mode === 'move') cb.current.ring?.grabEnd()
        else cb.current.ring?.cancel()
        begin()
        const t = two()
        d0 = t.d
        m0 = t.m
        mode = 'pinch'
        moved = true
        return
      }
      if (pts.size > 2) return
      begin()
      start = { x: e.clientX, y: e.clientY }
      dt = performance.now() - lastTap.t < DBL_MS && Math.hypot(start.x - lastTap.x, start.y - lastTap.y) < DBL_TOL
      if (dt) cb.current.ring?.second(start) // PD5 두 번째 누름 고리(꺾쇠 = 두 번 탭 유지)
      else cb.current.ring?.start(start) // GR3 몸 누름 = 기본 고리
      mode = 'press'
      moved = false
    }
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (mode === 'pinch' && pts.size === 2) {
        const t = two(), n = scaleWin(r0, t.d / d0, board(m0), minW(), cb.current.hd)
        return show({ ...n, x: n.x + (t.m.x - m0.x) / k, y: n.y + (t.m.y - m0.y) / k })
      }
      const dx = e.clientX - start.x, dy = e.clientY - start.y
      if (mode === 'press' && Math.hypot(dx, dy) > 8) (mode = dt ? 'dt' : 'move'), (moved = true), dt ? cb.current.ring?.zoom() : cb.current.ring?.grab({ x: e.clientX, y: e.clientY }, 'move')
      else if (mode === 'move') cb.current.ring?.grabMove({ x: e.clientX, y: e.clientY })
      if (mode === 'dt') {
        const f = Math.exp(dy * DT_GAIN)
        cb.current.ring?.zoomMove(f / (cur.w / r0.w)) // 고리 꺾쇠 = 이번 움직임의 방향(누적 배율이 아니라)
        show(scaleWin(r0, f, board(start), minW(), cb.current.hd)) // 아래 = 크게(보드 두 번 탭 끌기와 같음)
      }
      else if (mode === 'move') show({ ...r0, x: r0.x + dx / k, y: r0.y + dy / k })
    }
    const up = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return
      if (mode === 'pinch' && pts.size === 1) {
        // 한 손가락이 남음 = 그 손가락으로 옮기기를 이어감
        const [p] = [...pts.values()]
        cb.current.done(cur)
        begin()
        start = p
        mode = 'move'
        cb.current.ring?.grab(p, 'move')
        return
      }
      if (pts.size) return
      if (dt) cb.current.ring?.end(moved)
      else if (mode === 'move') cb.current.ring?.grabEnd()
      else if (mode === 'press' && e.type === 'pointerup') cb.current.ring?.tap()
      else cb.current.ring?.cancel()
      if (moved) cb.current.done(cur)
      else if (mode === 'press' && !dt && e.type === 'pointerup') lastTap = { t: performance.now(), x: e.clientX, y: e.clientY }
      if (dt) lastTap = { t: -Infinity, x: 0, y: 0 }
      mode = 'idle'
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (!wheelT) begin()
      else {
        // 휠이 이어지는 동안: 지금 보이는 창 기준으로 다시 잼
        const b = rt.getBoundingClientRect()
        r0 = cur
        b0 = { left: b.left, top: b.top }
      }
      const unit = e.deltaMode === 1 ? 16 : 1
      show(scaleWin(cur, Math.exp(-e.deltaY * unit * (e.ctrlKey ? TRACKPAD_GAIN : WHEEL_GAIN)), board({ x: e.clientX, y: e.clientY }), minW(), cb.current.hd))
      clearTimeout(wheelT)
      wheelT = window.setTimeout(() => ((wheelT = 0), cb.current.done(cur)), WHEEL_IDLE)
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      clearTimeout(wheelT)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
    }
  }, [on])
}


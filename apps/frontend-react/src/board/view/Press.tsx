import { styled } from '@mui/material/styles'
import { createPortal } from 'react-dom'
import { createContext, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import { activeLevel, childAnchor, gaugeAt, MENU, placeFirst, placeLevel, rowAt, rowsMid, type Dir, type LevelGeo, type Side } from '../core/menu'
import type { Pt } from '../core/types'
import type { BoardLook } from './look'

// PD5(세 효과 지시자) = 작은 원(탭)·큰 고리(두 번 탭)·고리 따라 참(누르고 있기)·위아래 꺾쇠(두 번 탭 유지) + GP3(드래그 유지 메뉴). 결정 = vault REF-press-ring.md 2절
// 보드가 포인터 순간마다 api를 부른다. 고리는 스프링으로 DOM에 바로 칠함(React 다시 그림 없음), 메뉴만 state. 좌표 = 보드 화면(host) px

export interface MenuItem { id: string; label: string; icon?: ReactNode; disabled?: boolean; children?: MenuItem[] }
export interface PressSpot { tap: boolean; dbl: boolean; hold?: string; rect?: boolean } // 자리별 켜짐: tap = 떼면 동작 있음, dbl = 두 번 탭 동작 있음, hold = 누르고 있기 메뉴 제목(없으면 꺼짐), rect = 누르고 있기 뒤 끌면 사각형(HP, 흔들림만 끔)
export const PRESS_OFF: PressSpot = { tap: false, dbl: false }
// springZ = 튕김 감쇠비(1 = 안 넘침), growMs = 작은 원 커지는 시간, expandMs = 고리가 제자리로 퍼지기 시작, ringGap = 작은 원에 붙은 고리 틈, chevMs = 두 번째 누름을 이만큼 유지하면 꺾쇠, squash = 눌림·늘어남(0 = 끔)
// chevTouch = 터치로 누를 때 꺾쇠(확대·축소·이동·크기)의 중심 거리(손가락에 안 가리게, 2026-11-27 사용자 (가)). 마우스 = 큰 고리 바로 바깥(ringR + 12, 잡기도 같게 2026-11-27 사용자)
export interface RingTune { springZ: number; growMs: number; expandMs: number; ringGap: number; smallR: number; ringR: number; chevMs: number; squash: number; chevTouch: number }
export const RING_TUNE: RingTune = { springZ: 0.32, growMs: 150, expandMs: 100, ringGap: 4, smallR: 12, ringR: 27, chevMs: 150, squash: 1, chevTouch: 60 }
export interface PressTune extends RingTune { holdMs: number; resultMs: number; dblMs: number; gauge: number } // resultMs = 고른 메뉴 줄이 남는 시간, gauge = 게이지 다 차는 거리(0 = 줄 끝까지)
export interface PressApi {
  start(at: Pt, spot: PressSpot): void
  second(at: Pt, spot: PressSpot): void // 두 번째 누름
  zoom(): void // 두 번째 누름을 끌기 시작 = 두 번 탭 유지(확대·축소)
  zoomMove(f: number): void // 그 배율 변화(1보다 크면 확대 = 아래로 끎)
  tap(): void // 첫 누름을 뗌
  cancel(): void // 끌기 등 = 사라짐. 두 번째 누름이면 그 누름을 뗌(두 번 탭 결과)
  release(): void // 손가락이 모두 떨어짐(두 번 탭 유지 끝)
  hold(items: MenuItem[]): void
  menuDir(): { dir: Dir; side: Side } | undefined // 열린 첫 목록이 누른 점의 어느 쪽인지. 아직 자리를 못 쟀으면 undefined
  inMenu(p: Pt): boolean // p가 열린 목록 상자 안인가(남은 메뉴를 눌러 고를 때 = 밖이면 닫기, Y1)
  move(p: Pt): void
  end(cancel: boolean, fast?: boolean): string | undefined // 고른 항목 id, 취소면 undefined. fast = 사각형으로 넘어감(메뉴·고리를 바로 지움)
  grab(at: Pt, kind: GrabKind): void // GR2 잡기 표시: 옮기기 = 꺾쇠 4개, 꼭짓점 = 그 축 대각선 꺾쇠 2개, 손가락을 따라감
  grabMove(at: Pt): void
  grabEnd(): void
}
export type GrabKind = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w'

/** 보드 위 창(BoardWindow)이 자기 입력으로 보드 고리를 띄울 때(IC2 창 몸 두 번 탭 유지). c = 화면 좌표, 고리를 안 쓰는 보드면 null */
export interface PressRelay {
  second(c: Pt): void; zoom(): void; zoomMove(f: number): void; end(moved: boolean): void
  start(c: Pt): void; tap(): void; cancel(): void // GR3 창 머리·꼭짓점·이미지 몸 누름 = 기본 고리(탭 켜짐)
  grab(c: Pt, kind: GrabKind): void; grabMove(c: Pt): void; grabEnd(): void
}
export const PressRelayCtx = createContext<PressRelay | null>(null)

const FADE_MS = 220
/**
 * 고리 층 = document.body 위 fixed(자리·크기 = 그 보드 영역, 창 안 보드 배율도 같이). 재발 방지: 보드 안 층(z 1)이면
 * 끄는 카드 사본(Board GHOST_Z = PRESS_Z - 1, body 위 fixed)이 잡기 꺾쇠를 덮었음(2026-11-27 사용자 "카드 뒤로 감")
 */
export const PRESS_Z = 1501
const BASE_W = 20 // 스프링 고유 진동수(1/s)
const SHAKE_V = 520
const ARC_W = 6 // 고리 따라 차는 두께

type Phase = 'idle' | 'press' | 'tap' | 'second' | 'zoom' | 'hold' | 'done' | 'grab' // done = 두 번째 누름을 뗀 뒤 사라지는 중
interface Spring { x: number; v: number; to: number; w: number }
interface Level { key: number; items: MenuItem[]; title?: string; openedBy: number; geo?: LevelGeo; sel: number; gauge: number; picked: number; rev?: boolean } // rev = 위 목록이라 줄 순서를 뒤집음(첫 항목이 손가락 쪽)
interface Session { key: number; at: Pt; levels: Level[]; side: Side; dir: Dir; act: number; out: boolean }

export function Press({ ref, look, tune }: { ref: Ref<PressApi>; look: BoardLook['press']; tune: PressTune }) {
  const layer = useRef<HTMLDivElement>(null)
  const anchor = useRef<HTMLSpanElement>(null) // 부모 = 보드 host(층 자리를 잼)
  const [root, setRoot] = useState<HTMLElement | null>(null)
  useEffect(() => setRoot(document.body), [])
  const place = () => {
    const h = anchor.current?.parentElement, l = layer.current
    if (!h || !l) return
    const r = h.getBoundingClientRect(), w = h.offsetWidth || r.width, hh = h.offsetHeight || r.height, q = r.width / (w || 1) || 1
    Object.assign(l.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${w}px`, height: `${hh}px`, transform: q !== 1 ? `scale(${q})` : '' })
  }
  const [, setTick] = useState(0)
  const render = () => setTick((n) => n + 1)
  const S = useRef<Session[]>([])
  const seq = useRef(0)
  const nodes = useRef(new Map<number, HTMLDivElement>()) // 겹 key -> 목록 DOM
  const T = useRef(tune)
  T.current = tune
  const cur = () => {
    const s = S.current[S.current.length - 1]
    return s && !s.out ? s : undefined
  }
  const fade = (s: Session, after = 0) =>
    window.setTimeout(() => {
      s.out = true
      render()
      window.setTimeout(() => ((S.current = S.current.filter((x) => x !== s)), render()), FADE_MS)
    }, after)
  const closeFrom = (s: Session, k: number) => s.levels.splice(k)

  // 고리 DOM
  const D = {
    ind: useRef<HTMLDivElement>(null), grp: useRef<HTMLDivElement>(null), ring: useRef<HTMLDivElement>(null), arc: useRef<HTMLDivElement>(null),
    small: useRef<HTMLDivElement>(null), up: useRef<HTMLDivElement>(null), dn: useRef<HTMLDivElement>(null), fx: useRef<HTMLDivElement>(null), grab: useRef<HTMLDivElement>(null),
  }
  const sp = (x: number, w = BASE_W): Spring => ({ x, v: 0, to: x, w })
  const R = useRef({
    phase: 'idle' as Phase, at: { x: 0, y: 0 }, spot: PRESS_OFF, t0: 0, expanded: false, arc: 0, raf: 0, last: 0, shown: false, zt: 0,
    hideT: 0, holdT: 0, chevT: 0, wait: undefined as Animation | undefined, rot: 0, touch: false,
    P: { small: sp(0), R: sp(0), sx: sp(1), sy: sp(1), shake: sp(0, 26), up: sp(0), dn: sp(0), g: sp(0) },
  }).current
  const flag = (el: HTMLElement | null, name: string, on: boolean) => el?.toggleAttribute('data-' + name, on)
  const hug = () => T.current.smallR + T.current.ringGap + 1.5 // 작은 원에 붙은 고리 반지름(테두리 두께 반 포함)
  const go = (s: Spring, to: number, w = BASE_W, from?: number) => {
    if (from !== undefined) (s.x = from), (s.v = 0)
    s.to = to
    s.w = w
  }
  const squash = (sx: number, sy: number) => {
    if (!T.current.squash) return
    go(R.P.sx, 1, BASE_W, sx)
    go(R.P.sy, 1, BASE_W, sy)
  }
  const shake = () => Object.assign(R.P.shake, { x: 0, v: SHAKE_V, to: 0 })
  const paint = () => {
    const { P } = R, t = T.current, ind = D.ind.current
    if (!ind) return
    ind.style.transform = `translate(${R.at.x + P.shake.x}px, ${R.at.y}px)`
    D.grp.current!.style.transform = `scale(${P.sx.x}, ${P.sy.x})`
    const rs = t.smallR * Math.max(0, P.small.x), r = Math.max(0, P.R.x)
    Object.assign(D.small.current!.style, { width: `${rs * 2}px`, height: `${rs * 2}px` })
    Object.assign(D.ring.current!.style, { width: `${r * 2}px`, height: `${r * 2}px`, opacity: r < 2 ? '0' : '' })
    const arc = D.arc.current!
    arc.hidden = !(R.arc > 0)
    if (R.arc > 0) {
      Object.assign(arc.style, { width: `${r * 2}px`, height: `${r * 2}px` })
      arc.style.setProperty('--r', `${r}px`)
      arc.style.setProperty('--p', String(R.arc))
    }
    const cd = R.touch ? Math.max(r + 12, t.chevTouch) : r + 12
    D.up.current!.style.transform = `translate(0, ${-cd}px) scale(${Math.max(0, P.up.x)})`
    D.dn.current!.style.transform = `translate(0, ${cd}px) scale(${Math.max(0, P.dn.x)})`
    const g = D.grab.current!
    g.style.transform = `rotate(${R.rot}deg) scale(${Math.max(0, P.g.x)})`
    g.style.setProperty('--gr', `${R.touch ? Math.max(t.ringR + 12, t.chevTouch) : t.ringR + 12}px`) // 확대·축소 꺾쇠(cd)와 같은 거리, 잡기엔 큰 고리가 없어 ringR로
  }
  const step = (dt: number) => {
    const z = T.current.springZ
    for (let i = 0; i < 4; i++)
      for (const s of Object.values(R.P)) {
        const a = -s.w * s.w * (s.x - s.to) - 2 * z * s.w * s.v
        s.v += (a * dt) / 4
        s.x += (s.v * dt) / 4
      }
  }
  const frame = (now: number) => {
    place()
    step(Math.min(1 / 30, (now - R.last) / 1000))
    R.last = now
    if (R.phase === 'press') {
      const t = T.current, el = now - R.t0
      if (R.spot.hold && el >= t.expandMs && !R.expanded) (R.expanded = true), go(R.P.R, t.ringR)
      if (R.expanded) R.arc = Math.min(1, (el - t.expandMs) / Math.max(1, t.holdMs - t.expandMs))
    }
    paint()
    R.raf = R.shown ? requestAnimationFrame(frame) : 0
  }
  const setPhase = (ph: Phase) => {
    R.phase = ph
    D.ind.current?.setAttribute('data-phase', ph)
  }
  const showAt = (at: Pt) => {
    clearTimeout(R.hideT)
    place()
    R.at = at
    R.shown = true
    const ind = D.ind.current
    if (!ind) return
    ind.hidden = false
    flag(ind, 'out', false)
    if (!R.raf) (R.last = performance.now()), (R.raf = requestAnimationFrame(frame))
  }
  const hide = (ms: number) => {
    clearTimeout(R.hideT)
    clearTimeout(R.holdT)
    clearTimeout(R.chevT)
    flag(D.ind.current, 'out', true)
    setPhase('idle')
    R.hideT = window.setTimeout(() => {
      R.shown = false
      R.arc = 0
      if (D.ind.current) D.ind.current.hidden = true
    }, ms)
  }
  const ripple = (r0: number, r1: number, ms: number) => {
    const fx = D.fx.current
    if (!fx) return
    const d = document.createElement('div')
    Object.assign(d.style, { left: `${R.at.x}px`, top: `${R.at.y}px`, width: `${r1 * 2}px`, height: `${r1 * 2}px` })
    fx.appendChild(d)
    const a = d.animate?.([{ transform: `translate(-50%,-50%) scale(${r0 / r1})`, opacity: 0.55 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.2,.7,.3,1)' })
    if (a) a.onfinish = () => d.remove()
    else d.remove()
  }
  const stopWait = () => (R.wait?.cancel(), (R.wait = undefined))
  const setSpot = (s: PressSpot) => {
    R.spot = s
    const ind = D.ind.current
    ind?.setAttribute('data-tap', s.tap ? 'on' : 'off')
    ind?.setAttribute('data-hold', s.hold ? 'on' : 'off')
    ind?.setAttribute('data-dbl', s.dbl ? 'on' : 'off')
  }
  const showChev = () => {
    clearTimeout(R.chevT)
    if ((R.phase === 'second' || R.phase === 'zoom') && R.P.up.to === 0) go(R.P.up, 1, BASE_W, 0), go(R.P.dn, 1, BASE_W, 0)
  }
  const zoomEnd = () => {
    R.P.sx.to = R.P.sy.to = 1
    R.P.up.to = R.P.dn.to = 0
    flag(D.up.current, 'on', false)
    flag(D.dn.current, 'on', false)
    hide(200)
  }
  useEffect(() => () => (cancelAnimationFrame(R.raf), clearTimeout(R.hideT), clearTimeout(R.holdT), clearTimeout(R.chevT)), [])
  useEffect(() => {
    const on = (e: PointerEvent) => void (R.touch = e.pointerType !== 'mouse') // 꺾쇠 거리 = 직전 누름의 입력 종류(보드·창 relay 경로 공통)
    window.addEventListener('pointerdown', on, { capture: true, passive: true })
    return () => window.removeEventListener('pointerdown', on, { capture: true })
  }, [])

  useImperativeHandle(ref, () => ({
    start: (at, spot) => {
      S.current.forEach((s) => s.out || fade(s))
      stopWait()
      const t = T.current
      showAt(at)
      setSpot(spot)
      setPhase('press')
      flag(D.small.current, 'off', !spot.tap)
      flag(D.ring.current, 'off', !spot.dbl)
      flag(D.ring.current, 'lit', false)
      const gw = Math.PI / 2 / (t.growMs / 1000) // 처음 목표에 닿는 시간 = 커지는 시간
      go(R.P.small, 1, gw, 0)
      go(R.P.R, hug(), gw, 0)
      go(R.P.up, 0, BASE_W, 0)
      go(R.P.dn, 0, BASE_W, 0)
      go(R.P.g, 0, BASE_W, 0)
      squash(1.22, 0.8)
      R.t0 = performance.now()
      R.expanded = false
      R.arc = 0
      clearTimeout(R.holdT)
      if (!spot.hold && !spot.rect) R.holdT = window.setTimeout(() => R.phase === 'press' && shake(), t.holdMs) // 누르고 있기 꺼짐 = 흔들림
    },
    second: (at, spot) => {
      S.current = []
      stopWait()
      const t = T.current
      showAt(R.phase === 'tap' ? R.at : at) // 앞 탭 고리가 남아 있으면 그 자리에서 퍼짐
      setSpot(spot)
      setPhase('second')
      flag(D.ring.current, 'off', !spot.dbl)
      flag(D.ring.current, 'lit', spot.dbl)
      flag(D.small.current, 'off', !spot.tap)
      if (D.ring.current) D.ring.current.style.opacity = ''
      go(R.P.small, 0.55, BASE_W, 0)
      go(R.P.R, t.ringR)
      go(R.P.up, 0, BASE_W, 0)
      go(R.P.dn, 0, BASE_W, 0)
      go(R.P.g, 0, BASE_W, 0)
      R.arc = 0
      // 꺾쇠 = 두 번째 누름을 chevMs만큼 유지했을 때만(바로 떼는 두 번 탭엔 안 뜸), 그 전에 끌면 바로
      clearTimeout(R.chevT)
      R.chevT = window.setTimeout(showChev, t.chevMs)
      if (spot.dbl) squash(1.12, 0.9)
      else shake()
    },
    zoom: () => {
      if (R.phase !== 'second') return
      setPhase('zoom')
      R.zt = performance.now()
      showChev()
    },
    zoomMove: (f) => {
      if (R.phase !== 'zoom') return
      const now = performance.now(), dt = Math.max(1, now - R.zt)
      R.zt = now
      const vy = (Math.log(f) / 0.01 / dt) * 1000 // 끄는 속도(px/s), 아래 = +
      R.P.up.to = vy < -20 ? 1.35 : 1
      R.P.dn.to = vy > 20 ? 1.35 : 1
      flag(D.up.current, 'on', vy < -20)
      flag(D.dn.current, 'on', vy > 20)
      if (T.current.squash) {
        const s = Math.min(0.32, Math.abs(vy) * 0.00035)
        R.P.sy.to = 1 + s
        R.P.sx.to = 1 - s * 0.55
      }
    },
    tap: () => {
      if (R.phase !== 'press') return
      const t = T.current, s = R.spot
      setPhase('tap')
      clearTimeout(R.holdT)
      R.arc = 0
      if (s.tap) ripple(t.smallR, hug() * 1.9, 420), go(R.P.small, 0, BASE_W, 1.3)
      else shake(), (R.P.small.to = 0)
      squash(0.86, 1.14)
      // 두 번 탭이 있는 자리면 고리가 붙은 채 대기 시간 동안 옅어짐
      if (s.dbl) {
        go(R.P.R, hug())
        R.wait = D.ring.current?.animate?.([{ opacity: 1 }, { opacity: 0.2 }], { duration: t.dblMs, easing: 'linear', fill: 'forwards' })
      } else go(R.P.R, 0)
      clearTimeout(R.hideT)
      R.hideT = window.setTimeout(() => R.phase === 'tap' && hide(140), t.dblMs)
    },
    cancel: () => {
      const t = T.current
      if (R.phase === 'second') {
        if (R.spot.dbl) ripple(t.ringR, t.ringR * 1.6, 480), go(R.P.R, t.ringR * 1.25)
        else go(R.P.R, 0)
        R.P.up.to = R.P.dn.to = R.P.small.to = 0
        clearTimeout(R.chevT)
        setPhase('done')
        R.hideT = window.setTimeout(() => hide(120), 200)
        return
      }
      if (R.phase === 'zoom') return zoomEnd()
      if (R.phase === 'press') (R.arc = 0), hide(90)
    },
    release: () => {
      if (R.phase === 'zoom') zoomEnd()
    },
    grab: (at, kind) => {
      S.current.forEach((s) => s.out || fade(s))
      stopWait()
      showAt(at)
      setPhase('grab')
      clearTimeout(R.holdT)
      clearTimeout(R.chevT)
      R.arc = 0
      flag(D.small.current, 'off', false)
      D.grab.current?.setAttribute('data-grab', kind)
      R.rot = kind === 'nw' || kind === 'se' ? -45 : kind === 'move' || kind === 'n' || kind === 's' ? 0 : kind === 'e' || kind === 'w' ? 90 : 45 // 위아래 꺾쇠를 돌려 꼭짓점·변 축에 맞춤
      go(R.P.small, 1)
      go(R.P.R, 0)
      go(R.P.up, 0)
      go(R.P.dn, 0)
      go(R.P.g, 1, BASE_W, R.P.g.x)
      squash(1.12, 0.9)
    },
    grabMove: (at) => {
      if (R.phase === 'grab') R.at = at
    },
    grabEnd: () => {
      if (R.phase !== 'grab') return
      R.P.g.to = 0
      R.P.small.to = 0
      hide(160)
    },
    hold: (items) => {
      if (R.phase !== 'press') return
      const t = T.current
      setPhase('hold')
      R.arc = 1
      go(R.P.R, t.ringR, BASE_W, t.ringR * 1.12)
      squash(0.9, 1.1)
      S.current.push({ key: ++seq.current, at: R.at, levels: [{ key: ++seq.current, items, title: R.spot.hold, openedBy: -1, sel: -1, gauge: 0, picked: -1 }], side: 1, dir: 'side', act: -1, out: false })
      render()
    },
    menuDir: () => {
      const s = cur()
      return s?.levels[0]?.geo ? { dir: s.dir, side: s.side } : undefined
    },
    inMenu: (p) => !!cur()?.levels.some((lv) => lv.geo && p.x >= lv.geo.left && p.x <= lv.geo.left + lv.geo.w && p.y >= lv.geo.top && p.y <= lv.geo.top + lv.geo.h),
    move: (p) => {
      const s = cur()
      if (!s || !s.levels.length) return
      const L = s.levels
      const act = activeLevel(L.map((l) => l.geo), p, s.at, s.side, s.dir)
      // 두 단계 이상 깊은 겹은 닫고, 바로 다음 겹은 그 겹을 연 줄이 아직 골라져 있을 때만 둠
      if (L.length > act + 2) closeFrom(s, Math.max(1, act + 2))
      if (act >= 0) {
        const lv = L[act], geo = lv.geo!
        lv.sel = rowAt(geo, p.y)
        if (L[act + 1] && L[act + 1].openedBy !== lv.sel) closeFrom(s, act + 1)
        const it = lv.items[lv.sel]
        lv.gauge = 0
        if (it?.children?.length && !it.disabled) {
          if (L[act + 1]) lv.gauge = 1
          else {
            lv.gauge = gaugeAt(geo, lv.sel, p.x, s.side, T.current.gauge, act === 0 && s.dir === 'up' ? s.at.x : undefined)
            if (lv.gauge >= 1) L.push({ key: ++seq.current, items: it.children, openedBy: lv.sel, sel: -1, gauge: 0, picked: -1 })
          }
        }
      } else {
        closeFrom(s, 1)
        L[0].sel = -1
        L[0].gauge = 0
      }
      s.act = act
      render()
    },
    end: (cancel, fast) => {
      const s = cur()
      hide(fast ? 90 : 160)
      if (!s) return undefined
      const lv = s.levels[s.act], it = lv?.items[lv.sel]
      if (!cancel && it && !it.disabled && !it.children?.length) {
        lv.picked = lv.sel
        render()
        fade(s, T.current.resultMs)
        return it.id
      }
      fade(s, fast ? 0 : Math.min(T.current.resultMs, 300))
      return undefined
    },
  }))

  // 그린 뒤 칠하기 전: 새 겹은 재서 자리 잡기
  useLayoutEffect(() => {
    place()
    const box = layer.current
    if (!box) return
    const W = box.clientWidth, H = box.clientHeight
    let again = false
    for (const s of S.current) {
      if (s.out) continue
      s.levels.forEach((lv, i) => {
        const node = nodes.current.get(lv.key)
        if (lv.geo || !node) return
        const rows = [...node.querySelectorAll<HTMLElement>('[data-row]')].map((r) => ({ top: r.offsetTop, h: r.offsetHeight, left: r.offsetLeft, w: r.offsetWidth }))
        const w = node.offsetWidth, h = node.offsetHeight
        again = true
        if (i === 0) {
          const f = placeFirst(s.at, w, h, rowsMid(rows), W, H)
          if (f.dir === 'up' && !lv.rev) return void ((lv.rev = true), (lv.items = [...lv.items].reverse())) // 뒤집어 그린 뒤 다시 잼
          s.side = f.side
          s.dir = f.dir
          lv.geo = { left: f.left, top: f.top, w, h, rows }
        } else {
          const up = s.levels[i - 1]
          if (!up.geo) return
          const near = childAnchor(up.geo, lv.openedBy, s.side)
          lv.geo = { ...placeLevel(near.x, near.y, w, h, rowsMid(rows), s.side, W, H), w, h, rows }
        }
      })
    }
    if (again) render()
  })

  const vars = {
    '--pr-bg': look.bg, '--pr-line': look.line, '--pr-div': look.divider, '--pr-ink': look.ink, '--pr-ink-t': look.inkText, '--pr-t': look.text, '--pr-s': look.sub, '--pr-mute': look.mute,
    '--pr-on': look.rowOn, '--pr-has': look.rowHas, '--pr-g': look.gauge, '--pr-gf': look.gaugeFull, '--pr-msh': look.menuShadow, '--pr-mr': look.menuRadius,
    '--pr-dot': look.dot, '--pr-lit': look.lit, '--pr-ring': look.ringLine, '--pr-off': look.off, '--pr-chev': look.chev, '--pr-chev-on': look.chevOn, '--pr-arc-w': `${ARC_W}px`, fontFamily: look.font,
  } as CSSProperties
  if (!root) return <span ref={anchor} hidden />
  return (
    <>
    <span ref={anchor} hidden />
    {createPortal(
    <Layer ref={layer} style={vars}>
      <Fx ref={D.fx} />
      <Ind ref={D.ind} hidden data-press-ring="" data-phase="idle">
        <div ref={D.grp} className="grp">
          <div ref={D.ring} className="dot ring" />
          <div ref={D.arc} className="dot arc" hidden />
          <div ref={D.small} className="dot small" />
          <div ref={D.up} className="chev"><svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><path d="M3 10 L9 3 L15 10" /></svg></div>
          <div ref={D.dn} className="chev"><svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><path d="M3 2 L9 9 L15 2" /></svg></div>
          <div ref={D.grab} className="grab">
            {(['u', 'd', 'l', 'r'] as const).map((k) => <div key={k} className={'gch ' + k}><svg viewBox="0 0 18 12" width="18" height="12" aria-hidden="true"><path d="M3 10 L9 3 L15 10" /></svg></div>)}
          </div>
        </div>
      </Ind>
      {S.current.map((s) => (
        <div key={s.key} className={s.out ? 'out' : undefined} data-press-menu={!s.out && s.levels.length ? '' : undefined}>
          {s.levels.map((lv, i) => (
            <List
              key={lv.key} ref={(n) => void (n ? nodes.current.set(lv.key, n) : nodes.current.delete(lv.key))} className={[lv.rev && 'rev', lv.geo && 'show', s.side < 0 && 'flip'].filter(Boolean).join(' ')}
              style={lv.geo ? { left: lv.geo.left, top: lv.geo.top } : { left: 0, top: 0, visibility: 'hidden' }}
            >
              {i === 0 && lv.title && <Title data-title="">{lv.title}</Title>}
              {lv.items.map((it, k) => {
                const has = !!it.children?.length && !it.disabled
                const on = k === lv.sel && !it.disabled
                return (
                  <Item key={it.id} data-row="" className={[on && 'on', has && 'has', it.disabled && 'dis', lv.picked === k && 'picked'].filter(Boolean).join(' ')}>
                    {has && <Gauge className={on && lv.gauge >= 1 ? 'full' : undefined} style={{ width: `${on ? lv.gauge * 100 : 0}%` }} />}
                    {it.icon}<span>{it.label}</span>
                    {has && <More>{s.side < 0 ? '◂' : '▸'}</More>}
                  </Item>
                )
              })}
            </List>
          ))}
        </div>
      ))}
    </Layer>,
    root,
    )}
    </>
  )
}

const Layer = styled('div')({
  position: 'fixed', left: 0, top: 0, width: 0, height: 0, transformOrigin: '0 0', zIndex: PRESS_Z, pointerEvents: 'none', overflow: 'hidden', color: 'var(--pr-t)', // 자리·크기 = place()
  '& > .out': { transition: `opacity ${FADE_MS}ms`, opacity: 0 },
  '& svg': { flexShrink: 0, position: 'relative' },
})
// 고리 층: 큰 고리(두 번 탭) < 고리 따라 참(누르고 있기) < 작은 원(탭) < 위아래 꺾쇠(두 번 탭 유지)
const Ind = styled('div')({
  position: 'absolute', left: 0, top: 0, width: 0, height: 0, transition: 'opacity 160ms ease-out',
  '&[hidden]': { display: 'none' },
  '&[data-out]': { opacity: 0 },
  '& .grp': { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
  '& .dot': { position: 'absolute', left: 0, top: 0, borderRadius: '50%', boxSizing: 'border-box', transform: 'translate(-50%, -50%)' },
  '& .dot[hidden]': { display: 'none' },
  '& .ring': { border: '2.5px solid var(--pr-ring)', transition: 'border-color 140ms, background-color 140ms, box-shadow 140ms, border-width 140ms' },
  '& .ring[data-off]': { border: '1.5px dashed var(--pr-off)' },
  '& .ring[data-lit]': { border: '4px solid var(--pr-lit)', background: 'color-mix(in srgb, var(--pr-dot) 18%, transparent)', boxShadow: '0 0 0 1px var(--pr-ring), 0 2px 8px var(--pr-ring)' },
  '& .arc': {
    background: 'conic-gradient(var(--pr-lit) calc(var(--p) * 360deg), transparent 0)',
    mask: 'radial-gradient(circle, transparent calc(var(--r) - var(--pr-arc-w)), #000 calc(var(--r) - var(--pr-arc-w) + .5px))',
  },
  '& .small': { background: 'var(--pr-dot)', boxShadow: '0 1px 3px rgba(60, 40, 10, .35)' },
  '& .small[data-off]': { background: 'color-mix(in srgb, var(--pr-off) 30%, transparent)', boxShadow: 'none', border: '1px dashed var(--pr-off)' },
  // 재발 방지: svg가 inline이면 줄 기준선에 놓여 상자 안에서 7px 아래로 밀림(위 꺾쇠만 중심에 가깝고 잡기 꺾쇠가 작은 원에 붙었음) -> block
  '& .chev svg, & .gch svg': { display: 'block' },
  '& .chev': { position: 'absolute', left: 0, top: 0, width: 18, height: 12, margin: '-6px 0 0 -9px' },
  '& .chev path': { fill: 'none', stroke: 'var(--pr-chev)', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', transition: 'stroke 120ms, stroke-width 120ms' },
  '& .chev[data-on] path': { stroke: 'var(--pr-chev-on)', strokeWidth: 2.8 },
  // GR2 잡기 꺾쇠: 바깥을 향한 위 꺾쇠를 네 방향으로 돌림. 꼭짓점(data-grab = nw…) = 위아래 둘만(묶음째 45도 돌림)
  '& .grab': { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
  '& .gch': { position: 'absolute', left: 0, top: 0, width: 18, height: 12, margin: '-6px 0 0 -9px' },
  '& .gch path': { fill: 'none', stroke: 'var(--pr-chev-on)', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' },
  '& .gch.u': { transform: 'translate(0, calc(-1 * var(--gr)))' },
  '& .gch.d': { transform: 'translate(0, var(--gr)) rotate(180deg)' },
  '& .gch.l': { transform: 'translate(calc(-1 * var(--gr)), 0) rotate(-90deg)' },
  '& .gch.r': { transform: 'translate(var(--gr), 0) rotate(90deg)' },
  '& .grab:not([data-grab="move"]) .gch.l, & .grab:not([data-grab="move"]) .gch.r': { display: 'none' },
})
const Fx = styled('div')({ position: 'absolute', left: 0, top: 0, width: 0, height: 0, '& > div': { position: 'absolute', borderRadius: '50%', background: 'var(--pr-dot)', transform: 'translate(-50%, -50%)' } })
const List = styled('div')({
  position: 'absolute', minWidth: 156, overflow: 'hidden', background: 'var(--pr-bg)', border: '1px solid var(--pr-line)', borderRadius: 'var(--pr-mr)', boxShadow: 'var(--pr-msh)',
  clipPath: 'inset(0 0 100% 0)', transition: 'clip-path .24s cubic-bezier(.3,1,.5,1)',
  '&.rev': { clipPath: 'inset(100% 0 0 0)' }, // 위 목록 = 손가락 쪽(아래)에서 자람
  '&.show': { clipPath: 'inset(0 0 0 0)' },
  '& svg': { width: 14, height: 14 },
})
const Title = styled('div')({ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, lineHeight: 1, padding: '6px 9px 6px 10px', background: 'var(--pr-ink)', color: 'var(--pr-ink-t)' })
const Item = styled('div')({
  position: 'relative', display: 'flex', alignItems: 'center', gap: 8, height: 34, padding: '0 10px', fontSize: 13, whiteSpace: 'nowrap', transition: 'background-color .1s, color .1s',
  '& + &': { borderTop: '1px solid var(--pr-div)' },
  '& > span': { position: 'relative', zIndex: 1 },
  '&.on': { background: 'var(--pr-on)' },
  '&.has': { paddingRight: 30 },
  '&.has.on': { background: 'var(--pr-has)' },
  '&.dis': { color: 'var(--pr-mute)' },
  '&.picked': { background: 'var(--pr-ink)', color: 'var(--pr-ink-t)' },
  '.flip > &.has': { paddingRight: 12, paddingLeft: 30 },
})
const Gauge = styled('span')({
  position: 'absolute', zIndex: 0, top: 0, bottom: 0, left: 0, background: 'var(--pr-g)',
  '&&': { position: 'absolute', zIndex: 0 },
  '&.full': { background: 'var(--pr-gf)' },
  '.flip &': { left: 'auto', right: 0 },
})
const More = styled('span')({ '&&': { position: 'absolute', zIndex: 1 }, right: 10, top: '50%', translate: '0 -50%', color: 'var(--pr-s)', fontSize: 11, '.flip &': { right: 'auto', left: 12 } })

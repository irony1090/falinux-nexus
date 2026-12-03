import { route } from './route'
import type { Pt, Rect } from './types'

// GT1 탁자 위 창 자리 고르기(보드 좌표). 설계 = vault REF-table-gt-window.md

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/** r을 view 안으로 옮긴 왼쪽 위. r이 view보다 크면 왼쪽 위를 맞춤 */
export function clampInto(r: Rect, view: Rect): Pt {
  return { x: clamp(r.x, view.x, Math.max(view.x, view.x + view.w - r.w)), y: clamp(r.y, view.y, Math.max(view.y, view.y + view.h - r.h)) }
}

/** anchor 옆에 size 창: 오른쪽 > 왼쪽 > 아래 > 위 가운데 view 안에 다 들어가는 첫 자리(위쪽 맞춤), 없으면 오른쪽을 view 안으로 */
export function placeBeside(anchor: Rect, size: { w: number; h: number }, view: Rect, gap: number): Pt {
  const fits = (p: Pt) => p.x >= view.x && p.y >= view.y && p.x + size.w <= view.x + view.w && p.y + size.h <= view.y + view.h
  const ty = clamp(anchor.y, view.y, Math.max(view.y, view.y + view.h - size.h))
  const lx = clamp(anchor.x, view.x, Math.max(view.x, view.x + view.w - size.w))
  const tries: Pt[] = [
    { x: anchor.x + anchor.w + gap, y: ty },
    { x: anchor.x - gap - size.w, y: ty },
    { x: lx, y: anchor.y + anchor.h + gap },
    { x: lx, y: anchor.y - gap - size.h },
  ]
  return tries.find(fits) ?? clampInto({ ...tries[0], ...size }, view)
}

const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

/** IC-Q3(이미지 카드 자리): parent 오른쪽 > 왼쪽. stack(같은 부모에서 연 창)은 그 옆에서 아래로 쌓고, avoid(부모·이어진 카드)와 안 겹치는 첫 쪽. 둘 다 겹치면 덜 가리는 쪽 */
export function placeImage(parent: Rect, size: { w: number; h: number }, avoid: readonly Rect[], stack: readonly Rect[], gap: number): Pt {
  const at = (x: number): Pt => {
    let y = parent.y
    for (let moved = true; moved; ) {
      moved = false
      for (const r of stack) if (overlap({ x, y, ...size }, r) > 0) (y = r.y + r.h + gap), (moved = true)
    }
    return { x, y }
  }
  const tries = [at(parent.x + parent.w + gap), at(parent.x - gap - size.w)]
  const cover = (p: Pt) => [parent, ...avoid].reduce((n, r) => n + overlap({ ...p, ...size }, r), 0)
  const c = tries.map(cover)
  return c[0] === 0 || c[0] <= c[1] ? tries[0] : tries[1]
}

/** r이 view 안에 다 보이려면 카메라를 옮길 보드 거리(이미 보이면 0) */
export function revealShift(r: Rect, view: Rect): Pt {
  const p = clampInto(r, view)
  return { x: r.x - p.x, y: r.y - p.y }
}

export const RESIZE_ZONE = 16 // CH1 꼭짓점 바깥 크기 조절 zone(화면 px, 카드·창 같음, 2026-11-24 사용자)
export const RESIZE_IN = 8 // WF-Q6 창 꼭짓점 안쪽(화면 px, 축소하면 창과 같이 작아짐 = 닫기 버튼을 안 덮음)
export type Corner = 'nw' | 'ne' | 'sw' | 'se'
/** 모서리 c를 dx·dy(보드 좌표)만큼 끎. 반대 모서리는 제자리, 최소 크기(mw·mh)에서 멈춤 */
export function resizeCorner<R extends Rect>(a: R, c: Corner, dx: number, dy: number, mw: number, mh: number): R {
  const w = Math.max(mw, a.w + (c[1] === 'e' ? dx : -dx)), h = Math.max(mh, a.h + (c[0] === 's' ? dy : -dy))
  return { ...a, x: c[1] === 'w' ? a.x + a.w - w : a.x, y: c[0] === 'n' ? a.y + a.h - h : a.y, w, h }
}

/** 창 px 클립 [위, 오른쪽, 아래, 왼쪽](CSS inset 순서) */
export type Inset = readonly [number, number, number, number]
export const insetCss = (i: Inset) => `inset(${i[0]}px ${i[1]}px ${i[2]}px ${i[3]}px)`

/**
 * WA(창 열림·닫힘 연출) 시작 모양: 창 r(보드 좌표, u = 창 1px의 보드 크기) 안에서 보일 부분.
 * from과 겹침 = 겹친 사각형(GT-D7 그대로) / 이음선 있음 = 화살표 끝 한 점(tip, 없으면 route로 계산) / 없음 = from 쪽 변 위 from 폭만큼 선
 */
export function winStartInset(from: Rect, r: Rect & { u: number }, arrow: boolean, tip?: Pt): Inset {
  const W = r.w / r.u, H = r.h / r.u
  const px = (x: number) => clamp((x - r.x) / r.u, 0, W), py = (y: number) => clamp((y - r.y) / r.u, 0, H)
  const x0 = px(from.x), x1 = px(from.x + from.w), y0 = py(from.y), y1 = py(from.y + from.h)
  if (from.x < r.x + r.w && r.x < from.x + from.w && from.y < r.y + r.h && r.y < from.y + from.h) return [y0, W - x1, H - y1, x0]
  const R = route(from, r, 'straight')
  if (arrow) {
    const e = tip ?? R.e, x = px(e.x), y = py(e.y)
    return [y, W - x, H - y, x]
  }
  return R.side === 'r' ? [y0, W, H - y1, 0] : R.side === 'l' ? [y0, 0, H - y1, W] : R.side === 'b' ? [0, W - x1, H, x0] : [H, W - x1, 0, x0]
}

import type { Cam, Pt, Rect } from './types'

// 카메라 계산(프로토 legacy/table/camera.ts에서 옮김). 탁자 층 전체에 CSS transform으로 적용한다.

export interface Zoom { min: number; max: number; wheel?: number } // wheel = 마우스 휠 한 칸 변화량 배수(기본 1, 0.5 = 절반). 트랙패드 핀치(ctrl+휠)는 그대로
export const DEFAULT_ZOOM: Zoom = { min: 0.2, max: 2.5 }

export const toWorld = (k: Cam, p: Pt): Pt => ({ x: (p.x - k.tx) / k.s, y: (p.y - k.ty) / k.s })
export const toScreen = (k: Cam, p: Pt): Pt => ({ x: k.tx + p.x * k.s, y: k.ty + p.y * k.s })

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/** at(화면 좌표)을 고정한 채 배율을 factor배 */
export function zoomAt(k: Cam, factor: number, at: Pt, z: Zoom = DEFAULT_ZOOM): Cam {
  const s = clamp(k.s * factor, z.min, z.max)
  const w = toWorld(k, at)
  return { s, tx: at.x - w.x * s, ty: at.y - w.y * s }
}

export interface Viewport { w: number; h: number; top?: number } // top = 위에 겹친 막대 높이

/** r 전체가 화면 가운데 보이게. 배율은 maxS를 넘지 않는다. */
export function fit(r: Rect, vp: Viewport, maxS: number, z: Zoom = DEFAULT_ZOOM): Cam {
  const top = vp.top ?? 0
  const pad = vp.w < 600 ? 16 : 48
  const s = clamp(Math.min(maxS, (vp.w - pad * 2) / r.w, (vp.h - top - pad * 2) / r.h), z.min, z.max)
  return { s, tx: vp.w / 2 - (r.x + r.w / 2) * s, ty: top + (vp.h - top) / 2 - (r.y + r.h / 2) * s }
}

/** r(보드 좌표)이 화면 안쪽 margin 안에 들어오게 잘린 만큼만 옮김(배율 그대로, H5 2026-11-14). 화면보다 긴 축은 inner(누른 칸)로, 그것도 길면 시작 쪽을 맞춤 */
export function reveal(k: Cam, r: Rect, vp: Viewport, margin: number, inner?: Rect): Cam {
  const top = vp.top ?? 0
  const axis = (t: number, a: number, len: number, ia: number | undefined, ilen: number | undefined, v0: number, vlen: number) => {
    const lo = v0 + margin, hi = v0 + vlen - margin
    if (len * k.s > hi - lo && ia !== undefined && ilen !== undefined) [a, len] = [ia, ilen]
    const start = t + a * k.s, end = start + len * k.s
    if (end - start > hi - lo || start < lo) return t + lo - start
    return end > hi ? t + hi - end : t
  }
  return { s: k.s, tx: axis(k.tx, r.x, r.w, inner?.x, inner?.w, 0, vp.w), ty: axis(k.ty, r.y, r.h, inner?.y, inner?.h, top, vp.h - top) }
}

/**
 * 보기 모드 범위 제한(H3): 배율은 전체 맞춤 배율 이상, 내용이 화면보다 작으면 가운데 고정,
 * 크면 내용 가장자리가 화면 안쪽으로 들어오지 않게.
 */
export function clampToContent(k: Cam, content: Rect, vp: Viewport, minS: number, z: Zoom = DEFAULT_ZOOM): Cam {
  const top = vp.top ?? 0
  const s = clamp(k.s, Math.min(minS, z.max), z.max)
  const axis = (t: number, start: number, len: number, view0: number, viewLen: number) => {
    const size = len * s
    if (size <= viewLen) return view0 + (viewLen - size) / 2 - start * s
    return clamp(t, view0 + viewLen - (start + len) * s, view0 - start * s)
  }
  return { s, tx: axis(k.tx, content.x, content.w, 0, vp.w), ty: axis(k.ty, content.y, content.h, top, vp.h - top) }
}

export interface ExpandInset { top: number; left?: number; right?: number } // 화면 px: 위 막대·옆 서랍에 가리는 만큼

/** C2-1 펼친 항목 r(보드 좌표)을 배율 1로: 가로 = 가리지 않는 폭의 가운데(좁으면 왼쪽 맞춤), 윗변 = inset.top */
export function expandCam(r: Rect, vp: Viewport, inset: ExpandInset, z: Zoom = DEFAULT_ZOOM): Cam {
  const s = clamp(1, z.min, z.max), l = inset.left ?? 0, w = vp.w - l - (inset.right ?? 0)
  return { s, tx: l + Math.max(0, (w - r.w * s) / 2) - r.x * s, ty: inset.top - r.y * s }
}

/** a -> b 사이 t(0~1) 지점. 카메라 이동 애니메이션용 */
export const lerpCam = (a: Cam, b: Cam, t: number): Cam => ({ s: a.s + (b.s - a.s) * t, tx: a.tx + (b.tx - a.tx) * t, ty: a.ty + (b.ty - a.ty) * t })

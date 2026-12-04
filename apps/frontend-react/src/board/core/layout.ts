import type { BoardItem, Rect } from './types'

// 항목 배치 계산(위치·크기·겹침 순서). 상태는 사용처가 가지므로 바뀐 칸만 돌려준다(H4).

export interface SizeLimit { minW: number; minH: number; maxW: number; maxH: number }
export const DEFAULT_SIZE: SizeLimit = { minW: 120, minH: 80, maxW: 1200, maxH: 1200 }

export type ItemPatch = Partial<Omit<BoardItem, 'id'>> & { id: string }

/** 항목 전체를 감싸는 사각형(없으면 undefined) */
export function bounds(items: readonly Rect[]): Rect | undefined {
  if (!items.length) return undefined
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const r of items) {
    x0 = Math.min(x0, r.x)
    y0 = Math.min(y0, r.y)
    x1 = Math.max(x1, r.x + r.w)
    y1 = Math.max(y1, r.y + r.h)
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

export const nextZ = (items: readonly BoardItem[]) => items.reduce((m, it) => Math.max(m, it.z), 0) + 1

/** 맨 앞으로. 이미 맨 앞이면 undefined(바꿀 것 없음) */
export function bringToFront(items: readonly BoardItem[], id: string): ItemPatch | undefined {
  const it = items.find((x) => x.id === id)
  if (!it || items.every((x) => x.id === id || x.z < it.z)) return undefined
  return { id, z: nextZ(items) }
}

/** 크기 손잡이 자리: n·s = 위·아래, w·e = 왼쪽·오른쪽. 꼭짓점 넷 + 변 넷(변 = Nexus 탁자에서 더함, edgeResize) */
export type Corner = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w'
export const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se']
export const SIDES: readonly Corner[] = ['n', 's', 'e', 'w']

// 움직이는 변: west·north = 왼쪽·위 변을 끎, horiz·vert = 폭·높이가 바뀜(변 손잡이는 한 축만)
const axes = (c: Corner) => ({ west: c.includes('w'), north: c.includes('n'), horiz: c !== 'n' && c !== 's', vert: c !== 'e' && c !== 'w' })

/** 모서리 크기 조절: 반대 모서리 고정, 끈 거리(보드 좌표)만큼 한도 안으로. 왼쪽·위를 끌면 x·y도 바뀜 */
export function resizedFrom(r0: Rect, c: Corner, dx: number, dy: number, lim: SizeLimit = DEFAULT_SIZE): Rect {
  const { west, north, horiz, vert } = axes(c)
  const w = horiz ? Math.round(Math.min(lim.maxW, Math.max(lim.minW, r0.w + (west ? -dx : dx)))) : r0.w
  const h = vert ? Math.round(Math.min(lim.maxH, Math.max(lim.minH, r0.h + (north ? -dy : dy)))) : r0.h
  return { x: west ? r0.x + r0.w - w : r0.x, y: north ? r0.y + r0.h - h : r0.y, w, h }
}

/** 놓을 때 격자: 움직인 변만 맞추고 반대 변은 그대로(한 칸보다 작아지지 않게) */
export function snapResize(r0: Rect, r: Rect, c: Corner, grid?: number): Rect {
  const { west, north, horiz, vert } = axes(c), min = grid ?? 1
  const right = r0.x + r0.w, bottom = r0.y + r0.h
  const x = west ? Math.min(snapTo(r.x, grid), right - min) : r0.x
  const y = north ? Math.min(snapTo(r.y, grid), bottom - min) : r0.y
  const w = !horiz ? r0.w : west ? right - x : Math.max(min, snapTo(r.w, grid))
  const h = !vert ? r0.h : north ? bottom - y : Math.max(min, snapTo(r.h, grid))
  return { x, y, w, h }
}

/** 격자 맞춤: grid 배수로 반올림(0.5 = 올림), grid 없으면 1px */
export const snapTo = (v: number, grid?: number) => (grid ? Math.round(v / grid) * grid : Math.round(v)) + 0 // + 0: -0 대신 0

/** 사각형을 사방으로 pad만큼 넓힌다 */
export const inflate = (r: Rect, pad: number): Rect => ({ x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 })

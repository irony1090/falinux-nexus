import { CAM_PAD_BOTTOM, SNAP_GAP } from '../deskSpace'

// ES(화면 가장자리 맞춤, vault REF-edge-snap.md)의 계산(순수 함수). 단위 = 화면 px, 화면 왼쪽 위가 (0, 0)
export const EDGE_BAND = 64 // 가장자리 띠 폭(01-01 사용자)
export const EDGE_STILL_MS = 600 // 머리 띠를 누른 채 이만큼 가만히 = 켜짐(01-01 사용자)
export const EDGE_DOT = 34 // 한가운데 점의 반지름(누를 수 있는 범위)

export type EdgeSlot = 'tl' | 't' | 'tr' | 'l' | 'c' | 'r' | 'bl' | 'b' | 'br'
interface Size { w: number; h: number }
export interface Box extends Size { x: number; y: number }

// 띠 전부가 칸: 각 변의 양 끝 1/4 = 귀(화면 1/4), 가운데 = 1/2. 한가운데 점 = 1/4 크기로 가운데
export function edgeSlotAt(p: { x: number; y: number }, v: Size): EdgeSlot | null {
  const fx = p.x < v.w / 4 ? 'l' : p.x > v.w * 0.75 ? 'r' : '', fy = p.y < v.h / 4 ? 't' : p.y > v.h * 0.75 ? 'b' : ''
  if (p.x < EDGE_BAND || p.x > v.w - EDGE_BAND) return `${fy}${p.x < EDGE_BAND ? 'l' : 'r'}` as EdgeSlot
  if (p.y < EDGE_BAND || p.y > v.h - EDGE_BAND) return `${p.y < EDGE_BAND ? 't' : 'b'}${fx}` as EdgeSlot
  const c = dotAt(v)
  return Math.hypot(p.x - c.x, p.y - c.y) < EDGE_DOT ? 'c' : null
}
export const dotAt = (v: Size) => ({ x: v.w / 2, y: (v.h - CAM_PAD_BOTTOM) / 2 })

export const isHalf = (k: EdgeSlot) => k.length === 1 && k !== 'c'

// 칸 자리: 화면(카드 맞춤과 같은 여백: 옆·위 0)을 가로·세로 반으로, 칸 사이 = 탁자 기준 SNAP_GAP(s = 배율). 카드 최소(min, 화면 px)보다 좁으면 최소 크기로 그 칸의 벽에 붙임(가운데 칸은 가운데로), max를 넘지 않음
export function edgeCell(k: EdgeSlot, v: Size, s: number, min: Size, max: number): Box {
  const axis = (len: number, lo: boolean, hi: boolean, mid: boolean, least: number) => {
    const size = Math.min(max, Math.max(least, mid || lo || hi ? (len - SNAP_GAP * s) / 2 : len))
    const f = lo ? 0 : hi ? 1 : 0.5
    return { at: (len - size) * f, size }
  }
  const c = k === 'c', x = axis(v.w, k.includes('l'), k.includes('r'), c, min.w), y = axis(v.h - CAM_PAD_BOTTOM, k.includes('t'), k.startsWith('b'), c, min.h)
  return { x: x.at, y: y.at, w: x.size, h: y.size }
}

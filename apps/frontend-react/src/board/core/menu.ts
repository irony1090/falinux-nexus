import type { Pt } from './types'

// GP3(드래그 유지 메뉴) 계산: 줄 고르기·다음 겹 게이지·취소. 규칙 = vault REF-util-board-gesture.md 8절(시안 fl.js)
// 좌표는 모두 보드 화면(host) 기준 px. side = 목록·다음 겹이 열리는 가로 쪽(1 = 오른쪽, -1 = 왼쪽), dir = 첫 목록이 손가락 위(up)인지 옆(side)인지

export const MENU = {
  gapX: 26, // 누른 점에서 첫 목록 가장자리까지(옆)
  gapY: 30, // 누른 점에서 첫 목록 아래 가장자리까지(위)
  armX: 18, // 누른 점에서 목록 쪽으로 이만큼 넘게 옮기면 줄 강조
  zoneR: 18, // 가운데 원 반지름: 이 안에서 떼면 취소
  far: 420, // 누른 점에서 이보다 멀면 취소
  edge: 8, // 화면 가장자리 여백
  slack: 2.5, // 줄 판정 위아래 여유
  gaugeFrom: 8, // 게이지 시작 = 줄 시작 + 이만큼
  gaugeTo: 14, // 게이지 끝 = ▸ 자리(줄 끝 - 이만큼)
  childGap: 6, // 다음 겹이 줄 끝에서 떨어진 거리
} as const

export interface RowGeo { top: number; h: number; left: number; w: number } // 목록 기준
export interface LevelGeo { left: number; top: number; w: number; h: number; rows: RowGeo[] }
export type Side = 1 | -1
export type Dir = 'up' | 'side'

/** 첫 목록이 열릴 쪽: 오른쪽에 자리가 없으면 왼쪽 */
export const sideFor = (nearX: number, w: number, W: number): Side => (nearX + w > W - MENU.edge ? -1 : 1)

/** 목록 자리. nearX = 누른 점 쪽 가장자리 x, cy = 줄들의 가운데가 올 y, mid = 목록 안 줄들의 가운데 */
export function placeLevel(nearX: number, cy: number, w: number, h: number, mid: number, side: Side, W: number, H: number) {
  const left = side > 0 ? nearX : nearX - w
  return { left: Math.max(MENU.edge, Math.min(W - MENU.edge - w, left)), top: Math.max(MENU.edge, Math.min(H - MENU.edge - h, cy - mid)) }
}

/** 첫 목록 자리(2026-11-15 사용자): 손가락 위·가로 가운데 -> 위에 자리가 없으면 왼쪽(오른손잡이에게 보이는 쪽) -> 왼쪽도 없으면 오른쪽 */
export function placeFirst(at: Pt, w: number, h: number, mid: number, W: number, H: number): { dir: Dir; side: Side; left: number; top: number } {
  const top = at.y - MENU.gapY - h
  if (top >= MENU.edge) {
    const left = Math.max(MENU.edge, Math.min(W - MENU.edge - w, at.x - w / 2))
    return { dir: 'up', side: at.x > W / 2 ? -1 : 1, left, top }
  }
  const side: Side = at.x - MENU.gapX - w >= MENU.edge ? -1 : 1
  return { dir: 'side', side, ...placeLevel(at.x + side * MENU.gapX, at.y, w, h, mid, side, W, H) }
}

/** 줄들의 가운데(목록 기준 y) */
export const rowsMid = (rows: RowGeo[]) => (rows.length ? (rows[0].top + rows[rows.length - 1].top + rows[rows.length - 1].h) / 2 : 0)

const near = (lv: LevelGeo, side: Side) => (side > 0 ? lv.left : lv.left + lv.w)

/** 지금 고르는 겹. -1 = 없음(가운데 원 안·너무 멂·아직 목록 쪽으로 안 옮김). 첫 목록이 위(up)면 위로 armX 넘게 옮겨야 함 */
export function activeLevel(levels: (LevelGeo | undefined)[], p: Pt, p0: Pt, side: Side, dir: Dir = 'side'): number {
  const d = Math.hypot(p.x - p0.x, p.y - p0.y)
  if (d <= MENU.zoneR || d > MENU.far) return -1
  for (let i = levels.length - 1; i >= 0; i--) {
    const lv = levels[i]
    if (!lv) continue
    const on = i === 0 ? (dir === 'up' ? p0.y - p.y >= MENU.armX : side * p.x >= side * p0.x + MENU.armX) : side * p.x >= side * near(lv, side) - 4
    if (on) return i
  }
  return -1
}

/** HP(REF-hold-pick.md): 누른 점 a에서 b로 옮긴 방향이 첫 목록 쪽인가 = 목록 쪽 90도 부채꼴(경계 포함). 위 목록 = 위, 옆 목록 = side 쪽 */
export const towardMenu = (a: Pt, b: Pt, side: Side, dir: Dir) => {
  const dx = b.x - a.x, dy = b.y - a.y
  return dir === 'up' ? -dy >= Math.abs(dx) : side * dx >= Math.abs(dy)
}

/** y 높이의 줄 번호, 없으면 -1 */
export function rowAt(lv: LevelGeo, y: number): number {
  return lv.rows.findIndex((r) => y >= lv.top + r.top - MENU.slack && y < lv.top + r.top + r.h + MENU.slack)
}

/** 다음 겹 게이지(0~1). 줄마다 너비가 달라 목록 상자 대신 그 줄의 양 끝 기준. len = 다 차는 거리 상한(0 = 줄 끝까지), x0 = 시작 x(위 목록 = 손가락 x, 없으면 줄 시작) */
export function gaugeAt(lv: LevelGeo, row: number, x: number, side: Side, len = 0, x0?: number): number {
  const r = lv.rows[row]
  if (!r) return 0
  const rl = lv.left + r.left, rr = rl + r.w
  const from = Math.max(side * (side > 0 ? rl : rr) + MENU.gaugeFrom, x0 === undefined ? -Infinity : side * x0)
  const span = side * (side > 0 ? rr : rl) - MENU.gaugeTo - from
  const k = (side * x - from) / (len > 0 ? Math.min(len, span) : span)
  return Math.max(0, Math.min(1, k))
}

/** 다음 겹을 붙일 자리: 그 줄 끝 + childGap, 그 줄 높이 가운데 */
export function childAnchor(lv: LevelGeo, row: number, side: Side): Pt {
  const r = lv.rows[row]
  const rl = lv.left + r.left
  return { x: (side > 0 ? rl + r.w : rl) + side * MENU.childGap, y: lv.top + r.top + r.h / 2 }
}

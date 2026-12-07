import type { Pt, Rect } from './types'

// 크기 라벨 자리(화면 px, Nexus 작업M): 잡은 쪽 바깥(dir -1·0·1, 0 = 가운데), 화면 안쪽 inset 밖으로 나가면 안으로 밀어 넣음
export interface Inset { top: number; right: number; bottom: number; left: number }
export const NO_INSET: Inset = { top: 0, right: 0, bottom: 0, left: 0 }
export interface Dir { x: -1 | 0 | 1; y: -1 | 0 | 1 }

const clampIn = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)))

export function tagAt(r: Rect, dir: Dir, tag: { w: number; h: number }, view: { w: number; h: number }, inset: Inset = NO_INSET, gap = 8): Pt {
  const x = dir.x > 0 ? r.x + r.w + gap : dir.x < 0 ? r.x - gap - tag.w : r.x + (r.w - tag.w) / 2
  const y = dir.y > 0 ? r.y + r.h + gap : dir.y < 0 ? r.y - gap - tag.h : r.y + (r.h - tag.h) / 2
  return { x: clampIn(x, inset.left, view.w - inset.right - tag.w), y: clampIn(y, inset.top, view.h - inset.bottom - tag.h) }
}

// 꼭짓점·변 이름 -> 방향. 보드 Corner(n·s·e·w 조합)와 구역 손잡이(t·b·l·r 조합) 둘 다
export function dirOf(c: string): Dir {
  const has = (a: string, b: string) => c.includes(a) || c.includes(b)
  return { x: has('e', 'r') ? 1 : has('w', 'l') ? -1 : 0, y: has('s', 'b') ? 1 : has('n', 't') ? -1 : 0 }
}

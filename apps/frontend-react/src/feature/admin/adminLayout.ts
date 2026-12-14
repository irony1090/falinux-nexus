import { place } from '@/feature/desk/place'
import type { AdminCard } from './adminUrl'

// 관리 탁자 카드 자리 계산(AL(관리자 탁자 목록 셋)·AR(관리 탁자 자리 되돌리기), vault REF-public-page.md)
export const FOLD_H = 64 // 접힌 목록 카드 높이 = 머리 띠 + 요약 한 줄
export const LIST_GAP = 32 // 목록 카드를 세로로 쌓을 때 사이(12-14 사용자)
type Size = { w: number; h: number }

// 화면에 보이는 사각형 — 접힌 카드는 FOLD_H(저장된 h = 펼칠 때 높이)
export const shownOf = (c: AdminCard): AdminCard => (c.folded ? { ...c, h: FOLD_H } : c)
const overlaps = (a: AdminCard, b: AdminCard) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

// 목록 카드가 빠졌으면 채운다(옛 주소·처음). 처음이면 첫 목록만 펼치고, 나머지는 기존 목록 카드 아래로 접어서 쌓음
export function withLists(cs: AdminCard[], lists: readonly string[], size: (k: string) => Size): AdminCard[] {
  const missing = lists.filter((k) => !cs.some((c) => c.key === k))
  if (!missing.length) return cs
  const fresh = missing.length === lists.length
  const have = cs.filter((c) => lists.includes(c.key)).map(shownOf)
  let x = have[0]?.x ?? 0, y = have.length ? Math.max(...have.map((c) => c.y + c.h)) + LIST_GAP : 0
  const add = missing.map((key, i) => {
    const c: AdminCard = { key, x, y, ...size(key), parent: null, folded: !(fresh && i === 0) }
    y += shownOf(c).h + LIST_GAP
    return c
  })
  return [...add, ...cs]
}

// 펼친 카드 아래에서 겹치게 된 카드를 LIST_GAP 띄워 아래로 밂(밀린 카드가 또 겹치면 그것도). 접을 때는 안 당김(빈틈 그대로, 12-14 사용자)
export function pushBelow(cs: AdminCard[], key: string): AdminCard[] {
  const me = cs.find((c) => c.key === key)
  if (!me) return cs
  const solid = [shownOf(me)], moved = new Map<string, number>()
  for (const c of cs.filter((x) => x !== me && x.y >= me.y).sort((a, b) => a.y - b.y)) {
    let s = shownOf(c), hit = solid.filter((o) => overlaps(s, o))
    if (!hit.length) continue
    while (hit.length) { // 내려간 자리에서 먼저 밀린 카드와 또 겹치면 그 아래로
      s = { ...s, y: Math.max(...hit.map((o) => o.y + o.h)) + LIST_GAP }
      hit = solid.filter((o) => overlaps(s, o))
    }
    moved.set(c.key, s.y)
    solid.push(s)
  }
  return moved.size ? cs.map((c) => (moved.has(c.key) ? { ...c, y: moved.get(c.key)! } : c)) : cs
}

// AR: 목록 카드 = (0,0)부터 같은 x로 세로 쌓기, 나머지 = 연 곳이 놓인 뒤 그 옆에 place(화면 기준 없이 = 늘 같은 결과). 크기 = 처음 크기, 접힘·쌓임 순서 그대로
export function resetLayout(cs: AdminCard[], lists: readonly string[], size: (k: string) => Size): AdminCard[] {
  const at = new Map<string, AdminCard>()
  let y = 0
  for (const k of lists) {
    const c = cs.find((x) => x.key === k)
    if (!c) continue
    const n = { ...c, x: 0, y, ...size(k) }
    at.set(k, n)
    y += shownOf(n).h + LIST_GAP
  }
  let rest = cs.filter((c) => !at.has(c.key))
  while (rest.length) {
    const ready = rest.filter((c) => !c.parent || at.has(c.parent) || !cs.some((x) => x.key === c.parent))
    for (const c of ready.length ? ready : rest.slice(0, 1)) { // 고리(있을 수 없음)면 하나씩 풀어 멈추지 않게
      const sz = size(c.key), par = at.get(c.parent ?? '') ?? at.get(lists[0]) ?? null
      const p = place(sz, par && shownOf(par), null, [...at.values()].map(shownOf))
      at.set(c.key, { ...c, ...p, ...sz })
    }
    rest = rest.filter((c) => !at.has(c.key))
  }
  return cs.map((c) => at.get(c.key)!)
}

export const sameLayout = (a: AdminCard[], b: AdminCard[]) => a.length === b.length && a.every((c, i) => c.key === b[i].key && c.x === b[i].x && c.y === b[i].y && c.w === b[i].w && c.h === b[i].h)

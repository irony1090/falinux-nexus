import { place, PLACE_GAP, type PlaceRect } from '@/feature/desk/place'
import type { AdminCard } from './adminUrl'

// 관리 탁자 카드 자리 계산(AL(관리자 탁자 목록 셋)·AR(관리 탁자 자리 되돌리기), vault REF-public-page.md)
export const FOLD_H = 64 // 접힌 목록 카드 높이 = 머리 띠 + 요약 한 줄
export const LIST_GAP = 32 // 목록 카드를 세로로 쌓을 때 사이(12-14 사용자)
type Size = { w: number; h: number }

// 화면에 보이는 사각형 — 접힌 카드는 FOLD_H(저장된 h = 펼칠 때 높이)
export const shownOf = (c: AdminCard): AdminCard => (c.folded ? { ...c, h: FOLD_H } : c)
const overlaps = (a: PlaceRect, b: PlaceRect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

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

// 펼친 카드 아래에서 겹치게 된 카드를 LIST_GAP 띄워 아래로 밂(밀린 카드가 또 겹치면 그것도). 접을 때 당기기 = pullBelow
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

// AF(접으면 따라옴, 12-14 사용자): 접을 카드(펼친 상태)의 바닥 + LIST_GAP에 딱 붙고 x가 겹치는 카드를 사슬로 (h - FOLD_H)만큼 올림. 옮겨서 떨어진 카드는 그대로
export function pullBelow(cs: AdminCard[], key: string): AdminCard[] {
  const me = cs.find((c) => c.key === key)
  const d = me ? me.h - FOLD_H : 0
  if (!me || me.folded || d <= 0) return cs
  const moved = new Map<string, number>(), anchors: PlaceRect[] = [me]
  for (let a = anchors.shift(); a; a = anchors.shift()) {
    const top = a.y + a.h + LIST_GAP
    for (const c of cs) {
      const s = shownOf(c)
      if (c === me || moved.has(c.key) || Math.abs(s.y - top) >= 1 || !(s.x < a.x + a.w && a.x < s.x + s.w)) continue
      moved.set(c.key, s.y - d)
      anchors.push(s)
    }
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
      const p = placeFree(sz, par && shownOf(par), [...at.values()].map(shownOf), null) // 겹치면 둘레 빈자리(작은 것 ②)
      at.set(c.key, { ...c, ...p, ...sz })
    }
    rest = rest.filter((c) => !at.has(c.key))
  }
  return cs.map((c) => at.get(c.key)!)
}

// 새 카드 자리: place가 겹치는 자리를 주면(화면 쪽 20칸이 다 막혀 첫 자리 + 70% 미만 겹침은 그대로) 연 카드 오른쪽·아래·왼쪽·위, 그것도 막히면 가장 오른쪽 카드의 오른쪽
export function placeFree(size: Size, parent: PlaceRect | null, others: readonly PlaceRect[], view: { x: number; y: number } | null): { x: number; y: number } {
  const at = place(size, parent, null, others, view)
  const free = (p: { x: number; y: number }) => !others.some((o) => overlaps({ ...p, ...size }, o))
  if (free(at)) return at
  if (parent) {
    const p = parent
    const side = [
      { x: p.x + p.w + PLACE_GAP, y: p.y },
      { x: p.x, y: p.y + p.h + PLACE_GAP },
      { x: p.x - PLACE_GAP - size.w, y: p.y },
      { x: p.x, y: p.y - PLACE_GAP - size.h },
    ].find(free)
    if (side) return side
  }
  return { x: Math.max(...others.map((o) => o.x + o.w)) + PLACE_GAP, y: parent?.y ?? 0 }
}

export const sameLayout = (a: AdminCard[], b: AdminCard[]) => a.length === b.length && a.every((c, i) => c.key === b[i].key && c.x === b[i].x && c.y === b[i].y && c.w === b[i].w && c.h === b[i].h)

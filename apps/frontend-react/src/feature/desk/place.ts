// 새 카드 자리 — 서버 internal/supervisor/board/place.go를 그대로 옮김(관리 탁자처럼 서버가 자리를 정하지 않는 탁자용). 자리-1(부모와 이음선) ~ 자리-3(완전히 가리면 사선으로)
export const PLACE_GAP = 32 // 부모와의 간격·사선으로 비켜 놓는 양
const COVER = 0.7 // 어떤 카드 넓이의 이만큼을 덮으면 "가림"
const MAX_SHIFT = 20
const MAX_RAY = 20 // 화면 쪽 자리가 막히면 같은 방향으로 GAP씩 더 멀리, 이만큼까지

export type PlaceRect = { x: number; y: number; w: number; h: number }
type Size = { w: number; h: number }
type Pt = { x: number; y: number }

const overlaps = (r: PlaceRect, o: PlaceRect) => r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h
const covers = (r: PlaceRect, o: PlaceRect) => {
  const w = Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x), h = Math.min(r.y + r.h, o.y + o.h) - Math.max(r.y, o.y)
  return w > 0 && h > 0 && o.w > 0 && o.h > 0 && w * h >= COVER * o.w * o.h
}

// 새 카드의 왼쪽 위. others = 그 탁자의 다른 카드 전부(부모 포함). at이 있으면 그 자리가 기준, 없으면 부모 주변(오른쪽 -> 아래 -> 왼쪽 -> 위), 둘 다 없으면 (0, 0)
// view = 화면 가운데(보드 좌표) — 부모 밖이면 부모 중심에서 그 방향으로(towardView)
export function place(size: Size, parent: PlaceRect | null, at: Pt | null, others: readonly PlaceRect[], view: Pt | null = null): Pt {
  let base: Pt = { x: 0, y: 0 }
  if (at) base = at
  else if (parent) {
    const p = parent
    const ray = towardView(size, p, view, others)
    if (ray?.free) return ray.free
    if (ray) return stepOff(size, ray.first, others)
    const cands = [
      { x: p.x + p.w + PLACE_GAP, y: p.y },
      { x: p.x, y: p.y + p.h + PLACE_GAP },
      { x: p.x - PLACE_GAP - size.w, y: p.y },
      { x: p.x, y: p.y - PLACE_GAP - size.h },
    ]
    const free = cands.find((c) => !others.some((o) => overlaps({ ...c, ...size }, o)))
    if (free) return free
    base = cands[0]
  }
  return stepOff(size, base, others)
}

// 작업D(서버 place.go towardView와 같게): 새 카드 중심을 부모 중심에서 view로 가는 선 위, 부모와 GAP 떨어지는 가장 가까운 곳에.
// 막히면 같은 방향으로 GAP씩 더 멀리. undefined = view가 없거나 부모 안(상하좌우 그대로)
function towardView(size: Size, p: PlaceRect, view: Pt | null, others: readonly PlaceRect[]): { free?: Pt; first: Pt } | undefined {
  if (!view || (view.x >= p.x && view.x <= p.x + p.w && view.y >= p.y && view.y <= p.y + p.h)) return
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2, l = Math.hypot(view.x - cx, view.y - cy)
  const dx = (view.x - cx) / l, dy = (view.y - cy) / l, hw = size.w / 2, hh = size.h / 2
  const t = Math.min(dx ? (p.w / 2 + PLACE_GAP + hw) / Math.abs(dx) : Infinity, dy ? (p.h / 2 + PLACE_GAP + hh) / Math.abs(dy) : Infinity)
  let first: Pt | undefined
  for (let k = 0; k <= MAX_RAY; k++) {
    const d = t + k * PLACE_GAP
    const c = { x: goRound(cx + dx * d - hw), y: goRound(cy + dy * d - hh) }
    first ??= c
    if (!others.some((o) => overlaps({ ...c, ...size }, o))) return { free: c, first }
  }
  return { first: first! }
}
const goRound = (v: number) => Math.sign(v) * Math.round(Math.abs(v)) // Go math.Round(0.5는 0에서 먼 쪽)와 같게

// 가려지는 카드가 있으면 그 카드에서 (+GAP, +GAP)으로 비켜 놓는다. 한 번 가려졌던 카드는 다시 보지 않는다(계단을 거슬러 올라가 맴돌지 않게)
function stepOff(size: Size, p: Pt, others: readonly PlaceRect[]): Pt {
  const seen = others.map(() => false)
  for (let n = 0; n < MAX_SHIFT; n++) {
    const cur = { ...p, ...size }
    let pick = -1
    others.forEach((o, i) => {
      if (seen[i] || !covers(cur, o)) return
      seen[i] = true
      if (pick < 0 || o.x + o.y > others[pick].x + others[pick].y) pick = i // 가장 오른쪽 아래 카드에서 비켜야 계단 끝에 놓인다
    })
    if (pick < 0) return p
    p = { x: others[pick].x + PLACE_GAP, y: others[pick].y + PLACE_GAP }
  }
  return p
}

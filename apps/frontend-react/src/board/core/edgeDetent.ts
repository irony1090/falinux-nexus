import type { Cam, Rect } from './types'
import type { Viewport } from './camera'

// ED(카드 끝 걸림, vault REF-edge-detent.md): 화면을 옮길 때 카드 변이 화면 끝(선)에 닿으면 멈추고, 같은 쪽으로 ED_PUSH 넘게 더 밀면 넘친 만큼 이어감. 가로·세로 따로
export const ED_PUSH = 160, ED_REST = 400 // 화면 px · ms(이만큼 쉬면 밀어 둔 양을 잊음)
export const ED_REARM = 24 // 선에서 이만큼 벗어난 적이 있어야 그 선에 걸림(맞춤·도착 자리에서 출발할 때 안 걸리게)
export const ED_PASS = 800 // 관성이 이 속도(px/s) 이상이면 안 걸리고 지나감

export type EdgeLines = readonly [number, number] // 카메라 tx(또는 ty) 값: 카드 시작 변 = 화면 시작 끝 · 카드 끝 변 = 화면 끝
export interface EdgeState { pos: number; lines: EdgeLines; armed: [boolean, boolean]; held: boolean; kept: boolean; acc: number; t: number } // kept = 걸린 채 손을 뗐다가 다시 누름
export const newEdge = (): EdgeState => ({ pos: NaN, lines: [NaN, NaN], armed: [false, false], held: false, kept: false, acc: 0, t: 0 })
// 새로 누름: 밀어서 걸린 선은 그대로 걸려 있음(밀어 둔 양만 0부터). 안 걸렸으면 새 출발(01-01 "빠져 나가는것도 걸림")
export const edgePress = (e: EdgeState): EdgeState => (e.held ? { ...e, kept: true, acc: 0 } : newEdge())
// 뗄 때 관성 없이 선에 머무나: 천천히 뗐거나, 이미 걸린 채 누른 것(빠르게 튕겨도 ED_PUSH를 밀어야 빠져나감)
export const edgeStays = (e: EdgeState, v: number) => e.held && (e.kept || Math.abs(v) < ED_PASS)

// 카드가 다른 축으로 화면을 벗어나 안 보이면 그 축의 선 없음. bottom = 아래 여백(카드 맞춤과 같은 칸이어야 맞춤 자리와 선이 일치)
export function edgeLines(k: Cam, r: Rect, vp: Viewport, bottom: number): { x?: EdgeLines; y?: EdgeLines } {
  const top = vp.top ?? 0, l = k.tx + r.x * k.s, t = k.ty + r.y * k.s
  return {
    x: t < vp.h && t + r.h * k.s > top ? [-r.x * k.s, vp.w - (r.x + r.w) * k.s] : undefined,
    y: l < vp.w && l + r.w * k.s > 0 ? [top - r.y * k.s, vp.h - bottom - (r.y + r.h) * k.s] : undefined,
  }
}

// 한 축을 pos에서 d만큼 옮길 때 걸림을 넣은 d. hit = 이번에 새로 멈춤. pass = 안 걸리고 지나감(빠른 관성)
export function edgeStep(e: EdgeState, pos: number, d: number, lines: EdgeLines | undefined, now: number, pass = false): { d: number; hit?: boolean } {
  if (!lines) return (Object.assign(e, newEdge()), { d })
  // 순서 의존: 이 함수 밖에서 카메라·카드가 바뀌었으면(맞춤·도착·확대) 걸림 상태를 버리고 지금 자리에서 다시 시작
  if (!(Math.abs(e.pos - pos) < 0.01 && Math.abs(e.lines[0] - lines[0]) < 0.01 && Math.abs(e.lines[1] - lines[1]) < 0.01)) Object.assign(e, newEdge(), { lines })
  const far = (i: 0 | 1, p: number) => Math.abs(p - lines[i]) >= ED_REARM
  if (now - e.t > ED_REST) e.acc = 0
  e.t = now
  for (const i of [0, 1] as const) if (far(i, pos)) e.armed[i] = true
  const done = (to: number, hit?: boolean) => ((e.pos = to), { d: to - pos, hit })
  if (!d) return done(pos)
  let to = pos + d
  if (e.held) {
    e.acc += d
    if (!pass && Math.abs(e.acc) <= ED_PUSH) return done(pos)
    if (!pass) to = pos + e.acc - Math.sign(e.acc) * ED_PUSH
    e.held = e.kept = false
    e.acc = 0
  }
  const on = ([0, 1] as const).filter((i) => e.armed[i] && (pos - lines[i]) * (to - lines[i]) <= 0).sort((a, b) => Math.abs(lines[a] - pos) - Math.abs(lines[b] - pos))
  if (!on.length) return done(to)
  if (pass) {
    for (const i of on) e.armed[i] = false
    return done(to)
  }
  const at = lines[on[0]]
  for (const i of [0, 1] as const) if (!far(i, at)) e.armed[i] = false // 거의 겹친 두 선(꽉 찬 카드)은 한 번만
  e.held = true
  return done(at, true)
}

import type { Pt } from './types'

// 끌기를 뗄 때의 움직임 측정(던지기 판정 재료). 보드는 판정 기준 숫자를 모른다 = 측정값만(기준은 사용처, 예: feature/desk/fling.ts)

/** 놓기 직전 움직임. 단위 = 보드 기준 화면 px·ms */
export interface FlingMotion {
  v: number // 최근 구간 속도(px/ms). 기록이 짧거나 멈췄다 떼면 0
  dir: Pt // 구간 처음 -> 끝 단위 방향(v = 0이면 0,0)
  turn: number // 구간 앞 절반·뒤 절반 방향 차(도, 0~180). 어느 조각이 3px 미만이면 0
  dist: number // 누른 곳 -> 놓은 곳 거리(px)
}

export interface FlingSample { t: number; p: Pt }
export interface FlingClock { win: number; minMs: number; stillMs: number } // 재는 구간 · 최소 기록 길이 · 이만큼 멈췄다 떼면 0

const TURN_MIN_PX = 3

export const NO_MOTION: FlingMotion = { v: 0, dir: { x: 0, y: 0 }, turn: 0, dist: 0 }

// 시안(FL-A) velocity()와 같은 식 + 기존 velocity()의 멈춤·최소 시간 규칙
export function measureFling(samples: readonly FlingSample[], now: number, start: Pt, end: Pt, c: FlingClock): FlingMotion {
  const dist = Math.hypot(end.x - start.x, end.y - start.y)
  const last = samples[samples.length - 1]
  const s = samples.filter((q) => now - q.t <= c.win)
  if (!last || now - last.t > c.stillMs || s.length < 2) return { ...NO_MOTION, dist }
  const a = s[0], b = s[s.length - 1], dt = b.t - a.t
  if (dt < c.minMs) return { ...NO_MOTION, dist }
  const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, len = Math.hypot(dx, dy)
  if (!len) return { ...NO_MOTION, dist }
  const m = s[Math.floor(s.length / 2)]
  let turn = (Math.abs(Math.atan2(m.p.y - a.p.y, m.p.x - a.p.x) - Math.atan2(b.p.y - m.p.y, b.p.x - m.p.x)) * 180) / Math.PI
  if (turn > 180) turn = 360 - turn
  if (Math.hypot(m.p.x - a.p.x, m.p.y - a.p.y) < TURN_MIN_PX || Math.hypot(b.p.x - m.p.x, b.p.y - m.p.y) < TURN_MIN_PX) turn = 0
  return { v: len / dt, dir: { x: dx / len, y: dy / len }, turn, dist }
}

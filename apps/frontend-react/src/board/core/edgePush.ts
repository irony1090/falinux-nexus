import type { Pt } from './types'

// 끄는 동안 화면 가장자리에 닿으면 카메라를 그 방향으로 밂(12-05, vault REF-camera-mode.md "가장자리 카메라 밀기")
export const PUSH_EDGE = 28 // 가장자리 이만큼 안이면 밂(px)
export const PUSH_SPEED = 14 // 한 프레임 최대 이동(px), 가장자리에서 깊을수록 빠름·밖은 최대

export interface Box { left: number; top: number; right: number; bottom: number }

/** 점 p가 r 가장자리 안이면 카메라 이동량(tx·ty에 더함 = 바깥쪽 내용이 들어옴), 아니면 0 */
export function edgePush(p: Pt, r: Box): Pt {
  const k = (v: number) => Math.min(PUSH_SPEED, (v / PUSH_EDGE) * PUSH_SPEED)
  const x = p.x < r.left + PUSH_EDGE ? k(r.left + PUSH_EDGE - p.x) : p.x > r.right - PUSH_EDGE ? -k(p.x - (r.right - PUSH_EDGE)) : 0
  const y = p.y < r.top + PUSH_EDGE ? k(r.top + PUSH_EDGE - p.y) : p.y > r.bottom - PUSH_EDGE ? -k(p.y - (r.bottom - PUSH_EDGE)) : 0
  return { x, y }
}

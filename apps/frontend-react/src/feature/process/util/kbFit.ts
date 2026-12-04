import type { Cam } from '@/board/core/types'

// 키보드가 열린 동안 포커스 터미널 카드 전체를 보이는 영역에 넣는 카메라(F6-Q1 카메라 방식, vault REF-react-rework-f6.md).
// area = 보드 화면 px: 가로 w, 세로 top ~ bottom(키보드·키 줄 위). 가로·세로 모두 들어가는 배율, 가운데
export const KB_FIT_PAD = 8
export const KB_FIT_MAX = 2 // F6-Q1c(확대 상한) = 머리 띠 두 번 누르기와 같음

export function containCam(r: { x: number; y: number; w: number; h: number }, area: { w: number; top: number; bottom: number }, minS: number, maxS = KB_FIT_MAX, pad = KB_FIT_PAD): Cam {
  const bw = Math.max(1, area.w - 2 * pad), bh = Math.max(1, area.bottom - area.top - 2 * pad)
  const s = Math.max(minS, Math.min(maxS, bw / r.w, bh / r.h))
  return { s, tx: area.w / 2 - (r.x + r.w / 2) * s, ty: (area.top + area.bottom) / 2 - (r.y + r.h / 2) * s }
}

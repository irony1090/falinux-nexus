import type { Pt } from '../core/types'

// WA(창 열림·닫힘 연출): 창(BoardWindow)과 이음선 층(Edges)이 같은 시간표를 씀. 창 바깥 칸 요소 -> 연출·화살표 시간 / 이음선 끝점(보드 좌표)
export const WIN_ANIM = { arrowMs: 160, revealMs: 240 } as const // 화살표 그리기 -> 화살표 끝에서 드러남(2026-11-27 사용자 "총 400ms")

const anims = new WeakMap<Element, { anim: Animation; arrowMs: number }>()
const tips = new WeakMap<Element, Pt>()

export const setWinAnim = (el: Element, v?: { anim: Animation; arrowMs: number }) => void (v ? anims.set(el, v) : anims.delete(el))
/** 이음선을 그린 비율 0~1(열림 = 0 -> 1, 닫힘 = 1 -> 0). 연출 중이 아니면 undefined = 다 그림 */
export function winArrowK(el: Element): number | undefined {
  const a = anims.get(el)
  if (!a || !a.arrowMs) return
  const t = a.anim.currentTime
  return Math.max(0, Math.min(1, (typeof t === 'number' ? t : 0) / a.arrowMs))
}
export const setWinTip = (el: Element, p: Pt) => void tips.set(el, p)
/** 이음선 화살표 끝(보드 좌표). 닫힘 연출이 지금 화살표 끝으로 줄어들게 */
export const winTip = (el: Element) => tips.get(el)

import type { SyntheticEvent } from 'react'

/*
 * BZP3(12-19, vault REF-base-zoom.md): 작게 볼 때(기준 배율 50% 등) Chrome 터치 보정이 칸 이름·아이콘 누름의 대상을 가까운 단추·라벨로 옮긴다
 * -> 길게 누르기가 시작되지 않고 뒤따르는 click이 그 단추(장비 지정 창 등)를 누름. gesture.ts touchTarget과 같은 판정으로 손가락 자리 요소로 되돌린다.
 * DirCell이 터치 pointerdown(capture)에서 재서 기록만 한다(전파는 안 멈춤 = 보드 제스처 보존). 칸 처리기는 pressTarget으로 판정, DgBtn·DgLbl은 옮겨진 click을 무시, ⋮ 묶음은 그 누름을 칸까지 올림
 */
export const CELL_CTL = 'button, a, input, [data-dg-lbl]'
let moved: { from: Element; to: Element } | null = null

// 터치 pointerdown: 옮겨진 누름이면 기록하고 true
export function noteCellDown(e: { target: EventTarget; clientX: number; clientY: number; pointerType: string; currentTarget: Element }): boolean {
  moved = null
  const t = e.target instanceof Element ? e.target : null
  if (e.pointerType !== 'touch' || !t) return false
  const under = t.ownerDocument.elementFromPoint(e.clientX, e.clientY)
  if (!under || t.contains(under) || !e.currentTarget.contains(under) || !t.closest(CELL_CTL) || under.closest(CELL_CTL)) return false
  moved = { from: t, to: under }
  return true
}
export const isMovedPress = (e: SyntheticEvent) => !!moved && e.target === moved.from
export const pressTarget = (e: SyntheticEvent): Element => (moved && e.target === moved.from ? moved.to : (e.target as Element))

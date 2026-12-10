// GT1: 보드가 확대된 부모(탁자 위 창) 안에 있을 때 화면 px / 레이아웃 px. 부모 배율이 없으면 정확히 1(평소 계산을 바꾸지 않음)
export function screenScale(el: HTMLElement): number {
  const w = el.offsetWidth
  if (!w) return 1
  const q = el.getBoundingClientRect().width / w
  return q > 0 && Math.abs(q - 1) > 0.002 ? q : 1
}

/** t가 el 안쪽의 다른 보드(창 안 보드) 소속이면 true = el 보드는 그 입력을 무시 */
export function foreign(el: Element, t: EventTarget | null): boolean {
  const h = t instanceof Element ? t.closest('[data-board-host]') : null
  return !!h && h !== el && el.contains(h)
}

/** el 안에서만 찾는 closest(창 안 보드가 바깥 보드의 data-board-ui 등을 자기 것으로 보지 않게) */
export function closestIn(el: Element, t: EventTarget | null, sel: string): Element | null {
  const f = t instanceof Element ? t.closest(sel) : null
  return f && el.contains(f) ? f : null
}

/** 대신 잡는 표(data-board-grip="항목 id", 예: 작게 볼 때 이름표) 위 누름 = 그 항목의 data-board-grip-to(없으면 항목)를 누른 것으로(NL1) */
export function gripTarget(el: Element, t: EventTarget | null): EventTarget | null {
  const id = closestIn(el, t, '[data-board-grip]')?.getAttribute('data-board-grip')
  if (!id) return t
  const item = el.querySelector(`[data-board-item="${CSS.escape(id)}"]`)
  return item?.querySelector('[data-board-grip-to]') ?? item ?? t
}

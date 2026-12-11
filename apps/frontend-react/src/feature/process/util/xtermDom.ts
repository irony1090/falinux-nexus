// xterm이 만든 DOM의 클래스 이름을 아는 곳은 여기 하나(그리기 방식이 DOM이든 WebGL이든 같은 이름)
export const termBoxOf = (target: EventTarget | null) => (target instanceof Element ? target.closest('.xterm') : null)
export const screenEl = (root: Element | null | undefined) => root?.querySelector<HTMLElement>('.xterm-screen') ?? null

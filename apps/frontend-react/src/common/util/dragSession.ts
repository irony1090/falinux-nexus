// 끌기 시작 판정 + 추적(Vue common/listener/dragSession.ts를 옮김, vault REF-util-drag.md) — 마우스 = 거리, 터치·펜 = 길게 누르기.
// 놓을 자리 계산은 쓰는 쪽이 한다. 쓰는 법: pointerdown에서 대상이면 down(e) -> start/move/drop/cancel. 터치 스크롤을 막으려면 blockTouch(root)

export type DragPoint = { x: number; y: number }

export interface DragSessionOptions {
  threshold: number // 마우스 = 이만큼 움직이면 시작(px)
  holdMs: number // 터치·펜 = 이만큼 누르고 있으면 시작
  holdSlop: number // 터치·펜 = 시작 전에 이만큼 움직이면 취소(스크롤로 봄)
}

type Events = { start: DragPoint; move: DragPoint; drop: DragPoint; cancel: void }
type Handler<K extends keyof Events> = (p: Events[K]) => void

const DEFAULTS: DragSessionOptions = { threshold: 6, holdMs: 500, holdSlop: 10 }
const EAT_MS = 400 // 끝난 뒤 이 안의 click·contextmenu는 버린다

export class DragSession {
  private opt: DragSessionOptions
  private state: 'idle' | 'pending' | 'dragging' = 'idle'
  private id = -1
  private from: DragPoint = { x: 0, y: 0 }
  private touch = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private eatUntil = 0
  private origin: EventTarget | null = null
  private eating = false
  private handlers: { [K in keyof Events]?: Handler<K> } = {}

  constructor(opt: Partial<DragSessionOptions> = {}) {
    this.opt = { ...DEFAULTS, ...opt }
  }

  on<K extends keyof Events>(k: K, fn: Handler<K>) {
    ;(this.handlers as Record<string, unknown>)[k] = fn
  }
  private emit<K extends keyof Events>(k: K, p: Events[K]) {
    ;(this.handlers[k] as Handler<K> | undefined)?.(p)
  }

  get dragging() {
    return this.state === 'dragging'
  }

  // 시작 대기. 이미 진행 중이거나 주 포인터·왼쪽 버튼이 아니면 false
  down(e: PointerEvent): boolean {
    if (this.state !== 'idle' || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return false
    this.state = 'pending'
    this.id = e.pointerId
    this.from = { x: e.clientX, y: e.clientY }
    this.touch = e.pointerType !== 'mouse'
    this.listen(true)
    if (this.touch) {
      // 손가락을 댄 요소에도 막기 — 끄는 중 그 요소가 다시 그려져 문서에서 빠지면 touchmove는 그 요소로만 간다(10-29 폰 실측)
      this.origin = e.target
      this.origin?.addEventListener('touchmove', this.onTouchMove, { passive: false })
      this.timer = setTimeout(() => this.begin(this.from), this.opt.holdMs)
    }
    return true
  }

  cancel() {
    if (this.state === 'idle') return
    this.finish()
    this.emit('cancel', undefined)
  }

  // 끄는 동안 root 안 터치 스크롤을 막는다. 터치 시작 전부터 비수동 리스너가 있어야 해서 따로 건다 — 해제 함수 반환
  blockTouch(root: HTMLElement): () => void {
    root.addEventListener('touchmove', this.onTouchMove, { passive: false })
    return () => root.removeEventListener('touchmove', this.onTouchMove)
  }

  private onTouchMove = (e: Event) => {
    if (this.state === 'dragging' && e.cancelable) e.preventDefault()
  }

  private begin(p: DragPoint) {
    if (this.state !== 'pending') return
    clearTimeout(this.timer)
    this.state = 'dragging'
    window.getSelection()?.removeAllRanges()
    this.emit('start', p)
  }

  private finish() {
    clearTimeout(this.timer)
    if (this.state === 'dragging') this.eatUntil = performance.now() + EAT_MS
    this.state = 'idle'
    this.id = -1
    this.origin?.removeEventListener('touchmove', this.onTouchMove)
    this.origin = null
    this.listen(false)
  }

  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.id) return
    const p = { x: e.clientX, y: e.clientY }
    if (this.state === 'pending') {
      const dist = Math.hypot(p.x - this.from.x, p.y - this.from.y)
      if (this.touch) {
        if (dist > this.opt.holdSlop) this.cancel()
        return
      }
      if (dist < this.opt.threshold) return
      this.begin(p)
    }
    this.emit('move', p)
  }

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.id) return
    if (this.state !== 'dragging') return this.cancel()
    this.finish()
    this.emit('drop', { x: e.clientX, y: e.clientY })
  }

  // 브라우저가 스크롤로 가져감·두 번째 손가락 = 취소
  private onCancel = (e: PointerEvent) => {
    if (e.pointerId === this.id) this.cancel()
  }
  private onOtherDown = (e: PointerEvent) => {
    if (e.pointerId !== this.id) this.cancel()
  }
  private onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || this.state !== 'dragging') return
    e.preventDefault()
    e.stopPropagation()
    this.cancel()
  }
  private onBlur = () => this.cancel()

  // 누르는 동안의 기본 메뉴(길게 누르기) + 끈 직후 손 뗀 자리의 click·메뉴
  private onEat = (e: Event) => {
    const busy = this.state !== 'idle' && e.type === 'contextmenu'
    if (!busy && performance.now() > this.eatUntil) return
    e.preventDefault()
    e.stopPropagation()
  }

  private listen(on: boolean) {
    const opt = { capture: true }
    const f = on ? window.addEventListener.bind(window) : window.removeEventListener.bind(window)
    f('pointermove', this.onMove as EventListener, opt)
    f('pointerup', this.onUp as EventListener, opt)
    f('pointercancel', this.onCancel as EventListener, opt)
    f('pointerdown', this.onOtherDown as EventListener, opt)
    f('keydown', this.onKey as EventListener, opt)
    f('blur', this.onBlur)
    // 먹는 리스너는 끝난 뒤에도 잠깐 일해야 해서 처음 down에서 한 번 걸고 dispose까지 둔다
    if (on && !this.eating) {
      this.eating = true
      window.addEventListener('contextmenu', this.onEat, { capture: true })
      window.addEventListener('click', this.onEat, { capture: true })
    }
  }

  dispose() {
    this.cancel()
    window.removeEventListener('contextmenu', this.onEat, { capture: true })
    window.removeEventListener('click', this.onEat, { capture: true })
    this.eating = false
  }
}

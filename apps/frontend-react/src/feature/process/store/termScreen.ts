import '@fontsource/cousine/400.css'
import '@fontsource/cousine/700.css'
import { Terminal } from '@xterm/xterm'
import { TERMINAL } from '@/theme/tokens'
import { fitCells } from '../util/termFit'
import { trackGl, usesGl } from './termGl'

// 터미널 화면 묶음: xterm을 만들고(글꼴·테마) 상자에 붙였다 떼고 상자에 맞는 칸 수를 잰다 = 그리기에 관한 것은 여기만.
// 그리기 방식(DOM·WebGL)은 termGl.ts가 고른다 — 이 묶음 밖에서는 어느 쪽인지 몰라도 된다(칸 수도 같다, util/termFit.ts).
// process 상태·소켓·버퍼에 쓰기·입력은 term.store가 맡고, 화면 값이 필요하면 이 묶음의 함수만 부른다 → vault REF-term-webgl.md G0

export interface TermScreen {
  readonly term: Terminal
  readonly fit: { proposeDimensions(): { cols: number; rows: number } | undefined } // headless 시험이 읽는다(window.__term) = fitSize
  mount(el: HTMLElement): void
  unmount(el: HTMLElement): void
  isOn(el: HTMLElement): boolean // xterm DOM이 지금 이 상자에 붙어 있나
  fitSize(): { cols: number; rows: number } | undefined // 붙은 상자에 맞는 칸 수(잴 수 없으면 undefined)
  resize(cols: number, rows: number): void
  focus(): boolean // 화면에 붙은 xterm만 — 붙었으면 true
  usesGl(): boolean // 지금 WebGL로 그리는 중인가(확인용)
  dispose(): void
}

const screens = new Set<TermScreen>()

// 터미널 글꼴·크기 고정: 기기·브라우저 글꼴 설정과 무관하게 칸 크기를 같게(주인과 보는 쪽 칸 수가 같아도 폰에서만 넘쳤음, vault REF-term-font.md)
const TERM_FONT_SIZE = 14
const TERM_FONT = 'Cousine, courier-new, courier, monospace'
const TERM_FONT_WAIT = 'courier-new, courier, monospace' // 받기 전(xterm 기본)
// 순서 의존: 받기 전에 연 터미널은 옛 글꼴로 칸을 잼 -> 다 받은 뒤 fontFamily를 실제로 바꿔야 xterm이 다시 잼(같은 값 대입은 무시됨).
// 그다음 주인은 칸 수를 다시 맞춰야 함 = TermView가 termFontReady() 뒤 layout
let fontOk = false, fontReady: Promise<void> | null = null
export const termFontReady = () =>
  (fontReady ??= Promise.all([document.fonts.load(`${TERM_FONT_SIZE}px Cousine`), document.fonts.load(`700 ${TERM_FONT_SIZE}px Cousine`)])
    .catch(() => undefined)
    .then(() => {
      fontOk = true
      for (const s of screens) s.term.options.fontFamily = TERM_FONT
    }))

const SCROLL_BAR = 14 // xterm 스크롤 막대 폭(ViewportConstants.DEFAULT_SCROLL_BAR_WIDTH)
let warned = false

// 붙은 상자에 맞는 칸 수. 상자·여백 읽기는 FitAddon.proposeDimensions와 같고, 칸 크기만 렌더러 값 대신 글자 크기로 계산(W-D2, util/termFit.ts)
function measure(term: Terminal) {
  const el = term.element, box = el?.parentElement
  if (!el || !box) return undefined
  const size = (term as unknown as { _core?: { _charSizeService?: { width: number; height: number } } })._core?._charSizeService
  if (!size) {
    if (!warned) console.warn('[TERM] xterm 글자 크기를 읽을 수 없음(_charSizeService) — 칸 수를 못 맞춤')
    warned = true
    return undefined
  }
  const bs = getComputedStyle(box), es = getComputedStyle(el)
  const bar = term.options.scrollback === 0 ? 0 : term.options.overviewRuler?.width || SCROLL_BAR
  return fitCells({
    boxW: Math.max(0, parseInt(bs.width)) - parseInt(es.paddingLeft) - parseInt(es.paddingRight) - bar,
    boxH: parseInt(bs.height) - parseInt(es.paddingTop) - parseInt(es.paddingBottom),
    charW: size.width,
    charH: size.height,
    dpr: window.devicePixelRatio,
    lineHeight: term.options.lineHeight ?? 1,
    letterSpacing: term.options.letterSpacing ?? 0,
  })
}

// onOpen = term.open 직후 한 번(입력창이 그때 생김)
export function createScreen(onOpen: (term: Terminal) => void): TermScreen {
  void termFontReady()
  const term = new Terminal({ convertEol: true, fontSize: TERM_FONT_SIZE, fontFamily: fontOk ? TERM_FONT : TERM_FONT_WAIT, theme: { background: TERMINAL.bg, foreground: TERMINAL.fg } })
  let untrack: (() => void) | undefined
  let mounts: HTMLElement[] = [] // 붙인 곳을 쌓아 둠(새-2(끄는 동안 모습)) — 맨 위에 xterm DOM이 있다
  const screen: TermScreen = {
    term,
    fit: { proposeDimensions: () => measure(term) },
    // 첫 mount에서 open(한 번만 가능), 이후엔 xterm이 만든 element를 옮겨 붙인다.
    // 새-2(끄는 동안 모습): 붙인 곳을 쌓는다 — 끄는 동안 사본이 위에 쌓여 화면을 가져가고, 사본이 내려가면 unmount가 바로 아래(원본)에 돌려준다
    mount(el) {
      mounts = mounts.filter((m) => m !== el).concat(el)
      if (!term.element) {
        term.open(el)
        onOpen(term)
        untrack = trackGl(term) // 순서 의존: 애드온은 open 뒤에만 붙는다
      } else if (term.element.parentElement !== el) el.appendChild(term.element)
    },
    unmount(el) {
      mounts = mounts.filter((m) => m !== el)
      const node = term.element
      if (node?.parentElement !== el) return
      el.removeChild(node)
      mounts[mounts.length - 1]?.appendChild(node)
    },
    isOn: (el) => term.element?.parentElement === el,
    fitSize: () => measure(term), // 지킴-10(fit): 크기 0(마운트 직후·숨김)이면 undefined
    resize(cols, rows) {
      if (cols !== term.cols || rows !== term.rows) term.resize(cols, rows)
    },
    focus() {
      if (!term.element?.isConnected) return false
      term.focus()
      return true
    },
    usesGl: () => usesGl(term),
    dispose() {
      untrack?.() // 순서 의존: term.dispose보다 먼저(termGl.ts)
      screens.delete(screen)
      term.dispose()
    },
  }
  screens.add(screen)
  return screen
}

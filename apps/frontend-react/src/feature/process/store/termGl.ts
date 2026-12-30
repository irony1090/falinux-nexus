import type { WebglAddon } from '@xterm/addon-webgl'
import type { Terminal } from '@xterm/xterm'
import { settingsStore } from '@/feature/settings/settings.store'
import { domWidth } from '../util/termFit'
import { GL_AWAY_MS, GL_RETRY_MS, glAllowed, pickGl, type GlMode } from '../util/termGlPick'
import { screenEl } from '../util/xtermDom'

// 터미널을 WebGL로 그리기(H2): 화면에 보이는 터미널 몇 개에만 WebGL 렌더러(애드온)를 붙였다 뗀다. 못 쓰는 곳은 xterm 기본(DOM) 그대로.
// 왜 = DOM 그리기가 탭 메인 스레드를 채워 입력·카메라가 늦었음(vault REF-term-latency.md). 누구에게 붙일지 = util/termGlPick.ts(순수).
// 설계·약속 = vault REF-term-webgl.md(W-D1~W-D7)
//
// 순서 의존(틀리면 깨짐):
// - 애드온은 term.open 뒤에만 붙는다 -> trackGl은 open 직후에 부른다(termScreen.mount)
// - 애드온 받기(동적 import)는 비동기 -> 받은 뒤 바로 붙이지 않고 처음부터 다시 고른다(그 사이 터미널이 없어지거나 설정이 바뀜)
// - 뗄 때: 애드온 dispose(xterm이 DOM 렌더러로 돌아감) **다음에** 그 캔버스의 컨텍스트를 놓는다. 애드온은 컨텍스트를 놓지 않아
//   (캔버스가 메모리에서 치워질 때까지 남음) 화면 밖·안을 오가면 탭 한도(크롬 약 16)에 닿고, 그러면 브라우저가 쓰는 중인 터미널의 것을 잃게 한다.
//   dispose보다 먼저 놓으면 애드온이 "잃음"으로 받아 3초 뒤 알림을 보낸다
// - 컨텍스트를 잃었다는 알림을 받으면 애드온을 떼야 한다(안 떼면 그 터미널은 빈 화면)
// - 터미널을 없앨 때: untrack 먼저, 바로 이어서 term.dispose(term.dispose가 애드온도 없앰). untrack은 그 뒤(마이크로태스크)에 컨텍스트를 놓는다

const SOON_MS = 100 // 보임·포커스 변화가 몰려 와도 한 번만 고름
const STARVE_MS = 2000 // 자리가 없어 못 쓰는 터미널이 있는 동안 다시 고르는 간격

interface Entry {
  id: number
  term: Terminal
  visible: boolean
  awayAt: number
  lastOut: number
  addon?: WebglAddon
  blockedUntil: number
  lost: boolean // 컨텍스트를 한 번 잃었음(다음엔 계속 DOM)
}

const entries = new Map<Terminal, Entry>()
const byEl = new Map<Element, Entry>()
let seq = 0

// ===== 이 기기에서 쓸 수 있나 =====

let glName: string | null | undefined // 그리기 장치 이름(null = WebGL2 없음, undefined = 아직 안 봄)
const probe = () => {
  if (glName !== undefined) return glName
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return (glName = null)
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    glName = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '')
    gl.getExtension('WEBGL_lose_context')?.loseContext() // 확인용 컨텍스트는 바로 놓는다
  } catch {
    glName = null
  }
  return glName
}
const mode = (): GlMode => settingsStore.get().value.termGl
const allowed = () => mode() !== 'off' && glAllowed(mode(), probe())

// ===== 애드온(쓸 때만 내려받음, W-D7) =====

let Addon: typeof WebglAddon | undefined
let loading = false, loadFailed = false
const load = () => {
  if (loading || loadFailed) return
  loading = true
  import('@xterm/addon-webgl')
    .then(
      (m) => void (Addon = m.WebglAddon),
      (err) => {
        loadFailed = true
        console.log('[TERM] webgl 받기 실패', err)
      },
    )
    .finally(() => {
      loading = false
      schedule(0)
    })
}

const mark = (e: Entry) => {
  if (e.term.element) e.term.element.dataset.termGl = e.addon ? '1' : '0'
}

// V1(가로 늘림, 12-12): WebGL은 칸 폭을 기기 px로 내려(175%에서 8.402 -> 8.0) 칸 수(W-D2 = DOM 폭) x 칸 폭이 상자보다 좁다 -> 오른쪽 빈 띠.
// 화면을 "DOM이었다면 그렸을 폭 / 그려진 폭"만큼 가로로 늘린다(배율은 따로 안 봄, 빈 띠가 없으면 1). 한글 조합 상자(.xterm-helpers)도 화면 안이라 같이 늘어남.
// 마우스 칸은 scaleMouse가 가로·세로 비율을 따로 구해 맞춘다
type Core = { _charSizeService?: { width: number }; _renderService?: { dimensions?: { css: { cell: { width: number } } }; onDimensionsChange(fn: () => void): { dispose(): void } } }
const coreOf = (term: Terminal) => (term as unknown as { _core?: Core })._core
// 크기·칸 수 알림이 렌더러가 폭을 다시 계산하기 전에 올 수 있어(그때 읽으면 옛 칸 수의 폭) 다음 프레임에 계산한다
const restretch = (e: Entry) => requestAnimationFrame(() => entries.get(e.term) === e && stretch(e))
function stretch(e: Entry) {
  const screen = screenEl(e.term.element)
  if (!screen) return
  const core = coreOf(e.term), charW = core?._charSizeService?.width ?? 0
  // 재발 방지(PF7): 그려진 폭 = 칸 폭 x 지금 칸 수. 캔버스·화면 요소의 폭은 읽지 않는다 — 화면 밖 터미널은 xterm이 그 폭을 보일 때까지 안 바꿔
  // 옛 칸 수의 폭으로 나누면 글자가 가로로 늘어난 채 남는다(56 -> 80칸 = 1.5배, vault REF-agent-place.md)
  const cellW = core?._renderService?.dimensions?.css.cell.width ?? 0
  const drawn = cellW > 0 ? Math.round(cellW * e.term.cols) : screen.offsetWidth
  const want = e.addon && charW > 0 ? domWidth({ boxW: 0, boxH: 0, charW, charH: 0, dpr: window.devicePixelRatio || 1, lineHeight: 1, letterSpacing: e.term.options.letterSpacing ?? 0 }, e.term.cols) : 0
  const k = drawn > 0 && want > 0 ? want / drawn : 1
  const css = Math.abs(k - 1) < 0.001 || !Number.isFinite(k) ? '' : `scaleX(${k.toFixed(5)})`
  if (screen.style.transform === css) return
  screen.style.transform = css
  screen.style.transformOrigin = css ? '0 0' : ''
}

const glCanvas = (term: Terminal) => screenEl(term.element)?.querySelector<HTMLCanvasElement>('canvas:not(.xterm-link-layer)') ?? null

function drop(e: Entry) {
  const a = e.addon
  if (!a) return
  e.addon = undefined
  const canvas = glCanvas(e.term)
  try {
    a.dispose()
  } catch (err) {
    console.log('[TERM] webgl 떼기', err)
  }
  canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext() // 순서 의존: dispose 다음(위 주석)
  stretch(e) // 늘림 풀기(DOM은 칸 폭 그대로)
  mark(e)
}

function put(e: Entry) {
  if (!Addon) return load()
  const a = new Addon()
  try {
    a.onContextLoss(() => onLost(e, a))
    e.term.loadAddon(a)
    e.addon = a
    restretch(e)
  } catch (err) {
    console.log('[TERM] webgl 붙이기 실패', err)
    e.blockedUntil = Infinity
    try {
      a.dispose()
    } catch {
      /* 반쯤 붙은 것 */
    }
  }
  mark(e)
}

// W-D4(못 쓰면 DOM): 잃으면 DOM으로, GL_RETRY_MS 뒤 한 번만 다시
function onLost(e: Entry, a: WebglAddon) {
  if (e.addon !== a) return
  drop(e)
  e.blockedUntil = e.lost ? Infinity : performance.now() + GL_RETRY_MS
  e.lost = true
  schedule(0)
}

// ===== 고르기 =====

let timer = 0, due = Infinity
function schedule(ms: number) {
  const when = performance.now() + ms
  if (timer && when >= due) return
  clearTimeout(timer)
  due = when
  timer = window.setTimeout(evaluate, ms)
}

function evaluate() {
  timer = 0
  due = Infinity
  if (!entries.size) return
  const list = [...entries.values()]
  if (!allowed()) return list.forEach(drop)
  const now = performance.now(), active = document.activeElement
  const chosen = pickGl(
    list.map((e) => ({ id: e.id, visible: e.visible, awayAt: e.awayAt, focused: !!active && e.term.textarea === active, lastOut: e.lastOut, has: !!e.addon, blockedUntil: e.blockedUntil })),
    now,
  )
  list.forEach((e) => e.addon && !chosen.has(e.id) && drop(e)) // 떼기 먼저(컨텍스트 수)
  list.forEach((e) => !e.addon && chosen.has(e.id) && put(e))
  // 다음에 다시 고를 때: 화면 밖 유예가 끝날 때 · 잃은 뒤 다시 시도할 때 · 자리가 없어 못 쓰는 터미널이 있을 때
  let next = Infinity
  for (const e of list) {
    if (e.addon && !e.visible) next = Math.min(next, e.awayAt + GL_AWAY_MS - now)
    else if (!e.addon && e.blockedUntil > now && e.blockedUntil !== Infinity) next = Math.min(next, e.blockedUntil - now)
    else if (!e.addon && e.visible && e.blockedUntil <= now && Addon) next = Math.min(next, STARVE_MS)
  }
  if (next !== Infinity) schedule(Math.max(SOON_MS, next))
}

let io: IntersectionObserver | undefined
const watcher = () =>
  (io ??= new IntersectionObserver((list) => {
    const now = performance.now()
    for (const r of list) {
      const e = byEl.get(r.target)
      if (!e || e.visible === r.isIntersecting) continue
      e.visible = r.isIntersecting
      if (!e.visible) e.awayAt = now
    }
    schedule(SOON_MS)
  }))

let bound = false
function bind() {
  if (bound) return
  bound = true
  settingsStore.subscribe(() => schedule(0)) // 설정을 바꾸면 새로 고침 없이 적용(W-D5a)
}

// term.open 직후에 한 번. 돌려주는 함수 = 터미널을 없애기 전에 부름
export function trackGl(term: Terminal): () => void {
  const el = term.element
  if (!el || entries.has(term)) return () => undefined
  bind()
  const e: Entry = { id: ++seq, term, visible: false, awayAt: 0, lastOut: 0, blockedUntil: 0, lost: false }
  entries.set(term, e)
  byEl.set(el, e)
  watcher().observe(el)
  const wrote = term.onWriteParsed(() => void (e.lastOut = performance.now()))
  const dims = coreOf(term)?._renderService?.onDimensionsChange(() => restretch(e)) // 배율(모니터 옮김)·글꼴이 바뀌면 다시
  const resized = term.onResize(() => restretch(e)) // 칸 수가 바뀌면 다시
  const onFocus = () => schedule(SOON_MS)
  term.textarea?.addEventListener('focus', onFocus)
  mark(e)
  return () => {
    entries.delete(term)
    byEl.delete(el)
    io?.unobserve(el)
    wrote.dispose()
    dims?.dispose()
    resized.dispose()
    term.textarea?.removeEventListener('focus', onFocus)
    // 애드온은 곧 이어지는 term.dispose가 없앤다. 컨텍스트는 그 뒤에 놓는다(위 "뗄 때"와 같은 이유, 닫을 때마다 하나씩 남지 않게)
    const canvas = e.addon ? glCanvas(term) : null
    e.addon = undefined
    if (canvas) queueMicrotask(() => canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext())
  }
}

export const usesGl = (term: Terminal) => !!entries.get(term)?.addon

// 개발 확인용(headless 시험)
export const glInfo = () => ({ mode: mode(), ok: glAllowed('auto', probe()), name: probe() ?? '', on: [...entries.values()].filter((e) => e.addon).length })

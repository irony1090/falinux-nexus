import { alpha, type Theme } from '@mui/material/styles'
import { useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { focusStill } from './deskFocus'
import { deskMode, setDeskMode } from './deskMode'
import { stepBox, type Box } from './footNav'
import { ARROW, type Dir } from './nav'

// 아래 알약 포커스(vault REF-pill-focus.md): 키로 들어온 동안만 켜짐(마우스로 누른 알약은 아님). 알약 = [data-foot-stop], 알약에서 연 메뉴·패널 = FOOT_LAYER
// 순서 의존: 키 처리는 들어올 때 창 capture에 등록 -> keyHold(탁자가 먼저 등록)보다 뒤, MUI 메뉴·탁자 단축키보다 앞
export const FOOT_LAYER = '[data-foot-layer]'
const FOOT = '[data-desk-foot]', MODAL = '.MuiModal-root'
export const OPENED = `${MODAL}, [data-press-menu]` // 열린 창·메뉴: MUI 창 + 보드 메뉴(Press.tsx, MUI가 아님)

let end: (() => void) | null = null // 켜진 동안의 정리 함수
let back: Element | null = null // 들어오기 전 포커스
let layers: { close(): void }[] = [] // 열린 메뉴·패널(뒤 = 위에 겹친 것: 알림 패널 안 송신 키 메뉴)
let cancelBack = () => {}
let aiming = false // 패널을 연 뒤 첫 키를 누르기 전

export const footOn = () => !!end

const at = (e: Event) => (e.target instanceof Element ? e.target : null)
const inFoot = (el: Element | null) => !!el?.closest(FOOT)
const shown = (el: HTMLElement) => el.getClientRects().length > 0
const stops = () => [...document.querySelectorAll<HTMLElement>(`${FOOT} [data-foot-stop]`)].filter(shown)
const layerEl = () => [...document.querySelectorAll<HTMLElement>(FOOT_LAYER)].at(-1) // 닫히는 중인 앞 메뉴가 남아 있을 수 있어 마지막 것

const giveBack = (el: Element | null) => {
  if (el instanceof HTMLElement && el !== document.body && el.isConnected) return focusStill(el)
  if (inFoot(document.activeElement)) (document.activeElement as HTMLElement).blur()
}

export function toggleFoot() {
  if (end) leaveFoot(true)
  else enterFoot()
}

function enterFoot() {
  const first = stops()[0]
  if (!first || document.querySelector(OPENED)) return
  cancelBack()
  if (deskMode() !== 'normal') setDeskMode('normal') // 모드는 하나만
  back = document.activeElement
  const root = first.closest(FOOT)!
  root.setAttribute('data-foot-on', '')
  window.addEventListener('keydown', onKey, true)
  document.addEventListener('focusin', onFocusIn)
  document.addEventListener('focusout', onFocusOut)
  document.addEventListener('pointerdown', onDown, true)
  document.addEventListener('click', onPick, true)
  end = () => {
    root.removeAttribute('data-foot-on')
    window.removeEventListener('keydown', onKey, true)
    document.removeEventListener('focusin', onFocusIn)
    document.removeEventListener('focusout', onFocusOut)
    document.removeEventListener('pointerdown', onDown, true)
    document.removeEventListener('click', onPick, true)
  }
  first.focus()
}

const off = () => {
  end?.()
  end = null
}
// 위에서부터 n개 닫음. MUI가 포커스를 알약으로 돌려놓은 뒤에 이어 가게 바로 그림
const closeLayers = (n: number) => layers.length > 0 && flushSync(() => layers.slice(-n).reverse().forEach((l) => l.close()))

// restore = 들어오기 전 터미널·카드로 포커스를 돌려줌
export function leaveFoot(restore: boolean) {
  off()
  closeLayers(layers.length) // 하나라도 남으면 그 포커스 가두기가 돌려준 포커스를 다시 가져감(FB4)
  if (restore) giveBack(back)
  back = null
}

const onFocusIn = (e: FocusEvent) => void (!inFoot(at(e)) && !at(e)?.closest(MODAL) && leaveFoot(false))
// 모드 전환 등이 포커스를 풀면 끝. 메뉴를 여닫는 사이에는 잠깐 body라 기다렸다 봄
const onFocusOut = () => void window.setTimeout(() => end && !layers.length && document.activeElement === document.body && leaveFoot(false))
const onDown = (e: PointerEvent) => void (!inFoot(at(e)) && !at(e)?.closest(MODAL) && leaveFoot(false))

// 메뉴 항목을 고름 = 알약 포커스 끝. 메뉴(와 거기서 연 창)가 닫히며 알약으로 돌아온 포커스를 원래 자리로 넘김
const onPick = (e: MouseEvent) => {
  const t = at(e)
  if (!t?.closest(FOOT_LAYER) || layers.length > 1) return // 패널 안 메뉴를 고르면 패널로
  if (t.closest('[role="menuitem"]')) sendBack(back)
  else if (t.closest('[data-act="inbox-open"]')) sendBack(null) // 알림의 카드로 옮겨 감
  else return
  off()
  back = null
}
function sendBack(el: Element | null) {
  cancelBack()
  const focus = (e: FocusEvent) => {
    if (!inFoot(at(e))) return void (at(e)?.closest(MODAL) || cancelBack())
    window.setTimeout(() => {
      if (!inFoot(document.activeElement)) return
      cancelBack()
      giveBack(el)
    })
  }
  const down = (e: PointerEvent) => void (at(e)?.closest(MODAL) || cancelBack())
  cancelBack = () => {
    cancelBack = () => {}
    document.removeEventListener('focusin', focus)
    document.removeEventListener('pointerdown', down, true)
  }
  document.addEventListener('focusin', focus)
  document.addEventListener('pointerdown', down, true)
}

// 메뉴·패널이 열려 있는 동안 닫는 법을 알려 둠
export function useFootLayer(open: boolean, close: () => void) {
  const ref = useRef(close)
  ref.current = close
  useEffect(() => {
    if (!open) return
    const me = { close: () => ref.current() }
    layers = [...layers, me]
    return () => void (layers = layers.filter((l) => l !== me))
  }, [open])
}

// ---- 키 ----
const take = (e: Event) => (e.preventDefault(), e.stopImmediatePropagation())

function onKey(e: KeyboardEvent) {
  aiming = false
  if (e.isComposing || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return
  const root = layers.length ? layerEl() : undefined, t = at(e)
  if (!root) return void (inFoot(t) && pillKey(e))
  const modal = t?.closest(MODAL)
  if (modal && modal !== root) return // 패널에서 연 확인 창·메뉴
  if (root.querySelector('[role="menu"]')) menuKey(e, root)
  else panelKey(e, root)
}

function pillKey(e: KeyboardEvent) {
  const dir = ARROW[e.code]
  if (dir === 'left' || dir === 'right') {
    take(e)
    movePill(dir)
  } else if (dir === 'up' || e.key === 'Enter') {
    take(e)
    if (!e.repeat) openPill()
  } else if (dir === 'down' || e.key === 'Escape') {
    take(e)
    if (!e.repeat) leaveFoot(true)
  }
}

function movePill(dir: 'left' | 'right') {
  const all = stops(), i = all.findIndex((s) => s === document.activeElement)
  all[Math.min(all.length - 1, Math.max(0, i + (dir === 'left' ? -1 : 1)))]?.focus()
}

function openPill() {
  const pill = document.activeElement
  if (!(pill instanceof HTMLElement)) return
  flushSync(() => pill.click())
  const root = layers.length ? layerEl() : undefined
  if (!root) return
  const items = menuItems(root)
  if (items.length) return items.at(-1)!.focus()
  // 알림 목록은 연 뒤에 옴 -> 그동안 아무 키도 안 눌렀으면 온 뒤의 맨 아래로
  const mine = layers.at(-1), until = Date.now() + 1500
  let last = lowest(root)
  last?.focus()
  aiming = true
  const again = () => {
    if (!aiming || layers.at(-1) !== mine || document.activeElement !== last || Date.now() > until) return
    const el = lowest(root)
    if (el && el !== last) (last = el).focus()
    window.setTimeout(again, 60)
  }
  window.setTimeout(again, 60)
}

// 맨 위 것을 닫고 알약(패널 안 메뉴면 그 단추)으로(MUI가 포커스를 돌려놓음). side = 이어서 옆 알약으로
function toPill(side?: 'left' | 'right') {
  closeLayers(1)
  if (side) movePill(side)
}

const menuItems = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')]

function menuKey(e: KeyboardEvent, root: HTMLElement) {
  const dir = ARROW[e.code]
  if (!dir && e.key !== 'Enter' && e.key !== ' ') return
  take(e)
  const items = menuItems(root), i = items.findIndex((x) => x === document.activeElement)
  if (!dir) return void (!e.repeat && items[i]?.click())
  if (dir === 'left' || dir === 'right') return void (e.repeat || layers.length > 1 || toPill(dir)) // 패널 안 메뉴의 좌우 = 없음
  if (i < 0) return items.at(-1)?.focus()
  if (dir === 'up') return items[Math.max(0, i - 1)]!.focus()
  if (i < items.length - 1) items[i + 1]!.focus()
  else if (!e.repeat) toPill() // 누르고 있던 ↓가 메뉴를 지나 탁자까지 가지 않게
}

// ---- 알림 패널(FK3) ----
const STOP = 'button:not(:disabled), [role="button"], input:not(:disabled), textarea:not(:disabled), select:not(:disabled)'
const BODY = '[data-push-body]'
let lastBox: Box | undefined // 마지막으로 있던 자리(알림을 지우면 포커스한 단추가 사라짐)

const panelStops = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>(STOP)].filter(shown).map((el) => ({ el, box: el.getBoundingClientRect() as Box, body: !!el.closest(BODY) }))
const land = (s: { el: HTMLElement } | undefined) => {
  s?.el.focus()
  if (s) lastBox = s.el.getBoundingClientRect() // 스크롤된 뒤의 자리
}

// 보이는 것 중 맨 아래(같으면 앞의 것 = 줄 자체)
function lowest(root: HTMLElement) {
  const all = panelStops(root), end = root.querySelector(BODY)?.getBoundingClientRect().bottom ?? Infinity
  const s = all.filter((x) => x.box.bottom <= end + 1).reduce<(typeof all)[number] | undefined>((a, b) => (a && a.box.bottom >= b.box.bottom ? a : b), undefined) ?? all[0]
  lastBox = s?.box
  return s?.el
}

// 글자 칸 안에서는 글자 커서가 먼저: 좌우는 늘, 위아래는 여러 줄 칸의 처음·끝에서만 나감
function caretKeeps(el: Element | null, dir: Dir) {
  if (el instanceof HTMLSelectElement) return true
  if (el instanceof HTMLTextAreaElement) return dir === 'up' ? el.selectionEnd > 0 : dir === 'down' ? el.selectionStart < el.value.length : true
  return el instanceof HTMLInputElement && (dir === 'left' || dir === 'right')
}

function panelKey(e: KeyboardEvent, root: HTMLElement) {
  const dir = ARROW[e.code]
  if (!dir || caretKeeps(document.activeElement, dir)) return
  take(e)
  const all = panelStops(root), cur = all.find((s) => s.el === document.activeElement)
  if (!cur) {
    const mid = (b: Box) => [b.left + b.right, b.top + b.bottom] as const
    const [x, y] = lastBox ? mid(lastBox) : [0, Infinity]
    const far = (b: Box) => (lastBox ? Math.hypot(mid(b)[0] - x, mid(b)[1] - y) : -b.bottom)
    return land(all.reduce<(typeof all)[number] | undefined>((a, b) => (a && far(a.box) <= far(b.box) ? a : b), undefined))
  }
  // 목록 안에서는 목록이 먼저: 스크롤로 머리 줄 뒤에 가려진 줄도 이어서 감
  const near = (body: boolean) => stepBox(cur.box, all.filter((s) => s.body === body), dir)
  const next = near(cur.body) ?? (dir === 'up' || dir === 'down' ? near(!cur.body) : undefined)
  if (next) land(next)
  else if (dir === 'down' && !e.repeat) toPill()
}

// 알약 모서리에 맞춘 안쪽 테두리(알약이 넘친 것을 잘라서 단추마다 자기 모서리를 가짐)
export const footRing = (t: Theme, side: 'l' | 'r') => ({
  '& > button[data-foot-stop]': side === 'l' ? { borderRadius: '9px 23px 9px 9px' } : { borderRadius: '0 9px 9px 0', '&:first-of-type': { borderRadius: '23px 0 0 9px' } },
  '[data-foot-on] & > button[data-foot-stop]:focus': { boxShadow: `inset 0 0 0 2px ${t.palette.primary.main}`, bgcolor: alpha(t.palette.primary.main, 0.16) },
})

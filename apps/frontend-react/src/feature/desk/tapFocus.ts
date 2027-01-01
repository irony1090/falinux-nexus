import type { BoardHandle, Cam, Rect } from '@/board'
import { getBaseZoom } from './baseZoom'
import { revealCam, revealShift } from './nav'
import { CAM_PAD_BOTTOM } from './deskSpace'

// 탭 포커스(TF, vault REF-tap-focus.md)의 탁자 쪽: 고른 카드가 잘려 있으면 다 보일 만큼만 카메라를 옮김(배율 유지). 사용자 탁자·관리 탁자가 같이 씀
export const TAP_REVEAL_MS = 350 // 탭으로 고른 뒤 이만큼 지나 옮김(두 번 탭·두 번 클릭이 빗나가지 않게). 그 사이 다시 누르거나 휠을 굴리면 취소

const itemOf = (el: Element | null) => el?.closest('[data-board-item]')?.getAttribute('data-board-item') ?? undefined

// 포커스가 그 카드 안에 있으면 그 칸의 보드 좌표(터미널 = 커서 자리의 입력칸)
function focusBox(h: BoardHandle, id: string): Rect | undefined {
  const a = document.activeElement
  if (!(a instanceof HTMLElement) || itemOf(a) !== id) return undefined
  const r = a.getBoundingClientRect(), p = h.clientToWorld({ x: r.left, y: r.top }), q = h.clientToWorld({ x: r.right, y: r.bottom })
  return p && q ? { x: p.x, y: p.y, w: q.x - p.x, h: q.y - p.y } : undefined
}

// 순서 의존: 포커스를 옮긴 뒤에 부름(긴 축은 포커스 칸을 봄). 보드의 포커스 당기기(250ms 뒤, 여백이 달라 한 번 더 움직임)는 여기서 대신하므로 취소
export function revealCardCam(h: BoardHandle | null, id: string, card: Rect) {
  const k = h?.cam(), v = h?.view()
  if (!h || !k || !v) return
  const d = revealShift(card, v, { side: 0, top: 0, bottom: CAM_PAD_BOTTOM / k.s }, focusBox(h, id))
  h.dropFocusReveal()
  if (d.dx || d.dy) h.restoreCam(revealCam(k, d))
}

// KL5(카드별 카메라 기억, vault REF-card-nav.md): 화살표·라벨·이전/앞으로로 도착. 기억한 카메라, 없으면 기준 배율(화면 가운데 기준)로 바꾸고 카드가 보일 만큼만 옮김
// 순서 의존: revealCardCam과 같이 포커스를 옮긴 뒤에
export function arriveCardCam(h: BoardHandle | null, id: string, card: Rect, memo: Cam | undefined) {
  const k = h?.cam(), v = h?.view()
  if (!h || !k || !v) return
  h.dropFocusReveal()
  if (memo) return h.restoreCam(memo)
  const s = getBaseZoom(), w = (v.w * k.s) / s, ht = (v.h * k.s) / s
  const at = { x: v.x + (v.w - w) / 2, y: v.y + (v.h - ht) / 2, w, h: ht }
  h.restoreCam(revealCam({ s, tx: -at.x * s, ty: -at.y * s }, revealShift(card, at, { side: 0, top: 0, bottom: CAM_PAD_BOTTOM / s }, focusBox(h, id))))
}

// 마우스 탭은 포커스를 안 옮김(보드가 pointerdown을 막음) -> 다른 카드 안에 남은 포커스를 풂(글자가 옛 카드로 가지 않게)
export function blurOtherCard(id: string) {
  const a = document.activeElement, at = a instanceof HTMLElement ? itemOf(a) : undefined
  if (at && at !== id) (a as HTMLElement).blur()
}

// HK(머리 띠 키보드, REF-edge-snap.md): 폰에서 머리 띠를 누름 = 남은 포커스를 풂(키보드가 안 뜨게, 열려 있던 다른 카드의 키보드는 닫힘). 지금 키보드로 쓰는 카드의 머리 띠는 그대로(작업J)
export function dropInputOnHead(id: string, kbOpen: boolean) {
  if (!window.matchMedia('(pointer: coarse)').matches) return
  const a = document.activeElement, at = a instanceof HTMLElement ? itemOf(a) : undefined
  if (at && !(at === id && kbOpen)) (a as HTMLElement).blur()
}

// 폰에서 입력칸·터미널에 포커스가 가면 키보드가 카메라를 맞춤(N7) -> 탭 뒤 옮기기는 건너뜀
export const keyboardOwnsCam = () => window.matchMedia('(pointer: coarse)').matches && !!itemOf(document.activeElement)

// 탭이 펼침 목록을 열었으면 카메라를 안 옮김(목록은 화면에 고정돼 카드만 어긋남)
export const listOpen = () => !!document.querySelector('[data-board-item] [role="combobox"][aria-expanded="true"]')

// 탭 뒤 옮기기 예약 하나. watch() = 다시 누르거나 휠을 굴리면 취소(탁자가 떠 있는 동안)
export function tapReveal() {
  let t = 0
  const drop = () => clearTimeout(t)
  return {
    drop,
    arm: (run: () => void) => {
      clearTimeout(t)
      t = window.setTimeout(run, TAP_REVEAL_MS)
    },
    watch: () => {
      window.addEventListener('pointerdown', drop, true)
      window.addEventListener('wheel', drop, { capture: true, passive: true })
      return () => {
        drop()
        window.removeEventListener('pointerdown', drop, true)
        window.removeEventListener('wheel', drop, { capture: true })
      }
    },
  }
}

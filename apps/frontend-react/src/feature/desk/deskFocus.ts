// 탁자 포커스 규칙(MF2·RF1, vault REF-desk-1208.md "MF2"): 카메라·선택 모드나 위치 판에 들어가면 키보드 포커스와 고른 카드(푸른 테두리)를 같이 풂.
// 나올 때는 아무것도 안 되돌림 — 되돌린 포커스에 보드 focusin이 그 입력칸으로 카메라를 옮겨, 모드·판에서 옮긴 화면이 튀었음(MF1·MF2 신고)
// Alt 누르는 동안의 일시 카메라 모드는 여기를 안 거쳐 그대로
export interface DeskFocusHooks { dropReveal?(): void; kbOpen(): boolean; keepCam(): void; dropPick(): void }
const NO_HOOKS: DeskFocusHooks = { kbOpen: () => false, keepCam: () => {}, dropPick: () => {} }
let hooks = NO_HOOKS

export function bindDeskFocus(h: DeskFocusHooks) {
  hooks = h
  return () => void (hooks = NO_HOOKS)
}

// 순서 의존: keepCam은 blur보다 먼저 — blur로 폰 키보드가 닫히면 보드가 열기 전 카메라로 돌아가는데, 모드에 들어온 사람에겐 화면이 튐(작업K 조율 1)
export function dropDeskFocus() {
  hooks.dropPick()
  const a = document.activeElement
  if (!(a instanceof HTMLElement) || a === document.body) return
  if (hooks.kbOpen()) hooks.keepCam()
  a.blur()
}

// 쓰던 자리로 포커스만 돌려줌: 잘려 보이던 카드여도 카메라는 그대로(보드 focusin이 예약한 당기기를 취소, FB2)
export function focusStill(el: HTMLElement) {
  el.focus({ preventScroll: true })
  hooks.dropReveal?.()
}

// 탁자 단추의 onMouseDown: 단추가 포커스를 가져가지 않음(배율 알약 등을 눌러도 터미널 입력이 이어짐)
export const keepFocus = (e: { preventDefault(): void }) => e.preventDefault()

import type { Terminal } from '@xterm/xterm'

type Mode = Terminal['modes']['mouseTrackingMode']
const RANK: Record<Mode, number> = { none: 0, x10: 1, vt200: 2, drag: 3, any: 4 }
const BY_PARAM: Record<number, Mode> = { 9: 'x10', 1000: 'vt200', 1002: 'drag', 1003: 'any' }

// 지금 방식(cur)보다 낮은 마우스 방식 켜기만 든 DECSET인가(다른 인자가 섞이면 false = xterm이 그대로 처리)
export const isLowerMouseSet = (cur: Mode, params: (number | number[])[]) =>
  params.length > 0 && params.every((p) => typeof p === 'number' && BY_PARAM[p] !== undefined && RANK[BY_PARAM[p]] < RANK[cur])

let pressed = false // 이 창에서 마우스 버튼이 눌려 있나
let watching = false
function watchPress() {
  if (watching) return
  watching = true
  window.addEventListener('mousedown', () => { pressed = true }, true)
  window.addEventListener('mouseup', (e) => { pressed = e.buttons !== 0 }, true)
  // 창 밖에서 떼면 mouseup이 안 온다 -> 다음 움직임에서 바로잡음
  window.addEventListener('mousemove', (e) => { if (!e.buttons) pressed = false }, true)
}

// 재발 방지 — 시험-F3-1(쉬었다가 끌면 드래그가 안 됨, vault REF-react-rework-f3-build.md "찾은 문제"):
// Claude Code는 한동안 입력이 없다가 누르면 약 40ms 뒤 마우스 방식을 `?1000h ?1002h ?1003h` 순서로 다시 보낸다.
// xterm 6은 `?1000h`를 받는 순간 document의 끌기 보고(mousemove) 리스너를 떼고, 뒤따르는 `?1002h`·`?1003h`에서는
// 다시 달지 않는다(누를 때만 닮) -> 누른 채 받으면 그 끌기의 움직임 보고가 0건이 되어 프로그램이 선택을 못 그린다.
// 버튼이 눌린 동안에는 지금보다 낮은 방식 켜기를 xterm에 넘기지 않는다(뒤따르는 같은 방식 켜기는 그대로 가서 결과가 같다).
// 떼어 놓은 동안엔 리스너 문제가 없으므로 손대지 않는다(낮은 방식으로 정말 내려가려는 프로그램을 막지 않게)
export function bindMouseKeep(term: Terminal) {
  watchPress()
  term.parser.registerCsiHandler({ prefix: '?', final: 'h' }, (params) => pressed && isLowerMouseSet(term.modes.mouseTrackingMode, params))
}

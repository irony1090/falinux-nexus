// 상자에 맞는 칸 수(순수 계산). 그리기 방식(DOM·WebGL)과 무관하게 같은 값이어야 한다 — W-D2(칸 수는 DOM 칸 폭으로), vault REF-term-webgl.md
//
// 재발 방지: WebGL 렌더러는 칸 폭을 기기 px로 내린다(Cousine 14px = 8.402 -> dpr 1에서 8.000). 그 폭으로 칸 수를 세면 같은 상자에서
// DOM보다 칸이 많아져(710px에서 82 -> 87) 그 칸 수를 받은 DOM 쪽(폰·보는 창·WebGL을 못 쓰는 기기) 화면이 가로로 넘친다.
// 그래서 렌더러가 계산해 둔 칸 크기를 읽지 않고, xterm이 잰 글자 크기로 DOM 렌더러의 화면 크기 식(DomRenderer._updateDimensions)을 직접 계산한다
export interface FitInput {
  boxW: number // 글자를 놓을 수 있는 폭(px) = 상자 폭 - xterm 여백 - 스크롤 막대
  boxH: number
  charW: number // xterm이 잰 글자 크기(px, _charSizeService)
  charH: number
  dpr: number
  lineHeight: number
  letterSpacing: number
}

const MIN_COLS = 2, MIN_ROWS = 1 // FitAddon과 같게

// DOM 렌더러가 n칸·n줄을 그릴 때의 화면 크기(CSS px, 정수로 반올림됨)
export const domWidth = (i: FitInput, cols: number) => Math.round(((i.charW * i.dpr + Math.round(i.letterSpacing)) * cols) / i.dpr)
export const domHeight = (i: FitInput, rows: number) => Math.round((Math.floor(Math.ceil(i.charH * i.dpr) * i.lineHeight) * rows) / i.dpr)

// size(n) <= box인 가장 큰 n(지금 칸 수와 무관하게 한 번에 정해짐)
const most = (size: (n: number) => number, box: number, min: number) => {
  const one = size(1000) / 1000
  if (!(one > 0) || !Number.isFinite(one) || !Number.isFinite(box)) return undefined
  let n = Math.max(min, Math.floor(box / one))
  while (size(n + 1) <= box) n++
  while (n > min && size(n) > box) n--
  return n
}

// 잴 수 없으면(글자 크기 0·상자 크기를 모름) undefined — 지킴-10(fit)
export const fitCells = (i: FitInput): { cols: number; rows: number } | undefined => {
  const cols = most((n) => domWidth(i, n), i.boxW, MIN_COLS), rows = most((n) => domHeight(i, n), i.boxH, MIN_ROWS)
  return cols && rows ? { cols, rows } : undefined
}

import type { Cam } from './types'

// 보드 보기 상태 <-> URL search params (U1~U3, REF-util-board.md 6절). 라우터는 모른다(훅이 잇는다).

export interface BoardUrlState {
  open?: string // 열린 항목(펼치기)
  sel?: string // 선택한 항목
  cam?: Cam
}

export interface UrlKeys { open: string; sel: string; cam: string }
export const DEFAULT_KEYS: UrlKeys = { open: 'open', sel: 'sel', cam: 'cam' }

const num = (s: string) => (s.trim() === '' ? NaN : Number(s))

/** "tx,ty,s". 잘못된 값이면 undefined */
export function parseCam(v: string | null): Cam | undefined {
  if (!v) return undefined
  const [tx, ty, s] = v.split(',').map(num)
  if (![tx, ty, s].every(Number.isFinite) || s <= 0) return undefined
  return { tx, ty, s }
}

export const formatCam = (k: Cam) => `${Math.round(k.tx)},${Math.round(k.ty)},${+k.s.toFixed(3)}`

export function readUrl(p: URLSearchParams, keys: UrlKeys = DEFAULT_KEYS): BoardUrlState {
  return { open: p.get(keys.open) || undefined, sel: p.get(keys.sel) || undefined, cam: parseCam(p.get(keys.cam)) }
}

/** next에 있는 칸만 바꾼 새 params. 값이 undefined면 지운다. 다른 칸은 그대로 둔다. */
export function writeUrl(p: URLSearchParams, next: Partial<BoardUrlState>, keys: UrlKeys = DEFAULT_KEYS): URLSearchParams {
  const out = new URLSearchParams(p)
  const set = (k: string, v: string | undefined) => (v === undefined ? out.delete(k) : out.set(k, v))
  if ('open' in next) set(keys.open, next.open)
  if ('sel' in next) set(keys.sel, next.sel)
  if ('cam' in next) set(keys.cam, next.cam && formatCam(next.cam))
  return out
}

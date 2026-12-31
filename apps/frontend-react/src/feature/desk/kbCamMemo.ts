import type { Cam } from '@/board/core/types'
import { readUserPref, writeUserPref } from '@/common/util/userPrefs.util'

// 작업J(키보드 카메라 카드별 기억, vault REF-kb-cam-memo.md): 키보드가 열린 동안 손으로 맞춘 카메라를 카드 기준 상대 위치로 기억(이 브라우저만)
export interface KbCamMemo { s: number; ox: number; oy: number; w: number; h: number; vw: number; t: number } // ox·oy = 카드 왼쪽 위 끝의 화면 px(oy = 보이는 영역 위 끝 기준), w·h = 저장 때 카드 크기, vw = 화면 폭
export interface KbArea { w: number; top: number; bottom: number } // 보드 화면 px: 가로 w, 세로 top ~ bottom(키보드·키 줄 위)
export interface CardRect { x: number; y: number; w: number; h: number }
type Memos = Record<string, KbCamMemo>

export const KB_MEMO_MAX = 100 // 최근 이만큼의 카드만
export const KB_MEMO_SEE = 48 // 카드가 보이는 영역과 이만큼(카드가 더 작으면 카드 크기)은 겹쳐야 저장·적용

// 그 카메라에서 카드가 보이는 영역 안에 보이는지
export function seen(r: CardRect, k: Cam, a: KbArea): boolean {
  const x = r.x * k.s + k.tx, y = r.y * k.s + k.ty, w = r.w * k.s, h = r.h * k.s
  return Math.min(x + w, a.w) - Math.max(x, 0) >= Math.min(KB_MEMO_SEE, w) && Math.min(y + h, a.bottom) - Math.max(y, a.top) >= Math.min(KB_MEMO_SEE, h)
}

export function toMemo(r: CardRect, k: Cam, a: KbArea, now: number): KbCamMemo | undefined {
  if (!seen(r, k, a)) return
  return { s: k.s, ox: r.x * k.s + k.tx, oy: r.y * k.s + k.ty - a.top, w: r.w, h: r.h, vw: a.w, t: now }
}

// 기억을 지금 카드 자리에 적용한 카메라. 'drop' = 카드 크기가 바뀜(기억 지움), undefined = 이번엔 안 씀(화면 폭 다름·보이는 영역 밖, 기억은 남김)
export function memoCam(m: KbCamMemo, r: CardRect, a: KbArea): Cam | 'drop' | undefined {
  if (Math.abs(m.w - r.w) > 0.5 || Math.abs(m.h - r.h) > 0.5) return 'drop'
  if (Math.abs(m.vw - a.w) > 1) return
  const k = { s: m.s, tx: m.ox - r.x * m.s, ty: a.top + m.oy - r.y * m.s }
  return seen(r, k, a) ? k : undefined
}

// 한 장 더하고 상한을 넘으면 오래된 것부터 지움
export function putMemo(all: Memos, id: string, m: KbCamMemo, max = KB_MEMO_MAX): Memos {
  const next = { ...all, [id]: m }
  const ids = Object.keys(next)
  if (ids.length <= max) return next
  ids.sort((a, b) => next[a].t - next[b].t)
  for (const old of ids.slice(0, ids.length - max)) delete next[old]
  return next
}

const valid = (m: unknown): m is KbCamMemo => !!m && typeof m === 'object' && (['s', 'ox', 'oy', 'w', 'h', 'vw', 't'] as const).every((k) => Number.isFinite((m as KbCamMemo)[k])) && (m as KbCamMemo).s > 0

// KQ2(접음·펼침 따로): 저장 키 = 카드 id@화면 폭. 예전 키(카드 id만)도 읽음 — 안의 vw가 맞을 때만 쓰임
export const memoKey = (id: string, vw: number) => `${id}@${Math.round(vw)}`
// 그 폭의 키들: 반올림 이웃(±1px) + 예전 키(안의 vw가 그 폭일 때만 — 다른 폭의 예전 기억을 건드리지 않게)
const keysOf = (all: Memos, id: string, vw: number) =>
  [memoKey(id, vw - 1), memoKey(id, vw), memoKey(id, vw + 1), id].filter((k, i, a) => k in all && a.indexOf(k) === i && (k !== id || !(Math.abs(all[k]?.vw - vw) > 1)))

// 저장 이름마다 한 벌: 키보드가 열린 동안의 카메라(아래 kb) · 카드별 카메라(KL5, cardNav.ts)
export function camMemo(key: string, max: number) {
  const load = (): Memos => {
    const v = readUserPref<unknown>(key, null)
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Memos) : {}
  }
  // vw를 주면 그 화면 폭 것만, 안 주면 그 카드의 모든 폭
  const drop = (id: string, vw?: number) => {
    const all = load()
    const gone = vw === undefined ? Object.keys(all).filter((k) => k === id || k.startsWith(`${id}@`)) : keysOf(all, id, vw)
    if (!gone.length) return
    for (const k of gone) delete all[k]
    writeUserPref(key, all)
  }
  return {
    drop,
    save(card: CardRect & { id: string }, k: Cam, a: KbArea) {
      const m = toMemo(card, k, a, Date.now())
      if (!m) return
      const all = load()
      for (const old of keysOf(all, card.id, a.w)) delete all[old] // 같은 폭의 예전 키·반올림 이웃은 새 것으로 대신
      writeUserPref(key, putMemo(all, memoKey(card.id, a.w), m, max))
    },
    of(card: CardRect & { id: string }, a: KbArea): Cam | undefined {
      const all = load()
      for (const mk of keysOf(all, card.id, a.w)) {
        const m = all[mk]
        const k = valid(m) ? memoCam(m, card, a) : 'drop'
        if (k === 'drop') return void drop(card.id) // 카드 크기가 바뀜 = 모든 폭의 기억이 어긋남
        if (k) return k
      }
    },
  }
}

const kb = camMemo('desk.kbCam', KB_MEMO_MAX)
export const saveKbCam = kb.save, dropKbCam = kb.drop, kbCamOf = kb.of

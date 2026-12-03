import { readUserPref, writeUserPref } from '@/common/util/userPrefs.util'

// 이미지 확대·이동 셈 + 저장(Vue ViewerTileBody를 옮김). 좌표 = 상자 왼쪽 위 기준 레이아웃 px, s = 배율, x·y = 이미지 왼쪽 위

export type View = { s: number; x: number; y: number }
export type Size = { w: number; h: number }
export type Pt = { x: number; y: number }

export const ZOOM_MIN = 0.05
export const ZOOM_MAX = 20
const WHEEL_RATE = 0.0015 // deltaY 1당 배율 지수

// 맞춤 = 상자 안에 다 보이게, 작은 이미지는 키우지 않음
export const fitView = (nat: Size, box: Size): View => {
  if (!nat.w || !nat.h || !box.w || !box.h) return { s: 1, x: 0, y: 0 }
  const s = Math.min(1, box.w / nat.w, box.h / nat.h)
  return { s, x: (box.w - nat.w * s) / 2, y: (box.h - nat.h * s) / 2 }
}

export const actualView = (nat: Size, box: Size): View => ({ s: 1, x: (box.w - nat.w) / 2, y: (box.h - nat.h) / 2 })

export const wheelFactor = (deltaY: number) => Math.exp(-deltaY * WHEEL_RATE)

// 점 p 아래의 그림 자리를 그대로 두고 배율만 바꿈
export const zoomAt = (v: View, p: Pt, factor: number): View => {
  const s = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.s * factor))
  const k = s / v.s
  return { s, x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k }
}

export const panBy = (v: View, dx: number, dy: number): View => ({ s: v.s, x: v.x + dx, y: v.y + dy })

const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

// 핀치: 한 손가락이 prev -> next, 다른 손가락 other는 그대로 = 거리 비율로 확대 + 가운데 점이 움직인 만큼 이동
export const pinch = (v: View, prev: Pt, next: Pt, other: Pt): View => {
  const d0 = Math.hypot(prev.x - other.x, prev.y - other.y)
  const d1 = Math.hypot(next.x - other.x, next.y - other.y)
  const m0 = mid(prev, other), m1 = mid(next, other)
  return panBy(d0 > 0 ? zoomAt(v, m0, d1 / d0) : v, m1.x - m0.x, m1.y - m0.y)
}

// ===== 저장: 이 브라우저에만, 카드 id별 최근 50개. null = 맞춤(저장하지 않음 -> 상자 크기가 바뀌면 다시 맞춤) =====

const VIEWS_KEY = 'viewer.views'
const VIEWS_MAX = 50

// 재발 방지: 키가 숫자 모양이면 객체가 넣은 순서가 아니라 크기 순으로 놓아 "최근 50개"가 깨짐 -> 'c'를 붙임
const viewKey = (cardId: number) => `c${cardId}`

export const putView = (all: Record<string, View>, cardId: number, view: View | null, max = VIEWS_MAX): Record<string, View> => {
  const { [viewKey(cardId)]: _, ...rest } = all
  const next = view ? { ...rest, [viewKey(cardId)]: view } : rest
  return Object.fromEntries(Object.entries(next).slice(-max))
}

export const readView = (cardId: number): View | null => readUserPref<Record<string, View>>(VIEWS_KEY, {})[viewKey(cardId)] ?? null
export const writeView = (cardId: number, view: View | null) => writeUserPref(VIEWS_KEY, putView(readUserPref(VIEWS_KEY, {}), cardId, view))

import { DESK_ZOOM } from '@/feature/desk/deskZoom'
import { isModeKey, MODE_KEYS_INIT, type ModeKey } from '@/feature/desk/modeKeys'
// 설정 항목 표와 두 겹 합치기(순수 함수) — settings.store가 씀
export type BarAt = 'top' | 'bottom'
export type ThemePref = 'system' | 'light' | 'dark'
export type TermGl = 'auto' | 'on' | 'off' // 터미널 그리기: auto = 하드웨어 GL이면 WebGL(vault REF-term-webgl.md W-D5a). 기기마다 달라야 해서 화면엔 '이 브라우저에서만'만 둠
type Spec<T> = { init: T; ok: (v: unknown) => v is T }
// BZ(기준 배율, vault REF-base-zoom.md): 퍼센트 정수, 5% 단위, 탁자 배율 범위 안
const ZOOM_PCT = { min: Math.round(DESK_ZOOM.min * 100), max: Math.round(DESK_ZOOM.max * 100), step: 5 }
const zoomPct = (v: unknown): v is number => Number.isInteger(v) && (v as number) % ZOOM_PCT.step === 0 && (v as number) >= ZOOM_PCT.min && (v as number) <= ZOOM_PCT.max
export { ZOOM_PCT }

const SPECS = {
  tileBarAt: { init: 'top', ok: (v): v is BarAt => v === 'top' || v === 'bottom' } as Spec<BarAt>,
  theme: { init: 'system', ok: (v): v is ThemePref => v === 'system' || v === 'light' || v === 'dark' } as Spec<ThemePref>,
  termGl: { init: 'auto', ok: (v): v is TermGl => v === 'auto' || v === 'on' || v === 'off' } as Spec<TermGl>,
  baseZoomPc: { init: 50, ok: zoomPct } as Spec<number>, // PC(마우스) 기준 배율 %
  baseZoomTouch: { init: 50, ok: zoomPct } as Spec<number>, // 터치 기기(pointer: coarse) 기준 배율 %
  moveKey: { init: MODE_KEYS_INIT.move, ok: isModeKey } as Spec<ModeKey>, // 이동 모드 키(modeKeys.ts)
  selKey: { init: MODE_KEYS_INIT.sel, ok: isModeKey } as Spec<ModeKey>, // 선택 모드 키
  footKey: { init: MODE_KEYS_INIT.foot, ok: isModeKey } as Spec<ModeKey>, // 아래 알약 포커스 키
}

type Specs = typeof SPECS
export type SettingKey = keyof Specs
export type Settings = { [K in SettingKey]: Specs[K] extends Spec<infer T> ? T : never }
export type Layer = Partial<Settings>

export const KEYS = Object.keys(SPECS) as SettingKey[]

// 모양이 다른 값(옛 값·손상·다른 버전 프론트가 쓴 값)은 없는 것으로
export const pick = (src: Record<string, unknown>): Layer => {
  const out: Record<string, unknown> = {}
  for (const k of KEYS) if ((SPECS[k] as Spec<unknown>).ok(src[k])) out[k] = src[k]
  return out as Layer
}
export const layered = (...layers: Layer[]) =>
  Object.fromEntries(KEYS.map((k) => [k, layers.find((l) => l[k] !== undefined)?.[k] ?? SPECS[k].init])) as Settings

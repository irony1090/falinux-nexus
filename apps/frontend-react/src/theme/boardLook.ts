import { alpha } from '@mui/material/styles'
import type { LookOverride } from '../board'
import { ALPHA, corners, FONT_FAMILY, RADII, tokensOf, type Mode } from './tokens'

// 앱 테마 -> 보드 겉모양. 테마를 바꿀 때 보드 쪽은 여기만 고친다. 값 = 시안 가 v3(REF-react-rework-mock.md)
export const boardLookOf = (mode: Mode): LookOverride => {
  const { COLOR, onA } = tokensOf(mode)
  const dark = mode === 'dark'
  return {
    background: COLOR.ground,
    edge: { color: onA(0.3), colorOn: COLOR.primary, width: 1.5, widthOn: 2.2, dot: 3.5, dotEnd: 3.5, arrow: 0, faint: 0.35 }, // 이음선 = 꺾은선 + 양끝 점, 고른·마우스 올린 카드에 닿은 선만 primary
    ring: { width: 2, color: COLOR.primary },
    handle: { color: COLOR.primary, border: COLOR.surface, ink: COLOR.onPrimary },
    landing: { fill: alpha(COLOR.primary, 0.07), border: COLOR.primary, width: 2, dash: 'dashed' },
    select: { color: COLOR.select, fill: alpha(COLOR.select, 0.08), width: 2 }, // 선택 모드 초록(REF-select-mode Q3(초록 색))
    press: {
      // inkText = 진한 ink 바탕 위 글자(어둡게는 ink가 밝아지므로 어두운 바탕색)
      bg: COLOR.surface, line: onA(ALPHA.line), divider: onA(0.06), ink: onA(ALPHA.hi), inkText: dark ? COLOR.page : '#FFFFFF', text: onA(ALPHA.hi), sub: onA(ALPHA.mid), mute: onA(0.38),
      rowOn: alpha(COLOR.primary, 0.6), rowHas: alpha(COLOR.primary, 0.3), gauge: COLOR.primary, gaugeFull: COLOR.primaryDark, menuShadow: '0 6px 18px rgba(0,0,0,.16)', menuRadius: corners(RADII.menu), font: FONT_FAMILY,
      dot: COLOR.primary, lit: COLOR.primaryDark, ringLine: onA(0.32), off: onA(0.38), chev: COLOR.primary, chevOn: COLOR.primary,
    },
    lifted: { shadow: `drop-shadow(0 2px 4px rgba(0,0,0,.10)) drop-shadow(0 14px 34px ${dark ? 'rgba(0,0,0,.45)' : 'rgba(20,40,80,.20)'})` },
    appear: { ms: 220, scale: 0.85 },
    move: { ms: 260 },
    backdrop: { dot: COLOR.dot, step: 16, axis: 'transparent' }, // 단위 점 = 최소 단위(16px)
  }
}

// 렌더마다 새로 만들지 않는다(보드는 look 참조가 바뀌면 다시 그림)
export const boardLooks: Record<Mode, LookOverride> = { light: boardLookOf('light'), dark: boardLookOf('dark') }

export const cardShape = () => RADII.card
export const processCardShape = () => RADII.btn

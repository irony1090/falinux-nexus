import { alpha, decomposeColor, hslToRgb, type Theme } from '@mui/material/styles'

// 보드 겉모양(R8). 겉모양 숫자·색은 여기에만 둔다. 앱은 <Board look>로 덮어쓴다(앱 테마 -> 어댑터 한 곳).
// 색 기본값은 MUI 테마에서 읽는다(보드는 앱 테마 파일을 import하지 않음, G3).

export interface BoardLook {
  background: string
  edge: { color: string; colorOn: string; colorDashed: string; width: number; widthOn: number; widthHot: number; faint: number; dash: string; dashHot: string; flowMs: number; dot: number; dotEnd: number; arrow: number } // dotEnd = 끝 쪽 점 반지름(0 = 없음), dashHot = hot 선 점선(빈 값 = 실선), flowMs = 그 점선 한 마디가 흐르는 시간(0 = 멈춤)
  ring: { width: number; color: string } // 상태 테두리(R7): 기본도 같은 두께 투명
  handle: { size: number; hit: number; coarseSize: number; coarseHit: number; color: string; border: string; ink: string } // 화면 px(R3). ink = color 바탕 위 글자(크기 라벨)
  lifted: { shadow: string }
  pick: { tint: string; fill: string; border: string; ink: string; size: number } // GP9 고른 항목: 면 물들임·체크 동그라미(size = 화면 px)
  landing: { fill: string; border: string; width: number; dash: string } // 격자 자리 그림자(놓일 자리). width = 화면 px
  select: { color: string; fill: string; width: number } // 탁자 방식 선택 모드(selectGrab): 고른 항목 고리·고르기 사각형·끄는 동안 원래 자리. width = 화면 px
  // PD5 누름 고리 + GP3 드래그 유지 메뉴(화면 px). 고리: dot = 작은 원·물결, lit = 켜진 고리·차오름, ringLine = 기본 고리, off = 꺼진 동작(점선), chev·chevOn = 위아래 꺾쇠
  // 메뉴: ink = 고른 줄·제목 바탕, rowOn·rowHas = 고른 줄·다음 겹 있는 줄, gauge·gaugeFull = 다음 겹 게이지
  press: {
    bg: string; line: string; divider: string; ink: string; inkText: string; text: string; sub: string; mute: string
    rowOn: string; rowHas: string; gauge: string; gaugeFull: string; menuShadow: string; menuRadius: string; font: string
    dot: string; lit: string; ringLine: string; off: string; chev: string; chevOn: string
  }
  appear: { ms: number; scale: number } // BU2: 새로 생긴 항목이 나타나는 시간·시작 크기 비율
  move: { ms: number } // 카메라 이동·항목 자리 바뀜·사라짐 시간
  backdrop: { dot: string; dotR: number; step: number; minGap: number; axis: string; axisWidth: number } // 바탕 점 격자 + (0,0) 축. step·dotR = 보드 px, minGap·axisWidth = 화면 px
}

export type LookOverride = { [K in keyof BoardLook]?: Partial<BoardLook[K]> } & { background?: string }

export function defaultLook(t: Theme): BoardLook {
  return {
    background: t.palette.background.default,
    edge: { color: t.palette.text.secondary, colorOn: t.palette.primary.main, colorDashed: t.palette.warning.main, width: 1.6, widthOn: 2.4, widthHot: 3.2, faint: 0.2, dash: '7 6', dashHot: '8 6', flowMs: 1000, dot: 4, dotEnd: 0, arrow: 9 },
    ring: { width: 2, color: t.palette.primary.main },
    handle: { size: 14, hit: 24, coarseSize: 20, coarseHit: 44, color: t.palette.primary.main, border: t.palette.background.paper, ink: '#fff' },
    lifted: { shadow: 'drop-shadow(0 8px 16px rgba(0,0,0,.25))' },
    pick: { tint: alpha(t.palette.primary.main, 0.2), fill: t.palette.primary.main, border: t.palette.background.paper, ink: t.palette.primary.contrastText, size: 22 },
    landing: { fill: alpha(t.palette.primary.main, 0.08), border: alpha(t.palette.primary.main, 0.6), width: 1.5, dash: 'dashed' },
    select: { color: t.palette.primary.main, fill: alpha(t.palette.primary.main, 0.08), width: 2 },
    press: {
      bg: t.palette.background.paper, line: t.palette.divider, divider: alpha(t.palette.text.primary, 0.06), ink: t.palette.grey[900], inkText: t.palette.common.white,
      text: t.palette.text.primary, sub: t.palette.text.secondary, mute: t.palette.text.disabled,
      rowOn: alpha(t.palette.primary.main, 0.6), rowHas: alpha(t.palette.primary.main, 0.3), gauge: t.palette.primary.main, gaugeFull: t.palette.primary.dark,
      menuShadow: '0 6px 18px rgba(0,0,0,.16)', menuRadius: '8px', font: t.typography.fontFamily ?? 'sans-serif',
      dot: t.palette.primary.main, lit: t.palette.primary.dark, ringLine: alpha(t.palette.text.primary, 0.32), off: t.palette.text.disabled, chev: alpha(t.palette.text.primary, 0.6), chevOn: t.palette.text.primary,
    },
    appear: { ms: 220, scale: 0.96 },
    move: { ms: 260 },
    backdrop: { dot: alpha(t.palette.text.primary, 0.14), dotR: 1, step: 16, minGap: 12, axis: alpha(t.palette.text.primary, 0.12), axisWidth: 1 },
  }
}

export function mergeLook(base: BoardLook, o?: LookOverride): BoardLook {
  if (!o) return base
  const out = { ...base, background: o.background ?? base.background } as BoardLook
  for (const k of ['edge', 'ring', 'handle', 'lifted', 'pick', 'landing', 'select', 'press', 'appear', 'move', 'backdrop'] as const) if (o[k]) (out[k] as object) = { ...base[k], ...o[k] }
  return out
}

// c를 바탕 bg 위에 투명도 a로 칠한 결과 = 불투명 색(PF10: 연결선 묶음 opacity는 선마다 화면 밖 버퍼가 생겨 폰에서 느림)
export function flatten(c: string, bg: string, a: number): string {
  const rgba = (s: string) => {
    const d = decomposeColor(s.startsWith('hsl') ? hslToRgb(s) : s)
    return { v: d.values.slice(0, 3), a: d.values[3] ?? 1 }
  }
  const f = rgba(c), b = rgba(bg), k = a * f.a
  return `rgb(${f.v.map((x, i) => Math.round(b.v[i] * (1 - k) + x * k)).join(', ')})`
}

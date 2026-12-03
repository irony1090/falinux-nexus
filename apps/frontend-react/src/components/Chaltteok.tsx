import { Box, ButtonBase, type SxProps, type Theme } from '@mui/material'
import { alpha } from '@mui/material/styles'
import type { ComponentProps, ReactNode } from 'react'

// 찰떡 묶음(vault REF-design-chaltteok.md): 알약 하나에 칸 여러 개. 부모 벽에 닿는 끝(edge)만 곧고 안쪽 끝은 반원.
// 낱개 버튼을 늘어놓지 않는다 — 한 줄의 버튼·라벨은 CtGroup 하나에 CtSeg로 넣는다(칸 사이 1px은 뒤 바탕이 비침)

type Edge = 'l' | 'r' // 부모의 어느 벽에 닿았나
type Size = 'sm' | 'md' | 'lg' // lg = 창 아래 끝 블록
const H: Record<Size, number> = { sm: 24, md: 28, lg: 40 }
const RADIUS = { l: '0 999px 999px 0', r: '999px 0 0 999px' } as const

const list = (sx?: SxProps<Theme>) => (Array.isArray(sx) ? sx : [sx])

export function CtGroup({ edge, size = 'md', sx, children, ...rest }: { edge?: Edge; size?: Size; sx?: SxProps<Theme>; children?: ReactNode } & Omit<ComponentProps<'span'>, 'color'>) {
  return (
    <Box
      component="span"
      {...rest}
      sx={[
        {
          flex: 'none', display: 'inline-flex', alignItems: 'stretch', gap: '1px', height: H[size], overflow: 'hidden',
          borderRadius: edge ? RADIUS[edge] : '999px',
          fontSize: size === 'sm' ? 11 : size === 'lg' ? 14 : 12, fontWeight: 500, lineHeight: 1,
          // 안쪽 끝은 반원이 글자를 먹지 않게 넉넉히, 벽 쪽 끝은 조금만
          // 첫 칸 = `:not(* + *)`(emotion이 :first-child를 콘솔 오류로 알림), `&&` = 칸 자신의 px보다 우선
          '&& > :not(* + *)': { pl: size === 'lg' ? (edge === 'l' ? 2.25 : 2.75) : edge === 'l' ? 1.25 : 1.625 },
          '&& > :last-child': { pr: size === 'lg' ? (edge === 'r' ? 2.25 : 2.75) : edge === 'r' ? 1.25 : 1.625 },
        },
        ...list(sx),
      ]}
    >
      {children}
    </Box>
  )
}

export type CtTone = 'plain' | 'txt' | 'success' | 'warning' | 'error' | 'accent' | 'primary' | 'danger'
const TINT: Partial<Record<CtTone, 'success' | 'warning' | 'error' | 'primary'>> = { success: 'success', warning: 'warning', error: 'error', accent: 'primary' }

const segSx = (tone: CtTone, big: boolean) => (t: Theme) => {
  const base = { flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 0.5, px: big ? 2.25 : 1.25, font: 'inherit', whiteSpace: 'nowrap' } as const
  if (tone === 'primary' || tone === 'danger') {
    const c = t.palette[tone === 'primary' ? 'primary' : 'error']
    return { ...base, bgcolor: c.main, color: c.contrastText, '&:is(button):hover': { bgcolor: alpha(c.main, 0.85) }, '&.Mui-disabled': { opacity: 0.5 } }
  }
  const key = TINT[tone]
  const c = key ? t.palette[key].main : t.palette.text.primary
  // 글자만 있는 칸(txt)·색 칸은 조금 진하게 칠해 안쪽 반원이 보이게
  return { ...base, color: c, bgcolor: alpha(c, tone === 'plain' ? 0.07 : 0.13), '&:is(button):hover': { bgcolor: alpha(c, 0.2) }, '&.Mui-disabled': { opacity: 0.5 } }
}

// onClick이 있으면 버튼, 없으면 라벨
export function CtSeg({ tone = 'plain', big, sx, children, ...rest }: { tone?: CtTone; big?: boolean; sx?: SxProps<Theme>; children?: ReactNode } & Omit<ComponentProps<typeof ButtonBase>, 'sx' | 'children'>) {
  if (!rest.onClick && rest.type !== 'submit') {
    const { title, ...data } = rest as { title?: string }
    return (
      <Box component="span" title={title} {...data} sx={[segSx(tone, !!big), ...list(sx)]}>
        {children}
      </Box>
    )
  }
  return (
    <ButtonBase {...rest} sx={[segSx(tone, !!big), ...list(sx)]}>
      {children}
    </ButtonBase>
  )
}

// 창 아래 버튼: 창 오른쪽 아래 모서리에 붙는 끝 블록. 모서리 곡선은 창(Paper, overflow hidden)이 자른다
export function CtActions({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
      <CtGroup edge="r" size="lg">
        {children}
      </CtGroup>
    </Box>
  )
}

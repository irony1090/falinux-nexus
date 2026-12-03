import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'

// 구역 설정 창의 줄·구획 모양(시안 .dsec·.prow)

export function Section({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <Box component="section" sx={{ px: 2, py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1, fontSize: 12.5, fontWeight: 500, color: 'text.secondary' }}>
        <span>{title}</span>
        {aside && <span>{aside}</span>}
      </Box>
      {children}
    </Box>
  )
}

// 왼쪽 = 누구·무엇, 오른쪽 묶음(children) = 창 벽에 붙음. 좁으면 묶음이 다음 줄 오른쪽으로
export function Row({ lead, main, sub, children, ...rest }: { lead: ReactNode; main: ReactNode; sub?: ReactNode; children: ReactNode } & Record<`data-${string}`, string | number>) {
  return (
    <Box {...rest} sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1.25, minHeight: 44, py: 0.5, '& + &': { borderTop: 1, borderColor: 'divider' } }}>
      <Box sx={{ flex: '1 1 140px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 1 }}>
        {lead}
        <Box sx={{ minWidth: 0, wordBreak: 'keep-all', overflowWrap: 'anywhere', fontSize: 14 }}>
          {main}
          {sub && (
            <Box component="span" sx={{ display: 'block', fontSize: 12, color: 'text.secondary' }}>
              {sub}
            </Box>
          )}
        </Box>
      </Box>
      <Box sx={{ display: 'flex', ml: 'auto', mr: -2 }}>{children}</Box>
    </Box>
  )
}

export function Avatar({ name, guest }: { name: string; guest?: boolean }) {
  return (
    <Box
      component="span"
      aria-hidden
      sx={(t) => ({
        flex: 'none', width: 22, height: 22, borderRadius: '50%', display: 'grid', placeItems: 'center', boxSizing: 'border-box', fontSize: 11, fontWeight: 700,
        ...(guest ? { border: `1px dashed ${t.color.share}`, color: t.color.share } : { bgcolor: 'primary.main', color: 'primary.contrastText' }),
      })}
    >
      {[...name][0]}
    </Box>
  )
}

export function Note({ children, error, ...rest }: { children: ReactNode; error?: boolean } & Record<`data-${string}`, string>) {
  return (
    <Typography role={error ? 'alert' : undefined} {...rest} sx={{ mt: 0.75, fontSize: 12, color: error ? 'error.main' : 'text.secondary', overflowWrap: 'anywhere' }}>
      {children}
    </Typography>
  )
}

export const pillField = { '& .MuiOutlinedInput-root': { borderRadius: '999px' }, '& .MuiOutlinedInput-input': { px: 2, fontSize: 16 } } as const

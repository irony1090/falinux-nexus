import { Box, Typography } from '@mui/material'
import type { FormEvent, ReactNode } from 'react'
import { CtGroup } from '@/components/Chaltteok'

// 계정 창(설정·계정 탭)이 같이 쓰는 줄 부품
// 구역 머리 · 줄(왼쪽 내용 + 오른쪽 벽 버튼)
export function Sec({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <Typography sx={{ mt: 1.5, mb: 0.5, px: 3, fontSize: 12, fontWeight: 700, color: 'text.secondary', overflowWrap: 'anywhere' }}>
      {children}
      {sub !== undefined && (
        <Box component="span" sx={{ ml: 1, fontWeight: 500 }}>
          {sub}
        </Box>
      )}
    </Typography>
  )
}

export function Line({ children, action, top, onSubmit, data }: { children: ReactNode; action?: ReactNode; top?: boolean; onSubmit?(e: FormEvent): void; data?: Record<string, string> }) {
  return (
    <Box
      {...data}
      {...(onSubmit && { component: 'form' as const, noValidate: true, onSubmit })}
      sx={{ display: 'flex', alignItems: top ? 'flex-start' : 'center', gap: 2, m: 0, py: 0.75, pl: 3, pr: action ? 0 : 3 }}
    >
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5 }}>{children}</Box>
      {action && <CtGroup edge="r">{action}</CtGroup>}
    </Box>
  )
}

export function Hint({ children, err, ok, role }: { children: ReactNode; err?: boolean; ok?: boolean; role?: 'status' | 'alert' }) {
  return (
    <Typography component="span" role={role} sx={{ fontSize: 12, overflowWrap: 'anywhere', color: err ? 'error.main' : ok ? 'success.main' : 'text.secondary' }}>
      {children}
    </Typography>
  )
}

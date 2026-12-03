import { Box, Button, Typography } from '@mui/material'
import { corners } from '../theme/tokens'
import type { FormEvent, ReactNode } from 'react'

// 로그인·가입·찾기 공통 카드 — 가운데 하나(최대 380), 머리 줄 제목(+ 왼쪽 "‹ 로그인"), 아래 줄 = 왼쪽 안내 + 오른쪽 끝 블록(actions = 제출 버튼 앞에 더 놓는 버튼)
// off = 제출 버튼만 끔(입력이 덜 됨), busy = 처리 중(제출 버튼 끔)
export interface AuthCardProps {
  title: string
  submitLabel: string
  busy?: boolean
  off?: boolean
  onSubmit: () => void
  onBack?: () => void
  note?: ReactNode
  actions?: ReactNode
  children: ReactNode
}

export function AuthCard({ title, submitLabel, busy, off, onSubmit, onBack, note, actions, children }: AuthCardProps) {
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit()
  }
  return (
    <Box sx={{ minHeight: '100dvh', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 2 }}>
      <Box
        component="form"
        noValidate
        onSubmit={submit}
        sx={(t) => ({
          width: '100%',
          maxWidth: 380,
          bgcolor: t.process.card,
          border: 1,
          borderColor: t.process.cardBorder,
          borderRadius: corners(t.radii.btn),
          overflow: 'hidden',
        })}
      >
        <Box sx={(t) => ({ display: 'flex', alignItems: 'center', minHeight: 40, bgcolor: t.process.head, px: 1 })}>
          {onBack && (
            <Button type="button" size="small" color="secondary" onClick={onBack}>
              ‹ 로그인
            </Button>
          )}
          <Typography component="h1" variant="subtitle1" sx={{ flex: 1, minWidth: 0, px: 1, fontWeight: 'fontWeightBold' }}>
            {title}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, p: 2 }}>{children}</Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, pb: 2 }}>
          <Typography variant="caption" color="text.secondary" component="span" sx={{ flex: 1, minWidth: 0 }}>
            {note}
          </Typography>
          {actions}
          <Button type="submit" variant="contained" disabled={busy || off}>
            {submitLabel}
          </Button>
        </Box>
      </Box>
    </Box>
  )
}

// 카드 안 한 줄 안내 — 오류(role=alert) · 성공(role=status) · 일반 안내
export const ErrorLine = ({ children }: { children: ReactNode }) => (
  <Typography role="alert" variant="body2" color="error">
    {children}
  </Typography>
)
export const OkLine = ({ children }: { children: ReactNode }) => (
  <Typography role="status" variant="body2" color="success.main">
    {children}
  </Typography>
)
export const InfoLine = ({ children }: { children: ReactNode }) => (
  <Typography role="status" variant="body2">
    {children}
  </Typography>
)

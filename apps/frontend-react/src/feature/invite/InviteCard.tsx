import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { CtGroup } from '@/components/Chaltteok'
import { corners } from '@/theme/tokens'

// 초대 페이지의 카드 — 로그인 카드(AuthCard)와 같은 모양. 아래 줄 = 왼쪽 안내 + 오른쪽 끝 블록(찰떡). 폰은 가로 꽉
export function InviteCard({ title, note, actions, children }: { title: string; note?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <Box
      sx={(t) => ({
        width: '100%',
        maxWidth: { sm: 440 },
        bgcolor: t.process.card,
        border: 1,
        borderColor: t.process.cardBorder,
        borderLeftWidth: { xs: 0, sm: 1 },
        borderRightWidth: { xs: 0, sm: 1 },
        borderRadius: { xs: 0, sm: corners(t.radii.btn) },
        overflow: 'hidden',
      })}
    >
      <Box sx={(t) => ({ display: 'flex', alignItems: 'center', minHeight: 40, bgcolor: t.process.head, px: 2 })}>
        <Typography component="span" variant="subtitle1" sx={{ fontWeight: 'fontWeightBold' }}>
          NEXUS
        </Typography>
      </Box>
      <Box sx={{ px: 2.75, pt: 2.5, pb: 1.5 }}>
        <Typography component="h1" sx={{ fontSize: 19, fontWeight: 'fontWeightBold', lineHeight: 1.3, wordBreak: 'keep-all', overflowWrap: 'anywhere' }}>
          {title}
        </Typography>
        {children}
      </Box>
      {actions && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minHeight: 40 }}>
          <Typography variant="caption" color="text.secondary" component="span" sx={{ flex: 1, minWidth: 0, pl: 2.75, wordBreak: 'keep-all' }}>
            {note}
          </Typography>
          <CtGroup edge="r" size="lg">
            {actions}
          </CtGroup>
        </Box>
      )}
    </Box>
  )
}

// 카드 안 설명 한 단락
export const InviteText = ({ children }: { children: ReactNode }) => (
  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, wordBreak: 'keep-all', overflowWrap: 'anywhere' }}>
    {children}
  </Typography>
)

// 이름 - 값 줄(구역·단계·기간·나)
export function InviteFacts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <Box component="dl" sx={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', columnGap: 1.75, rowGap: 0.5, mt: 1.5, mb: 0.5, fontSize: 13 }}>
      {rows.map(([name, value]) => (
        <Box key={name} sx={{ display: 'contents' }}>
          <Box component="dt" sx={{ color: 'text.secondary' }}>
            {name}
          </Box>
          <Box component="dd" sx={{ m: 0, textAlign: 'right', overflowWrap: 'anywhere' }}>
            {value}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

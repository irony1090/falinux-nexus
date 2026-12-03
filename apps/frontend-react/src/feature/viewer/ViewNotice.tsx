import { Box, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { CtGroup } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'

// 서버 메시지에는 긴 경로가 그대로 들어 있어 아무 데서나 끊음
const shrink = { flex: '0 1 auto', minHeight: 0, maxWidth: '100%', overflow: 'hidden', overflowWrap: 'anywhere' } as const

// 몸통 가운데 안내. cover = 바탕을 덮음(영상), 아니면 누름은 아래로 통과(버튼만 받음). 작은 카드에선 글부터 줄어듦. children = CtSeg들
export function ViewNotice({ icon, warn, text, sub, cover, children }: { icon: string; warn?: boolean; text: string; sub?: string; cover?: boolean; children?: ReactNode }) {
  return (
    <Box
      data-view-notice=""
      sx={{
        position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'safe center', gap: 1, p: 1, textAlign: 'center', overflow: 'hidden',
        bgcolor: cover ? 'background.paper' : undefined,
        pointerEvents: cover ? undefined : 'none',
      }}
    >
      <MdiIcon path={icon} size={28} sx={{ color: warn ? 'warning.main' : 'text.secondary' }} />
      <Typography variant="body2" title={text} sx={shrink}>
        {text}
      </Typography>
      {sub && (
        <Typography variant="caption" color="text.secondary" sx={shrink}>
          {sub}
        </Typography>
      )}
      {children && (
        <CtGroup size="sm" sx={{ pointerEvents: 'auto' }}>
          {children}
        </CtGroup>
      )}
    </Box>
  )
}

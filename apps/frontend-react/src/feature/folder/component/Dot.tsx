import { Box } from '@mui/material'

// 접속 점: 접속 중 = 초록으로 채움, 아니면 빈 테두리
export function Dot({ on, size = 7 }: { on: boolean; size?: number }) {
  return (
    <Box
      component="i"
      data-dot={on ? 'on' : 'off'}
      sx={(t) => ({
        flex: 'none', boxSizing: 'border-box', width: size, height: size, borderRadius: '50%',
        border: `1.5px solid ${on ? t.palette.success.main : t.palette.text.disabled}`,
        bgcolor: on ? t.palette.success.main : 'transparent',
      })}
    />
  )
}

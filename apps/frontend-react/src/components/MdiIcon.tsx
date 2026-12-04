import { Box, type SxProps, type Theme } from '@mui/material'

// mdi 아이콘(@mdi/js 경로). 색 = currentColor, 크기 = px
export function MdiIcon({ path, size = 16, sx }: { path: string; size?: number; sx?: SxProps<Theme> }) {
  return (
    <Box component="svg" viewBox="0 0 24 24" aria-hidden sx={[{ width: size, height: size, flex: 'none', fill: 'currentColor', display: 'block' }, ...(Array.isArray(sx) ? sx : [sx])]}>
      <path d={path} />
    </Box>
  )
}

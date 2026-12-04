import { Typography } from '@mui/material'

// 주인에게만: 구역 위에 있어도 구역 사람에게 안 주는 카드라는 알림 띠(S3-Q2(루트 목록을 보는 폴더 카드), vault REF-react-rework-s3.md)
export function ZoneNote({ text }: { text: string }) {
  return (
    <Typography
      variant="caption"
      component="div"
      role="note"
      data-zone-note="unshared"
      sx={(t) => ({
        flex: 'none', px: 1, py: 0.5, lineHeight: 1.4, color: 'text.primary', wordBreak: 'keep-all', overflowWrap: 'anywhere',
        background: `color-mix(in srgb, ${t.palette.warning.main} 16%, ${t.palette.background.paper})`,
        borderBottom: `1px solid color-mix(in srgb, ${t.palette.warning.main} 45%, transparent)`,
      })}
    >
      {text}
    </Typography>
  )
}

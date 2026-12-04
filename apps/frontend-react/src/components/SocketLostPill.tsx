import { Box, Typography } from '@mui/material'
import { keyframes } from '@mui/material/styles'
import { useEffect, useState } from 'react'
import { useSocketStatus } from '../common/socket/hooks'

// 끊김 표시: 로그인 중 소켓이 SHOW_MS 넘게 연결 안 됨이면 위 가운데 알약 — 잠깐 끊겼다 붙는 건 안 보인다(REF-socket-reconnect.md)
const SHOW_MS = 1500
const blink = keyframes`to { opacity: 0.25; }`

export function SocketLostPill({ on }: { on: boolean }) {
  const status = useSocketStatus()
  const lost = on && status !== 'CONNECTED'
  const [shown, setShown] = useState(false)

  useEffect(() => {
    if (!lost) {
      setShown(false)
      return
    }
    const t = setTimeout(() => setShown(true), SHOW_MS)
    return () => clearTimeout(t)
  }, [lost])

  if (!shown) return null
  return (
    <Box
      role="status"
      sx={(t) => ({
        position: 'fixed',
        top: 8,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: t.zIndex.snackbar,
        pointerEvents: 'none',
        display: 'flex',
        alignItems: 'center',
        gap: 0.75,
        px: 1.5,
        py: 0.5,
        borderRadius: 999,
        bgcolor: 'warning.main',
        color: 'warning.contrastText',
      })}
    >
      <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'currentColor', animation: `${blink} 1s ease-in-out infinite alternate` }} />
      <Typography variant="caption">연결 끊김 · 다시 연결 중</Typography>
    </Box>
  )
}

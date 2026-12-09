import { Box, ButtonBase, Typography, type SxProps, type Theme } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { copyText } from '@/feature/member/util/member.util'

// 웹 푸시 화면 공용 부품(절 제목·줄·스위치·복사 상태)

export const cut = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const

export const errText = (e: unknown, fallback: string) => (e as { message?: string } | null)?.message || fallback

// 절 제목: 작은 회색 굵은 글자. right = 오른쪽 벽에 붙는 묶음(있으면 줄 높이를 채움)
export function PushSec({ children, right, ...rest }: { children: ReactNode; right?: ReactNode } & Record<`data-${string}`, string | number | undefined>) {
  return (
    <Box {...rest} sx={{ display: 'flex', alignItems: 'stretch', minHeight: 32, pt: right ? 0 : 1.25 }}>
      <Typography component="div" sx={{ ...cut, flex: 1, minWidth: 0, alignSelf: 'center', px: 1.5, fontSize: 11, fontWeight: 700, color: 'text.secondary' }}>
        {children}
      </Typography>
      {right}
    </Box>
  )
}

// 목록 줄: 왼쪽 글 + 오른쪽 벽 묶음(end). 글 칸은 줄을 채우고 넘치면 …
export function PushLine({ children, end, sx, ...rest }: { children: ReactNode; end?: ReactNode; sx?: SxProps<Theme> } & Record<`data-${string}`, string | number | undefined>) {
  return (
    <Box {...rest} sx={[(t) => ({ display: 'flex', alignItems: 'center', gap: 1, minHeight: 46, pl: 1.5, borderBottom: `1px solid ${t.palette.action.hover}` }), ...(Array.isArray(sx) ? sx : [sx])]}>
      <Box sx={{ flex: 1, minWidth: 0, py: 0.75 }}>{children}</Box>
      {end}
    </Box>
  )
}

export const LineTitle = ({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) => (
  <Box sx={[{ ...cut, fontSize: 13, fontWeight: 600 }, ...(Array.isArray(sx) ? sx : [sx])]}>{children}</Box>
)
export const LineSub = ({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) => (
  <Box sx={[{ fontSize: 11, lineHeight: 1.5, color: 'text.secondary', overflowWrap: 'anywhere' }, ...(Array.isArray(sx) ? sx : [sx])]}>{children}</Box>
)

export function PushSwitch({ on, onClick, disabled, label, ...rest }: { on: boolean; onClick(): void; disabled?: boolean; label: string } & Record<`data-${string}`, string | number | undefined>) {
  return (
    <ButtonBase
      {...rest}
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      sx={(t) => ({
        flex: 'none', position: 'relative', width: 28, height: 16, borderRadius: '999px', bgcolor: on ? t.palette.primary.main : alpha(t.palette.text.primary, 0.25),
        '&::after': { content: '""', position: 'absolute', top: 2, left: on ? 14 : 2, width: 12, height: 12, borderRadius: '50%', bgcolor: t.palette.background.paper, transition: 'left .12s' },
      })}
    />
  )
}

// 복사 단추 상태: copy(id, 글) 뒤 1.5초 동안 done = id(단추 글을 '복사됨'으로). 실패는 onError로
export function useCopied(onError: (msg: string) => void) {
  const [done, setDone] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = (id: string, text: string) => {
    copyText(text)
      .then(() => {
        setDone(id)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setDone(null), 1500)
      })
      .catch((e) => onError(errText(e, '복사하지 못했습니다')))
  }
  return { done, copy }
}

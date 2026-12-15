import { Box, ButtonBase, Typography, type SxProps, type Theme } from '@mui/material'
import { alpha } from '@mui/material/styles'
import type { ReactNode } from 'react'
import { openDialog } from '@/common/dialog/dialog'
import { CtGroup } from '@/components/Chaltteok'

// 회원·장비 카드 공용 부품(옛 Vue styles/member.scss의 mb-*). 벽에 닿는 끝만 곧게(찰떡)

// 몸통 = 스크롤 칸 + 아래 줄. data-board-ui = 보드가 누름을 끌기로 안 가져감(누르면 onPick으로 카드를 고름)
export function CardBody({ onPick, top, footer, form, children }: { onPick(): void; top?: ReactNode; footer?: ReactNode; form?: (e: React.FormEvent) => void; children?: ReactNode }) {
  return (
    <Box
      data-board-ui=""
      onPointerDownCapture={onPick}
      {...(form && { component: 'form' as const, onSubmit: form, noValidate: true })}
      sx={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0, m: 0 }}
    >
      {top}
      <Box data-board-scroll="" sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain' }}>
        {children}
      </Box>
      {footer}
    </Box>
  )
}

// 아래 줄: 왼쪽 안내 글 + 오른쪽 아래 끝 블록. 좁으면 안내 글이 한 줄을 차지하고 버튼은 다음 줄
export function CardFooter({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return (
    <Box sx={{ flex: 'none', display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'stretch', borderTop: 1, borderColor: 'divider' }}>
      <Typography component="span" sx={{ flex: '1 1 160px', minWidth: 0, alignSelf: 'center', px: 1.5, py: 0.75, fontSize: 12, color: 'text.secondary' }}>
        {note}
      </Typography>
      <CtGroup edge="r" size="lg" sx={{ ml: 'auto' }}>
        {children}
      </CtGroup>
    </Box>
  )
}

// 필드 격자: 왼쪽 라벨 + 오른쪽 값. wall = 조작 묶음이 카드 오른쪽 벽까지(오른쪽 여백 0) / 아니면 입력 폼(라벨은 입력칸 높이에, 도움말은 아래)
export function Fields({ children, wall = true }: { children: ReactNode; wall?: boolean }) {
  return (
    <Box
      sx={{
        display: 'grid', gridTemplateColumns: '72px minmax(0, 1fr)', columnGap: 1.5, pl: 2,
        ...(wall ? { gridAutoRows: 'minmax(40px, auto)', alignItems: 'center', py: 0.5 } : { alignItems: 'start', rowGap: 1.5, pr: 2, py: 1.5, '& > label': { pt: 1 } }),
      }}
    >
      {children}
    </Box>
  )
}

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <Typography component={htmlFor ? 'label' : 'span'} {...(htmlFor && { htmlFor })} sx={{ fontSize: 12, fontWeight: 500, color: 'text.secondary' }}>
      {children}
    </Typography>
  )
}

// 격자 값 칸의 글자
export function Value({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) {
  return (
    <Box sx={[{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 0.75, pl: 1.5, pr: 1, fontSize: 13, overflowWrap: 'anywhere' }, ...(Array.isArray(sx) ? sx : [sx])]}>{children}</Box>
  )
}

// 값 칸 전체를 채우는 벽 묶음(칸 폭 고르게)
export function WallGroup({ children, label }: { children: ReactNode; label: string }) {
  return (
    <CtGroup edge="r" role="group" aria-label={label} sx={{ width: '100%', '& > *': { flex: '1 1 0', minWidth: 0 } }}>
      {children}
    </CtGroup>
  )
}

export function Section({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ px: 1.5, py: 0.75, borderTop: 1, borderBottom: 1, borderColor: 'divider', bgcolor: 'action.hover', fontSize: 12, fontWeight: 600, color: 'text.secondary' }}>{children}</Box>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <Typography sx={{ px: 2, py: 3, textAlign: 'center', fontSize: 13, color: 'text.secondary', overflowWrap: 'anywhere' }}>{children}</Typography>
}

export function ErrorLine({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) {
  return (
    <Box
      role="alert"
      data-error=""
      sx={[(t) => ({ px: 1.75, py: 0.75, borderRadius: '16px', fontSize: 12, fontWeight: 500, color: t.palette.error.main, bgcolor: alpha(t.palette.error.main, 0.12) }), ...(Array.isArray(sx) ? sx : [sx])]}
    >
      {children}
    </Box>
  )
}

export type TagTone = 'plain' | 'dim' | 'primary' | 'error' | 'success'

// 행 오른쪽 벽에 붙는 상태 라벨
export function Tag({ tone = 'plain', children }: { tone?: TagTone; children: ReactNode }) {
  return (
    <Box
      component="span"
      sx={(t) => {
        const c = tone === 'plain' || tone === 'dim' ? t.palette.text.primary : t.palette[tone].main
        return {
          flex: 'none', display: 'inline-flex', alignItems: 'center', height: 20, pl: 1.125, pr: 1, borderRadius: '999px 0 0 999px',
          fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap', color: tone === 'dim' ? 'text.secondary' : c, bgcolor: alpha(c, tone === 'dim' ? 0.06 : 0.12),
        }
      }}
    >
      {children}
    </Box>
  )
}

// 목록 줄: 누르면 그 카드를 엶. 이미 열린 항목은 옅은 파랑. end = 줄 오른쪽 벽의 버튼 묶음(줄 버튼 밖 — 버튼 안에 버튼을 못 넣음)
export function Row({ rowKey, opened, dot, main, sub, tags, end, onClick }: { rowKey: string; opened?: boolean; dot?: ReactNode; main: ReactNode; sub: ReactNode; tags?: ReactNode; end?: ReactNode; onClick(): void }) {
  const cut = { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
  const paint = (t: Theme) => ({ borderBottom: 1, borderColor: 'divider', bgcolor: opened ? alpha(t.palette.primary.main, 0.08) : undefined, '&:hover': { bgcolor: opened ? alpha(t.palette.primary.main, 0.12) : 'action.hover' } })
  const row = (
    <ButtonBase
      data-row={rowKey}
      data-open={opened ? '' : undefined}
      onClick={onClick}
      sx={[{ display: 'flex', alignItems: 'center', gap: 1.25, minHeight: 52, py: 0.75, pl: 1.5, textAlign: 'left' }, end ? { flex: `1 1 ${END_WRAP_AT}px`, minWidth: 0, pr: 1 } : { width: '100%' }, !end && paint]}
    >
      {dot}
      <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
        <Box component="span" sx={{ ...cut, fontSize: 13, fontWeight: 600 }}>
          {main}
        </Box>
        <Box component="span" sx={{ ...cut, fontSize: 12, color: 'text.secondary' }}>
          {sub}
        </Box>
      </Box>
      <Box component="span" sx={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.375 }}>
        {tags}
      </Box>
    </ButtonBase>
  )
  if (!end) return row
  // 줄 버튼이 END_WRAP_AT보다 좁아지면 end 묶음이 아랫줄 오른쪽 벽으로 내려감(12-15 사용자)
  return (
    <Box data-row-wrap="" sx={[{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', '& > :last-child': { ml: 'auto' } }, paint]}>
      {row}
      {end}
    </Box>
  )
}
const END_WRAP_AT = 170 // 점 + 이름 칸이 이보다 좁으면 이름이 너무 잘림

// 되돌리기 어려운 일의 확인 창 — Enter로는 안 눌림(옛 Vue와 같이 Esc = 취소만)
export const ask = (title: string, lines: string[], ok: string, tone: 'warning' | 'error' = 'warning') =>
  openDialog({ tone, title, lines, buttons: [{ key: 'cancel', text: '취소' }, { key: 'ok', text: ok, tone: tone === 'error' ? 'danger' : 'primary' }] }).then((k) => k === 'ok')

// 카드 안 입력칸 모양(높이 32)
export const inputSx = { '& .MuiInputBase-root': { fontSize: 13 }, '& .MuiInputBase-input': { py: 0.75 } } as const
export const monoSx = (t: Theme) => ({ '& .MuiInputBase-root': { fontSize: 12, fontFamily: t.mono }, '& .MuiInputBase-input': { py: 0.875 } })

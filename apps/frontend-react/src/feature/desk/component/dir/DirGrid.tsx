import { Box, ButtonBase, type SxProps, type Theme } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiCheckBold } from '@mdi/js'
import { forwardRef, type ComponentProps, type ReactNode, type SyntheticEvent } from 'react'
import { MdiIcon } from '@/components/MdiIcon'
import { isMovedPress, noteCellDown } from './pressTarget'

// 목록 격자(Vue DirGridCell.vue + styles/dir-grid.scss를 옮김, REF-dir-grid.md "판 D′"): 상자 + 위쪽 버튼 + 큰 아이콘 + 좌우 상태 라벨 + 이름.
// 버튼·라벨은 상자 경계에 닿는 면 = 직각(상자가 모서리를 자름), 안쪽 = 반원(찰떡). 누르기는 부모(useItemPress)

export type DgTone = 'text' | 'primary' | 'warning' | 'success' | 'error' | 'info'
const toneColor = (t: Theme, tone: DgTone) => (tone === 'text' ? t.palette.text.primary : t.palette[tone].main)
const BOX_BG = (t: Theme) => `color-mix(in srgb, ${t.palette.text.primary} 5%, ${t.palette.background.paper})`

export function DirGrid({ children, sx, ...rest }: { children?: ReactNode; sx?: SxProps<Theme> } & ComponentProps<'div'>) {
  return (
    <Box {...rest} data-dir-grid="" sx={[{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '6px', p: '6px', position: 'relative' }, ...(Array.isArray(sx) ? sx : [sx])]}>
      {children}
    </Box>
  )
}

export interface DirCellProps extends Omit<ComponentProps<'div'>, 'title'> {
  icon: string // mdi 경로
  tone?: DgTone // 아이콘 색
  dim?: boolean // 일반 파일 아이콘은 옅게
  name: string
  title?: string
  checking?: boolean // 선택 모드 = 왼쪽 위에 체크, 버튼 숨김
  checked?: boolean
  focused?: boolean
  action?: ReactNode // 왼쪽 위 버튼(DgBtn side="l")
  menu?: ReactNode // 오른쪽 위 ⋮(RowMenu)
  left?: ReactNode // 아이콘 아래 왼쪽에서 위로 쌓이는 라벨(DgLbl side="l")
  right?: ReactNode // 아이콘 위 오른쪽에서 아래로(DgLbl side="r")
  sx?: SxProps<Theme>
}

export const DirCell = forwardRef<HTMLDivElement, DirCellProps>(function DirCell(
  { icon, tone = 'text', dim, name, title, checking, checked, focused, action, menu, left, right, sx, ...rest },
  ref,
) {
  return (
    <Box
      ref={ref}
      {...rest}
      // BZP3: 터치 보정으로 단추·라벨에 옮겨진 누름을 기록만(pressTarget.ts). 여기서 전파를 멈추면 안 됨 — React capture는 root에서 돌아 보드 제스처(네이티브)까지 막음(12-19 핀치 안 됨)
      onPointerDownCapture={(e) => void noteCellDown(e)}
      data-dir-cell=""
      data-checked={checked ? '' : undefined}
      data-focused={focused ? '' : undefined}
      sx={[
        (t) => ({
          '--dg-box': checked ? `color-mix(in srgb, ${t.palette.primary.main} 13%, ${t.palette.background.paper})` : BOX_BG(t),
          position: 'relative', height: 112, userSelect: 'none', WebkitTouchCallout: 'none', touchAction: 'manipulation', cursor: 'default',
        }),
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <Box
        className="dg-box"
        sx={(t) => ({
          position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: '10px', bgcolor: 'var(--dg-box)',
          boxShadow: focused
            ? `inset 0 0 0 2px ${checked ? t.palette.primary.main : alpha(t.palette.text.primary, 0.55)}`
            : `inset 0 0 0 1px ${checked ? alpha(t.palette.primary.main, 0.35) : t.palette.divider}`,
        })}
      >
        {checking ? (
          <DgBtn side="l" tone={checked ? 'primary' : 'text'} solid={checked} sx={{ width: 30, pl: 0, pr: '4px' }}>
            {checked ? <MdiIcon path={mdiCheckBold} size={13} /> : <Box component="i" sx={{ width: 11, height: 11, border: '1.5px solid currentColor', borderRadius: '3px', opacity: 0.6 }} />}
          </DgBtn>
        ) : (
          <>
            {action}
            {menu}
          </>
        )}
        <Box sx={(t) => ({ position: 'absolute', top: 21, left: '50%', ml: '-23px', color: toneColor(t, tone), opacity: dim ? 0.6 : 1 })}>
          <MdiIcon path={icon} size={46} />
        </Box>
        <Box sx={{ position: 'absolute', zIndex: 1, display: 'flex', gap: '4px', right: 0, top: 28, flexDirection: 'column', alignItems: 'flex-end' }}>{right}</Box>
        <Box sx={{ position: 'absolute', zIndex: 1, display: 'flex', gap: '4px', left: 0, bottom: 43, flexDirection: 'column-reverse', alignItems: 'flex-start' }}>{left}</Box>
        <Box
          component="span"
          title={title ?? name}
          sx={{
            position: 'absolute', left: 6, right: 6, top: 74, fontSize: 12, lineHeight: '15px', textAlign: 'center', overflow: 'hidden',
            display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflowWrap: 'anywhere',
          }}
        >
          {name}
        </Box>
      </Box>
    </Box>
  )
})

// 칸 위쪽 버튼: l = 왼쪽 위(새 카드·실행·체크), r = 오른쪽 위(⋮). onClick이 있으면 버튼
export function DgBtn({ side, tone = 'text', solid, sx, children, ...rest }: { side: 'l' | 'r'; tone?: DgTone; solid?: boolean; sx?: SxProps<Theme>; children?: ReactNode } & Omit<ComponentProps<typeof ButtonBase>, 'sx'>) {
  const base = (t: Theme) => {
    const c = toneColor(t, tone)
    return {
      position: 'absolute', top: 0, zIndex: 2, height: 20, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '2px',
      fontSize: 11, fontWeight: 500, whiteSpace: 'nowrap', color: solid ? t.palette.getContrastText(c) : c, bgcolor: solid ? c : alpha(c, 0.14),
      ...(side === 'l' ? { left: 0, pl: '7px', pr: '9px', borderRadius: '0 999px 999px 0' } : { right: 0, width: 30, pl: '2px', borderRadius: '999px 0 0 999px' }),
      '&:is(button):hover:not(:disabled)': { bgcolor: solid ? c : alpha(c, 0.24) },
      '&.Mui-disabled': { opacity: 0.4 },
    } as const
  }
  if (!rest.onClick) return <Box component="span" sx={[base, ...(Array.isArray(sx) ? sx : [sx])]}>{children}</Box>
  return (
    <ButtonBase {...rest} onClick={skipMoved(rest.onClick)} sx={[base, ...(Array.isArray(sx) ? sx : [sx])]}>
      {children}
    </ButtonBase>
  )
}

// BZP3: 터치 보정으로 옮겨진 누름의 click = 단추 동작 안 함(칸 click으로 올라가 칸 누르기가 됨)
const skipMoved = <E extends SyntheticEvent>(run: (e: E) => void) => (e: E) => {
  if (!isMovedPress(e)) run(e)
}

// 상태 라벨: r = 오른쪽(숫자), l = 왼쪽(장비·링크). 아이콘 위에 겹치므로 불투명 바탕 + 상자색 테두리. onClick이 있으면 버튼
export function DgLbl({ side, tone = 'text', solid, sx, children, ...rest }: { side: 'l' | 'r'; tone?: DgTone; solid?: boolean; sx?: SxProps<Theme>; children?: ReactNode } & Omit<ComponentProps<typeof ButtonBase>, 'sx'>) {
  const base = (t: Theme) => {
    const c = toneColor(t, tone)
    return {
      height: 16, maxWidth: 80, display: 'inline-flex', alignItems: 'center', gap: '2px', fontSize: 10, fontWeight: 700, lineHeight: 1, whiteSpace: 'nowrap',
      color: solid ? t.palette.getContrastText(c) : c, bgcolor: solid ? c : `color-mix(in srgb, ${c} 18%, ${t.palette.background.paper})`,
      boxShadow: '0 0 0 1.5px var(--dg-box)',
      ...(side === 'r' ? { pl: '7px', pr: '6px', borderRadius: '999px 0 0 999px' } : { pl: '6px', pr: '7px', borderRadius: '0 999px 999px 0' }),
      '& > .k': { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' },
    } as const
  }
  if (!rest.onClick) {
    const { title, ...data } = rest as { title?: string } & Record<`data-${string}`, string>
    const attrs = Object.fromEntries(Object.entries(data).filter(([k]) => k.startsWith('data-') || k.startsWith('aria-')))
    return <Box component="span" {...attrs} title={title} data-dg-lbl="" sx={[base, ...(Array.isArray(sx) ? sx : [sx])]}>{children}</Box>
  }
  return (
    <ButtonBase {...rest} onClick={rest.onClick && skipMoved(rest.onClick)} data-dg-lbl="" sx={[base, ...(Array.isArray(sx) ? sx : [sx])]}>
      {children}
    </ButtonBase>
  )
}

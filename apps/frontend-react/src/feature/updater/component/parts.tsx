import { Box, ButtonBase, Tooltip, type SxProps, type Theme } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { CtGroup } from '@/components/Chaltteok'

// updater 카드 몸통 공용 짜임(옛 Vue styles/updater.scss·member.scss의 .upd-*·.mb-*)

const list = (sx?: SxProps<Theme>) => (Array.isArray(sx) ? sx : [sx])

// 카드 몸통: data-board-ui(보드가 누름을 끌기로 가져가지 않음), 누르면 그 카드를 고름
export const CardBox = forwardRef<HTMLDivElement, ComponentProps<'div'> & { onPick(): void; sx?: SxProps<Theme> }>(function CardBox({ onPick, sx, children, ...rest }, ref) {
  return (
    <Box ref={ref} data-board-ui="" onPointerDownCapture={onPick} {...rest} sx={[{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }, ...list(sx)]}>
      {children}
    </Box>
  )
})

export const Scroll = forwardRef<HTMLDivElement, ComponentProps<'div'> & { sx?: SxProps<Theme> }>(function Scroll({ sx, children, ...rest }, ref) {
  return (
    <Box ref={ref} data-board-scroll="" {...rest} sx={[{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain' }, ...list(sx)]}>
      {children}
    </Box>
  )
})

// 줄이 바뀌어도 한 묶음(안 C 한 세트): 첫 칸 왼쪽만 반원, 모든 줄이 오른쪽 벽에 붙음, 줄·칸 사이 1px — REF-design-chaltteok.md
// 칸 자신의 스타일(ButtonBase border-radius 0)과 순서에 기대지 않게 `&&`로 우선
const wrapSx = (h: number) => ({
  flex: '0 1 auto', maxWidth: '100%', height: 'auto', flexWrap: 'wrap' as const, justifyContent: 'flex-end', borderRadius: 0,
  '&& > *': { height: h },
  '&& > :not(* + *)': { borderRadius: '999px 0 0 999px' },
})

// 몸통의 오른쪽 정렬 묶음: 오른쪽 벽까지 붙음
export function WallSet({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) {
  return (
    <Box sx={[{ display: 'flex', justifyContent: 'flex-end', minWidth: 0 }, ...list(sx)]}>
      <CtGroup edge="r" size="sm" sx={wrapSx(24)}>
        {children}
      </CtGroup>
    </Box>
  )
}

// 아래 줄: 왼쪽 안내 글 + 오른쪽 끝 블록. 좁으면 안내 글이 한 줄을 차지하고 버튼은 다음 줄
export function Foot({ note, children }: { note: string; children?: ReactNode }) {
  return (
    <Box data-upd-foot="" sx={(t) => ({ flex: 'none', display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', minWidth: 0, minHeight: 37, borderTop: `1px solid ${t.palette.divider}` })}>
      <Note text={note} />
      {children && (
        <Box data-upd-foot-end="" sx={{ flex: '0 1 auto', display: 'flex', alignItems: 'stretch', maxWidth: '100%', ml: 'auto' }}>
          <CtGroup edge="r" size="lg" sx={[wrapSx(36), { fontSize: 12 }]}>
            {children}
          </CtGroup>
        </Box>
      )}
    </Box>
  )
}

// 아래 줄 안내 글 — 혼자 한 줄이면 줄바꿈, 버튼 옆이면 ...로 줄이고 잘렸을 때만 툴팁(마우스 올리기·누르기)
function Note({ text }: { text: string }) {
  const el = useRef<HTMLSpanElement>(null)
  const inner = useRef<HTMLSpanElement>(null)
  const [alone, setAlone] = useState(false)
  const [cut, setCut] = useState(false)
  const [open, setOpen] = useState(false)
  const measure = () => {
    const n = el.current, e = inner.current
    if (!n || !e) return
    const end = n.parentElement?.querySelector<HTMLElement>(':scope > [data-upd-foot-end]')
    const solo = !end || end.offsetTop >= n.offsetTop + n.offsetHeight - 1
    setAlone(solo)
    setCut(!solo && e.scrollWidth > e.clientWidth)
  }
  useLayoutEffect(measure)
  useEffect(() => {
    const ro = new ResizeObserver(measure)
    if (el.current?.parentElement) ro.observe(el.current.parentElement)
    return () => ro.disconnect()
  }, [])
  return (
    <Tooltip title={text} open={open && cut} onClose={() => setOpen(false)} placement="top" disableFocusListener disableTouchListener disableHoverListener>
      <Box
        component="span"
        ref={el}
        data-upd-note=""
        onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}
        onPointerUp={(e) => e.pointerType !== 'mouse' && setOpen((v) => !v)}
        sx={{ flex: '1 1 60px', minWidth: 0, display: 'flex', alignItems: 'center', pl: 2, pr: 1.5, py: alone ? 1 : 0, minHeight: 36, fontSize: 12, color: 'text.secondary' }}
      >
        <Box component="span" ref={inner} sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: alone ? 'normal' : 'nowrap' }}>
          {text}
        </Box>
      </Box>
    </Tooltip>
  )
}

// 라벨-내용 행: 라벨 왼쪽, 내용 오른쪽 정렬. 묶음(WallSet)은 오른쪽 벽까지
export function Fields({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gridAutoRows: 'minmax(32px, auto)', alignItems: 'center', columnGap: 2, pt: 0.5, pb: 0.75, pl: 2 }}>
      {children}
    </Box>
  )
}
export function Lbl({ children }: { children: ReactNode }) {
  return (
    <Box component="span" sx={{ fontSize: 12, fontWeight: 500, color: 'text.secondary', whiteSpace: 'nowrap' }}>
      {children}
    </Box>
  )
}
export function Val({ children, mono, title }: { children: ReactNode; mono?: boolean; title?: string }) {
  return (
    <Box component="span" title={title} sx={(t) => ({ justifySelf: 'end', minWidth: 0, pr: 2, textAlign: 'right', overflowWrap: 'anywhere', fontSize: mono ? 12 : 13, fontFamily: mono ? t.mono : undefined })}>
      {children}
    </Box>
  )
}
// 격자 한 줄 전체
export function Full({ children }: { children: ReactNode }) {
  return <Box sx={{ gridColumn: '1 / -1', mr: 2, my: 0.25, minWidth: 0 }}>{children}</Box>
}

export function Sec({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <Box sx={(t) => ({ px: 1.5, py: 0.75, borderTop: `1px solid ${t.palette.divider}`, borderBottom: `1px solid ${t.palette.divider}`, bgcolor: alpha(t.palette.text.primary, 0.03), fontSize: 12, fontWeight: 700, color: 'text.secondary' })}>
      {children}
      {sub && (
        <Box component="span" sx={{ ml: 0.5, fontWeight: 500, opacity: 0.8 }}>
          {sub}
        </Box>
      )}
    </Box>
  )
}

export function Hint({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) {
  return <Box sx={[{ px: 2, py: 1.25, fontSize: 12, color: 'text.secondary' }, ...list(sx)]}>{children}</Box>
}
export function Empty({ children }: { children: ReactNode }) {
  return <Box data-upd-empty="" sx={{ px: 2, py: 3, textAlign: 'center', fontSize: 13, color: 'text.secondary' }}>{children}</Box>
}
export function ErrorLine({ children, sx }: { children: ReactNode; sx?: SxProps<Theme> }) {
  return (
    <Box data-upd-error="" sx={[(t: Theme) => ({ px: 1.75, py: 0.75, borderRadius: '14px', fontSize: 12, fontWeight: 500, color: t.palette.error.main, bgcolor: alpha(t.palette.error.main, 0.12), overflowWrap: 'anywhere' }), ...list(sx)]}>
      {children}
    </Box>
  )
}

export type TagTone = 'plain' | 'dim' | 'primary' | 'success' | 'error'
// 상태 라벨. wall = 행 오른쪽 벽에 붙음(닿은 끝 곧게)
export function Tag({ tone = 'plain', wall, children }: { tone?: TagTone; wall?: boolean; children: ReactNode }) {
  return (
    <Box
      component="span"
      sx={(t) => {
        const c = tone === 'plain' || tone === 'dim' ? t.palette.text.primary : t.palette[tone].main
        return {
          flex: 'none', display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle', height: 20, pl: 1.125, pr: wall ? 1 : 1.125,
          borderRadius: wall ? '999px 0 0 999px' : '999px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', fontFamily: t.typography.fontFamily,
          bgcolor: alpha(c, tone === 'dim' ? 0.06 : 0.12), color: tone === 'dim' ? t.palette.text.secondary : c,
        }
      }}
    >
      {children}
    </Box>
  )
}

export function Dot({ on }: { on?: boolean }) {
  return <Box component="span" data-on={on ? '1' : '0'} sx={(t) => ({ flex: 'none', width: 8, height: 8, borderRadius: '50%', bgcolor: on ? t.palette.success.main : alpha(t.palette.text.primary, on === false ? 0.42 : 0.2) })} />
}

// 파일·빌드·단계 행 — 오른쪽 묶음·라벨이 벽에 닿는다(오른쪽 여백 0). onClick이 있으면 누를 수 있는 행(안의 버튼은 stopPropagation)
export function Row({ open, tall, sx, children, ...rest }: ComponentProps<'div'> & { open?: boolean; tall?: boolean; sx?: SxProps<Theme> }) {
  const click = !!rest.onClick
  return (
    <Box
      {...rest}
      data-open={open ? '' : undefined}
      sx={[
        (t: Theme) => ({
          display: 'flex', alignItems: 'center', gap: 1.25, minHeight: tall ? 52 : 40, py: 0.5, pl: 1.75, borderBottom: `1px solid ${t.palette.divider}`,
          bgcolor: open ? alpha(t.palette.primary.main, 0.08) : 'transparent', cursor: click ? 'pointer' : 'default',
          '&:hover': click ? { bgcolor: open ? alpha(t.palette.primary.main, 0.12) : alpha(t.palette.text.primary, 0.04) } : undefined,
        }),
        ...list(sx),
      ]}
    >
      {children}
    </Box>
  )
}

// 행 전체가 버튼(목록 카드 줄)
export function RowButton({ open, children, ...rest }: ComponentProps<typeof ButtonBase> & { open?: boolean }) {
  return (
    <ButtonBase
      {...rest}
      data-open={open ? '' : undefined}
      sx={(t) => ({
        display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: 1.25, width: '100%', minHeight: 52, py: 0.75, pl: 1.5, textAlign: 'left',
        borderBottom: `1px solid ${t.palette.divider}`, bgcolor: open ? alpha(t.palette.primary.main, 0.08) : 'transparent',
        '&:hover': { bgcolor: open ? alpha(t.palette.primary.main, 0.12) : alpha(t.palette.text.primary, 0.04) },
      })}
    >
      {children}
    </ButtonBase>
  )
}

// 행 가운데 두 줄(큰 글 + 옅은 덧말), 넘치면 ...
export function RowText({ main, sub, mono, dim, title, children }: { main: ReactNode; sub?: ReactNode; mono?: boolean; dim?: boolean; title?: string; children?: ReactNode }) {
  const cut = { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
  return (
    <Box component="span" title={title ?? (typeof sub === 'string' ? sub : undefined)} sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', opacity: dim ? 0.55 : 1 }}>
      <Box component="span" sx={(t) => ({ ...cut, fontSize: 13, fontWeight: 500, fontFamily: mono ? t.mono : undefined })}>
        {main}
      </Box>
      {sub && (
        <Box component="span" sx={{ ...cut, fontSize: 12, color: 'text.secondary' }}>
          {sub}
        </Box>
      )}
      {children}
    </Box>
  )
}

export const monoSx = (t: Theme) => ({ fontFamily: t.mono })
// 꺼진 쪽 칸(합치기|갈아치우기, 실행 권한)
export const dimSx = { opacity: 0.55 } as const
// 행 안의 누름이 행 클릭으로 가지 않게
export const stop = (e: { stopPropagation(): void }) => e.stopPropagation()

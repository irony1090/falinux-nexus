import { Box, LinearProgress, type SxProps, type Theme } from '@mui/material'
import { mdiArrowLeft, mdiArrowRight, mdiRefresh } from '@mdi/js'
import { forwardRef, useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { useStore, useStoreSel } from '@/common/util/useStore'
import { settingsStore } from '@/feature/settings/settings.store'
import { BarAtContext } from './barAt'
import type { Card } from '../../api/desk.api'
import { busyStore, goIn } from '../../cardActs'
import { LEVEL } from '../../kinds'
import { dirKeyOf, dirKeysOn } from './dirKeys'
import { PathInput, type PathCand } from './PathInput'

// 목록 카드(폴더·장비)의 몸통 짜임: 경로 줄(CardNav + 경로 + 도구) + 진행 막대 + 스크롤 몸통. 경로 줄 위치 = 설정 '메뉴 줄 위치'(F7-7c, 위/아래).
// 몸통 전체가 data-board-ui(보드가 누름을 끌기로 가져가지 않음) + data-board-scroll(터치 스크롤이 먼저). 고르는 것은 보드가 함(TF 탭 포커스)

interface CardScrollProps extends Omit<ComponentProps<'div'>, 'onScroll'> {
  card: Card
  bar: ReactNode
  note?: ReactNode // 목록 위에 고정하는 알림(스크롤 안 됨)
  busy?: boolean // 목록 읽는 중 등(카드에 걸린 요청은 busyStore가 따로)
  onScroll?(el: HTMLDivElement): void
  sx?: SxProps<Theme>
  children?: ReactNode
}

export const CardScroll = forwardRef<HTMLDivElement, CardScrollProps>(function CardScroll({ card, bar, note, busy, onScroll, sx, children, ...rest }, ref) {
  const reqBusy = useStore(busyStore).has(card.id)
  const at = useStoreSel(settingsStore, (s) => s.value.tileBarAt)
  const down = at === 'bottom'
  return (
    <Box data-board-ui="" data-bar-at={at} sx={{ height: '100%', display: 'flex', flexDirection: down ? 'column-reverse' : 'column', minHeight: 0 }}>
      <Box sx={(t) => ({ flex: 'none', position: 'relative', zIndex: 2, [down ? 'borderTop' : 'borderBottom']: `1px solid ${t.palette.divider}` })}>
        <BarAtContext.Provider value={at}>{bar}</BarAtContext.Provider>
        <Box sx={{ position: 'absolute', left: 0, right: 0, [down ? 'top' : 'bottom']: -1, height: 2 }}>{(busy || reqBusy) && <LinearProgress sx={{ height: 2 }} data-card-busy="" />}</Box>
      </Box>
      {!down && note}
      <Box
        ref={ref}
        {...rest}
        data-board-scroll=""
        onScroll={(e) => onScroll?.(e.currentTarget)}
        sx={[{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', position: 'relative', isolation: 'isolate' }, ...(Array.isArray(sx) ? sx : [sx])]}
      >
        {children}
      </Box>
      {down && note /* column-reverse라 뒤에 두어야 목록 위에 옴 */}
    </Box>
  )
})

// 경로 줄 맨 앞 [뒤로 | 앞으로 | 새로 고침 | children(장비 = 북마크)] — 뒤로-1(카드 안 이동 기록 = 서버 card.state.back·fwd). 카드 왼쪽 벽에 붙는 묶음(찰떡)
export function CardNav({ card, busy, onRefresh, children }: { card: Card; busy?: boolean; onRefresh(): void; children?: ReactNode }) {
  const canGo = card.level >= LEVEL.operate
  return (
    <CtGroup edge="l" data-card-nav="" sx={{ height: 28, mr: 0.5, '& > *': { minWidth: 40 } }}>
      <CtSeg data-nav="back" title="뒤로" disabled={!canGo || !card.state.back?.length} onClick={() => void goIn(card, { step: 'back' })}>
        <MdiIcon path={mdiArrowLeft} />
      </CtSeg>
      <CtSeg data-nav="fwd" title="앞으로" disabled={!canGo || !card.state.fwd?.length} onClick={() => void goIn(card, { step: 'fwd' })}>
        <MdiIcon path={mdiArrowRight} />
      </CtSeg>
      <CtSeg data-nav="refresh" title="새로 고침" disabled={busy} onClick={onRefresh}>
        <MdiIcon path={mdiRefresh} size={15} />
      </CtSeg>
      {children}
    </CtGroup>
  )
}

export interface PathEdit {
  value: string // 입력칸을 열 때의 글자(지금 경로)
  suggest(text: string): Promise<{ items: PathCand[]; more?: boolean }>
  submit(text: string): Promise<string | undefined>
  onPick?(c: PathCand): void
}

// 경로 줄: [CardNav][경로 조각] ... [도구]. 경로 자리가 좁으면 도구가 둘째 줄(오른쪽 끝)로.
// 경로 줄 빈 곳 누름·Ctrl+L·Ctrl+아래(고른 카드) = 직접 입력(입력 중엔 도구를 숨겨 줄 전체를 씀). edit 없음 = 입력 못 함(조작 단계 미만)
export function PathBar({ nav, crumbs, tools, edit, selected }: { nav: ReactNode; crumbs: ReactNode; tools?: ReactNode; edit?: PathEdit; selected: boolean }) {
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    if (!selected || !edit) return
    // 브라우저 주소창보다 먼저 받음
    const onKey = (e: KeyboardEvent) => {
      const ctrlL = e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && e.code === 'KeyL'
      if (!ctrlL && !(dirKeyOf(e)?.type === 'path' && dirKeysOn(e))) return
      e.preventDefault()
      e.stopPropagation()
      setEditing(true)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [selected, edit])
  const onBarClick = (e: React.MouseEvent) => {
    if (edit && !editing && !(e.target as Element).closest('button, input, [data-path-tools]')) setEditing(true)
  }
  return (
    <Box
      data-path-bar=""
      onClick={onBarClick}
      sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: '2px', minHeight: 28, fontSize: 12, cursor: edit && !editing ? 'text' : 'default' }}
    >
      {editing && edit ? (
        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', height: 28, px: 0.5 }}>
          <PathInput value={edit.value} suggest={edit.suggest} submit={edit.submit} onPick={edit.onPick} onClose={() => setEditing(false)} />
        </Box>
      ) : (
        <>
          <Box sx={{ flex: '1 1 270px', minWidth: 0, height: 28, display: 'flex', alignItems: 'center' }}>
            {nav}
            <Box
              data-crumbs=""
              sx={{
                flex: '0 1 auto', minWidth: 0, display: 'flex', alignItems: 'center', gap: '2px', overflow: 'hidden', whiteSpace: 'nowrap',
                // 앞쪽 경로는 글자 하나 + …까지만 줄어듦, 지금 폴더(data-cur)는 끝까지
                '& > *': { flex: '0 1000 auto', minWidth: '2.2em', overflow: 'hidden', textOverflow: 'ellipsis' },
                '& > [data-sep]': { flex: 'none', minWidth: 0 },
                '& > [data-cur]': { flexShrink: 1, minWidth: 0, fontWeight: 500 },
                '& > [data-short]': { flex: 'none', minWidth: 0 },
              }}
            >
              {crumbs}
            </Box>
          </Box>
          {tools && (
            <Box data-path-tools="" sx={{ flex: '0 1 auto', minWidth: 0, maxWidth: '100%', height: 28, ml: 'auto', pl: 1, display: 'flex', alignItems: 'center', gap: '4px', cursor: 'default' }}>
              {tools}
            </Box>
          )}
        </>
      )}
    </Box>
  )
}

// 경로 조각 하나: 지금 폴더 = 글자, 그 앞 = 누르면 그리로
export function Crumb({ text, cur, onGo, icon }: { text: string; cur?: boolean; onGo?(): void; icon?: ReactNode }) {
  const short = [...text].length <= 2
  if (cur || !onGo)
    return (
      <Box component="span" data-cur={cur ? '' : undefined} data-short={short ? '' : undefined} title={text}>
        {icon}
        {text}
      </Box>
    )
  return (
    <Box
      component="button"
      type="button"
      data-short={short ? '' : undefined}
      title={text}
      onClick={onGo}
      sx={{ p: 0, border: 0, bgcolor: 'transparent', font: 'inherit', color: 'primary.main', cursor: 'pointer' }}
    >
      {icon}
      {text}
    </Box>
  )
}

export const CrumbSep = ({ text = '/' }: { text?: string }) => (
  <Box component="span" data-sep="">
    {text}
  </Box>
)

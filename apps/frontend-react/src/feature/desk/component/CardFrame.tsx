import { Box, ButtonBase, InputBase, Typography, type Theme } from '@mui/material'
import { mdiClose } from '@mdi/js'
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { MdiIcon } from '@/components/MdiIcon'
import type { Card } from '../api/desk.api'
import { folderless, KINDS, LEVEL, withName, type CardTitle } from '../kinds'
import { useAutoTitle } from '../useCardTitle'
import { useStore } from '@/common/util/useStore'
import { nameCard, namingStore, startNaming } from '../store/desk.store'
import { ZoneNote } from './ZoneNote'
import { kbStore } from '@/feature/process/store/kb.store'

// 카드 틀(시안 가 v3): 바탕 + 1px 테두리 + 6px 모서리, 머리 띠 32px(종류 아이콘·제목 | 오른쪽 벽 창 버튼 묶음), 몸통 = children.
// 머리 띠 = 이동 손잡이(Table의 canGrab이 data-card-head를 봄). 창 버튼 묶음은 data-board-ui라 보드가 누름을 가져가지 않음
export const HEAD_ATTR = 'data-card-head'
export const TITLE_ATTR = 'data-card-title' // 주인이 두 번 누르면 이름 고치기(Table onDoubleTap)
export const NARROW_HEAD = '@container card-head (max-width: 419px)' // 좁은 카드의 머리 띠(화면이 아니라 카드 폭, 배율 무관)

export interface CardFrameProps {
  card: Card
  title?: CardTitle // 종류가 그린 자동 제목(없으면 종류 기본). 주인이 붙인 이름은 여기서 얹음
  pill?: ReactNode // 제목 오른쪽(상태 칩)
  actions?: ReactNode // 창 버튼 묶음에서 닫기 앞에 놓을 버튼
  closeTitle?: string
  onClose?: () => void // 없으면 닫기 버튼 없음
  children?: ReactNode
}

export function CardFrame({ card, title: titleProp, pill, actions, closeTitle = '닫기', onClose, children }: CardFrameProps) {
  const auto = useAutoTitle(card)
  const title = withName(card, titleProp ?? auto)
  const canName = card.level >= LEVEL.owner // 카드 이름은 탁자 주인만(이름-Q1(누가))
  const naming = useStore(namingStore) === card.id && canName
  const unshared = card.level >= LEVEL.owner && card.zoneId !== null && folderless(card) // 모아 보기·장비 상세 카드와 같은 띠
  return (
    <FrameShell
      kind={card.kind}
      icon={KINDS[card.kind].icon}
      color={(t) => t.kind[card.kind]}
      dim={card.hidden} // 내가 치운 터미널 카드(모아 보기에서 다시 볼 때)
      pill={pill}
      actions={actions}
      closeTitle={closeTitle}
      onClose={onClose}
      title={
        naming ? (
          <NameInput card={card} placeholder={title.auto ?? title.main} onDone={() => startNaming(null)} />
        ) : (
          <>
            <FrameTitle main={title.main} sub={title.sub} tip={[title.auto && `자동 제목: ${title.auto}`, canName && '두 번 눌러 이름 바꾸기'].filter(Boolean).join('\n') || undefined} />
            <Box sx={{ flex: 1 }} />
          </>
        )
      }
    >
      {unshared ? (
        <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
          <ZoneNote text="구역 사람에게 보이지 않는 카드입니다." />
          <Box sx={{ flex: 1, minHeight: 0, position: 'relative' }}>{children}</Box>
        </Box>
      ) : (
        children
      )}
    </FrameShell>
  )
}

// 머리 띠 제목 글자(굵은 main + 옅은 sub). 글자 폭만 차지: 빈 자리 두 번 누르기는 카드 가로 맞춤(Table onDoubleTap)
export function FrameTitle({ main, sub, tip }: { main: ReactNode; sub?: ReactNode; tip?: string }) {
  return (
    <Typography {...{ [TITLE_ATTR]: '' }} noWrap title={tip} sx={{ flex: '0 1 auto', minWidth: 0, fontSize: 13 }}>
      <b>{main}</b>
      {sub && (
        <Box component="span" sx={{ ml: 1, color: 'text.secondary' }}>
          {sub}
        </Box>
      )}
    </Typography>
  )
}

export interface FrameShellProps {
  kind: string // data-card-kind(시험·스타일이 찾는 이름)
  icon: string // mdi 경로
  color: (t: Theme) => string // 아이콘 색
  title: ReactNode // 아이콘 오른쪽(보통 FrameTitle + 빈 칸)
  pill?: ReactNode
  actions?: ReactNode
  closeTitle?: string
  onClose?: () => void
  dim?: boolean
  children?: ReactNode
}

// 카드 바깥 모양만(서버 카드와 관리 탁자 카드가 같이 씀, F7-1(관리 탁자 틀))
export function FrameShell({ kind, icon, color, title, pill, actions, closeTitle = '닫기', onClose, dim, children }: FrameShellProps) {
  // 휠-1(카드 위 휠): 카드 위의 휠은 그 카드 것 — 탁자 확대·축소로 넘기지 않는다(Ctrl+휠만 탁자). 스크롤할 것이 없으면 아무 일도 없음.
  // 보드의 휠 리스너가 조상(host)에 있어 React onWheel(뿌리에서 처리)로는 늦다 -> 요소에 직접 단다
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = root.current
    if (!el) return
    const own = (e: WheelEvent) => {
      if (!e.ctrlKey) e.stopPropagation()
    }
    el.addEventListener('wheel', own)
    return () => el.removeEventListener('wheel', own)
  }, [])
  // 작업J JQ5(머리 띠 포커스): 폰 키보드가 열린 채 이 카드 몸통에 포커스가 있으면 머리 띠를 눌러도 포커스(키보드)를 지킴 -> 두 번 누르기가 "키보드 열린 채"로 처리됨
  const keepKbFocus = (e: MouseEvent<HTMLElement>) => {
    const a = document.activeElement
    if (kbStore.get().open && a && root.current?.contains(a) && !e.currentTarget.contains(a) && !(e.target as Element).closest('input, textarea, select, [contenteditable]')) e.preventDefault()
  }
  return (
    <Box
      ref={root}
      data-card-kind={kind}
      sx={(t) => ({
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
        bgcolor: 'background.paper',
        border: 1,
        borderColor: t.card.border,
        borderRadius: `${t.radii.card[0]}px`,
        overflow: 'hidden',
        opacity: dim ? 0.55 : 1,
      })}
    >
      <Box
        {...{ [HEAD_ATTR]: '', 'data-board-grip-to': '' }}
        onMouseDown={keepKbFocus}
        sx={(t) => ({ flex: 'none', height: t.card.head, display: 'flex', alignItems: 'stretch', minWidth: 0, borderBottom: 1, borderColor: t.card.border, cursor: 'grab', userSelect: 'none', containerType: 'inline-size', containerName: 'card-head' })}
      >
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 0.75, pl: 1.25 }}>
          <MdiIcon path={icon} sx={(t) => ({ color: color(t) })} />
          {title}
          {pill}
        </Box>
        {(onClose || actions) && (
          // 찰떡: 오른쪽 벽에 닿는 끝은 곧게, 안쪽 끝은 반원(tile-btn-end)
          <Box data-board-ui="" sx={(t) => ({ flex: 'none', display: 'flex', ml: 0.5, borderRadius: '999px 0 0 999px', overflow: 'hidden', bgcolor: t.palette.action.hover })}>
            {actions}
            {onClose && (
              <ButtonBase
                data-act="close"
                aria-label={closeTitle}
                title={closeTitle}
                onClick={onClose}
                sx={{ minWidth: 36, pl: actions ? 0.75 : 1.5, pr: 0.75, color: 'text.secondary', '&:hover': { bgcolor: 'action.selected' } }}
              >
                <MdiIcon path={mdiClose} />
              </ButtonBase>
            )}
          </Box>
        )}
      </Box>
      <Box sx={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' }}>{children}</Box>
    </Box>
  )
}

// 머리 띠 안 이름 고치기: Enter·바깥 누름 = 저장, Esc = 취소, 비우면 자동 제목으로 되돌림.
// data-board-ui = 보드가 누름을 끌기로 가져가지 않음, 키는 탁자 단축키로 새지 않게 여기서 멈춤
function NameInput({ card, placeholder, onDone }: { card: Card; placeholder: string; onDone(): void }) {
  const [text, setText] = useState(card.name ?? '')
  const done = useRef(false)
  const finish = (save: boolean) => {
    if (done.current) return
    done.current = true
    if (save) void nameCard(card.id, text)
    onDone()
  }
  return (
    <InputBase
      data-board-ui=""
      data-card-name=""
      autoFocus
      value={text}
      placeholder={placeholder}
      inputProps={{ maxLength: 64, 'aria-label': '카드 이름' }}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) finish(true)
        else if (e.key === 'Escape') finish(false)
      }}
      sx={(t) => ({ flex: 1, minWidth: 0, height: 24, px: 1.25, fontSize: 13, borderRadius: '999px', bgcolor: t.palette.action.hover, '& input': { p: 0 } })}
    />
  )
}

// 내용이 아직 없는 카드(F3(터미널 카드)·F4(폴더·장비·이미지·영상 카드)에서 채움)
export function CardPlaceholder({ card }: { card: Card }) {
  return (
    <Box sx={{ height: '100%', display: 'grid', placeItems: 'center', p: 2, textAlign: 'center' }}>
      <Typography variant="caption" color="text.secondary">
        {KINDS[card.kind].label} 카드 내용은 다음 단계에서 붙습니다
      </Typography>
    </Box>
  )
}

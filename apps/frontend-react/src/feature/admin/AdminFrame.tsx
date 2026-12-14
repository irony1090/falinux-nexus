import { Box, ButtonBase } from '@mui/material'
import { mdiChevronDown, mdiChevronUp } from '@mdi/js'
import { MdiIcon } from '@/components/MdiIcon'
import type { ReactNode } from 'react'
import { FrameShell, FrameTitle } from '@/feature/desk/component/CardFrame'
import { useAdminDesk } from './adminDesk'

// 관리 탁자 카드 틀: 서버 탁자 카드와 같은 모양(FrameShell). 머리 띠 = 이동 손잡이, actions·닫기 = data-board-ui
export interface AdminFrameProps {
  cardKey: string
  title: ReactNode // 굵은 제목
  sub?: ReactNode // 옅은 덧말
  tip?: string // 제목 툴팁
  pill?: ReactNode // 제목 오른쪽(상태 칩)
  actions?: ReactNode // 창 버튼 묶음에서 닫기 앞
  onClose?: () => void
  folded?: boolean // 목록 카드: 접힘이면 children 대신 summary(AL(관리자 탁자 목록 셋))
  onFold?: (folded: boolean) => void // 있으면 창 버튼 묶음 끝(오른쪽 벽)에 접기/펼치기
  summary?: ReactNode // 접혔을 때 한 줄
  children?: ReactNode
}

export function AdminFrame({ cardKey, title, sub, tip, pill, actions, onClose, folded, onFold, summary, children }: AdminFrameProps) {
  const { spec } = useAdminDesk()
  const k = spec.kindOf(cardKey)
  const note = spec.frameNote?.(cardKey)
  const fold = onFold && (
    <ButtonBase
      data-act={folded ? 'unfold' : 'fold'}
      onClick={() => onFold(!folded)}
      sx={{ gap: 0.25, pl: actions ? 0.75 : 1.5, pr: 1, fontSize: 12, color: 'text.secondary', '&:hover': { bgcolor: 'action.selected' } }}
    >
      {folded ? '펼치기' : '접기'}
      <MdiIcon path={folded ? mdiChevronDown : mdiChevronUp} sx={{ fontSize: 16 }} />
    </ButtonBase>
  )
  if (folded) children = <Box data-fold-summary="" sx={{ px: 1.5, py: 0.75, fontSize: 12, color: 'text.secondary', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{summary}</Box>
  return (
    <FrameShell
      kind={spec.frameKind?.(cardKey) ?? 'admin'}
      icon={k.icon}
      color={k.color}
      pill={pill}
      actions={fold ? <>{actions}{fold}</> : actions}
      onClose={onClose}
      title={
        <>
          <FrameTitle main={title} sub={sub} tip={tip} />
          <Box sx={{ flex: 1 }} />
        </>
      }
    >
      {note ? (
        <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
          {note}
          <Box sx={{ flex: 1, minHeight: 0, position: 'relative' }}>{children}</Box>
        </Box>
      ) : (
        children
      )}
    </FrameShell>
  )
}

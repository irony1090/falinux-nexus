import { Box } from '@mui/material'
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
  children?: ReactNode
}

export function AdminFrame({ cardKey, title, sub, tip, pill, actions, onClose, children }: AdminFrameProps) {
  const { spec } = useAdminDesk()
  const k = spec.kindOf(cardKey)
  const note = spec.frameNote?.(cardKey)
  return (
    <FrameShell
      kind={spec.frameKind?.(cardKey) ?? 'admin'}
      icon={k.icon}
      color={k.color}
      pill={pill}
      actions={actions}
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

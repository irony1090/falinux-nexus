import { Box } from '@mui/material'
import { useSyncExternalStore } from 'react'
import { byCard, transfersStore } from '../store/transfers'
import { TransferRow } from './TransferRow'

// 이 카드에서 시작한(받는) 전송의 진행 줄 — 끝난 것은 아래 줄 전송 목록에만(Q27(카드 막대 범위)).
// 따로 그림: 진행 알림마다 목록 격자까지 다시 그리지 않게
export function CardTransfers({ cardId }: { cardId: number }) {
  const items = useSyncExternalStore(transfersStore.subscribe, () => transfersStore.get().items)
  const mine = byCard({ ...transfersStore.get(), items }, cardId).filter((t) => t.state === 'running' || t.state === 'failed')
  if (!mine.length) return null
  return (
    <Box data-card-transfers="" sx={(t) => ({ flex: 'none', maxHeight: '40%', overflowY: 'auto', overscrollBehavior: 'contain', pl: 1.5, py: '2px', borderTop: `1px solid ${t.palette.divider}` })}>
      {mine.map((t) => (
        <TransferRow key={t.id} t={t} />
      ))}
    </Box>
  )
}

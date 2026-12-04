import { Box, ButtonBase, Popover } from '@mui/material'
import { mdiSwapVertical, mdiSwapVerticalBold } from '@mdi/js'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { transferList, transfersStore } from '@/feature/worker/store/transfers'
import { TransferRow } from '@/feature/worker/component/TransferRow'
import { transferCounts } from '@/feature/worker/util/transferText'

// 아래 줄 전송 알약(F4-Q5(전송 목록 자리)): 전송이 있을 때만(끝난 것은 서버 목록에 5분), 누르면 전체 목록.
// 화면 아래 벽에 닿으므로 아래 모서리는 곧게, 위는 반원(찰떡)
const RADIUS = '999px 999px 0 0'

export function TransferPill() {
  const items = useSyncExternalStore(transfersStore.subscribe, () => transfersStore.get().items)
  const list = useMemo(() => transferList({ ...transfersStore.get(), items }), [items])
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  // 목록이 비면 알약이 사라짐 — 옛 anchor를 남기지 않음
  useEffect(() => {
    if (!list.length) setAnchor(null)
  }, [list.length])
  if (!list.length) return null
  const { running, failed } = transferCounts(list)
  return (
    <>
      <ButtonBase
        data-transfer-pill=""
        title="전송"
        aria-label="전송 목록"
        onClick={(e) => setAnchor(e.currentTarget)}
        sx={(t) => ({ borderRadius: RADIUS, border: 1, borderColor: t.palette.divider, borderBottom: 0, overflow: 'hidden', bgcolor: 'background.paper' })}
      >
        <CtGroup size="lg" sx={{ height: 33, borderRadius: 0, fontSize: 12, bgcolor: 'background.paper' }}>
          <CtSeg tone={running ? 'accent' : 'plain'} sx={running || failed ? undefined : { bgcolor: 'transparent' }}>
            <MdiIcon path={running ? mdiSwapVerticalBold : mdiSwapVertical} />
            {!running && !failed && '전송'}
          </CtSeg>
          {running > 0 && (
            <CtSeg tone="accent" data-transfer-running={running}>
              진행 {running}
            </CtSeg>
          )}
          {failed > 0 && (
            <CtSeg tone="error" data-transfer-failed={failed}>
              실패 {failed}
            </CtSeg>
          )}
        </CtGroup>
      </ButtonBase>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <Box data-transfer-list="" sx={{ width: 'min(360px, calc(100vw - 32px))', maxHeight: '50vh', overflow: 'auto', py: 1, pl: 1.5 }}>
          <Box sx={{ pb: 0.5, fontSize: 12, fontWeight: 500, opacity: 0.7 }}>전송</Box>
          {list.map((t) => (
            <TransferRow key={t.id} t={t} showDest />
          ))}
        </Box>
      </Popover>
    </>
  )
}

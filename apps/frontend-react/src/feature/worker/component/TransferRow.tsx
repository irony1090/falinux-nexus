import { Box, LinearProgress } from '@mui/material'
import { mdiClose } from '@mdi/js'
import { CtGroup, CtSeg, type CtTone } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import type { TransferInfo, TransferState } from '@/feature/worker/api/transfer.api'
import { abort } from '@/feature/worker/store/transfers'
import { KIND_ICON, transferDest, transferLabel, transferPercent, transferSize } from '../util/transferText'

// 전송 한 줄 — 장비 카드 아래 진행 줄·아래 줄 전송 목록(받을 곳까지) 공용(Vue TransferRow.vue).
// 상태 묶음은 부모 오른쪽 벽에 붙음(찰떡) -> 부모는 오른쪽 패딩 0
const TONE: Record<TransferState, CtTone> = { running: 'accent', done: 'success', failed: 'error', aborted: 'plain' }

export function TransferRow({ t, showDest }: { t: TransferInfo; showDest?: boolean }) {
  const running = t.state === 'running'
  const pct = transferPercent(t)
  return (
    <Box data-transfer-row="" data-transfer-state={t.state} sx={{ py: '3px', fontSize: 12, opacity: t.state === 'aborted' ? 0.6 : 1 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: '14px minmax(0, 1fr) auto auto', alignItems: 'center', columnGap: '6px' }}>
        <MdiIcon path={KIND_ICON[t.kind]} size={13} sx={{ opacity: 0.6 }} />
        <Box component="span" title={t.fromPath ?? `${t.dir} / ${t.name}`} sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {t.name}
        </Box>
        <Box component="span" sx={(th) => ({ fontFamily: th.mono, fontSize: 11, opacity: 0.6 })}>
          {transferSize(t)}
        </Box>
        <CtGroup edge="r" size="sm" sx={{ height: 20 }}>
          <CtSeg tone={TONE[t.state]} title={t.reason}>
            {transferLabel(t)}
            {running && pct !== undefined ? ` ${pct}%` : ''}
          </CtSeg>
          {running && (
            <CtSeg tone="accent" data-act="abort" title="중단" aria-label="전송 중단" onClick={() => void abort(t.id)}>
              <MdiIcon path={mdiClose} size={13} />
            </CtSeg>
          )}
        </CtGroup>
      </Box>
      {showDest && (
        <Box title={transferDest(t)} sx={{ pl: '20px', pr: 1.5, fontSize: 11, opacity: 0.55, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {transferDest(t)}
        </Box>
      )}
      {running && <LinearProgress variant={pct === undefined ? 'indeterminate' : 'determinate'} value={pct} sx={{ height: 2, mt: '2px' }} />}
    </Box>
  )
}

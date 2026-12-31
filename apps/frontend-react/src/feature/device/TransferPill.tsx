import { Box, ButtonBase, Popover } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiSwapVertical, mdiSwapVerticalBold } from '@mdi/js'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { MdiIcon } from '@/components/MdiIcon'
import { transferList, transfersStore } from '@/feature/worker/store/transfers'
import { TransferRow } from '@/feature/worker/component/TransferRow'
import { transferCounts } from '@/feature/worker/util/transferText'

// 계정 알약 안 맨 왼쪽 칸(F4-Q5(전송 목록 자리), TP1: 따로 떠 있으면 가운데 카메라 알약을 덮음): 전송이 있을 때만(끝난 것은 서버 목록에 5분), 누르면 전체 목록.
// 폭을 아끼려고 글자 없이 아이콘 + 수(진행 = accent, 실패 = 빨강). 칸 모양은 부모 알약이 자르고 뒤 칸과의 선은 여기서 그림(칸이 없으면 선도 없게)
// float = 폰 폭: 계정 알약과 가운데 알약 사이가 5~31px뿐이라 칸을 못 넣음 -> 계정 알약 바로 위에 따로(그 자리의 축소 지도는 폰 폭에 없음)
export function TransferPill({ float = false }: { float?: boolean }) {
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
        aria-label={['전송 목록', running && `진행 ${running}`, failed && `실패 ${failed}`].filter(Boolean).join(', ')}
        onClick={(e) => setAnchor(e.currentTarget.closest<HTMLElement>('[data-corner-pill]') ?? e.currentTarget)}
        sx={(t) => {
          const c = running ? t.palette.primary.main : failed ? t.palette.error.main : undefined
          return { gap: 0.5, pl: 1.75, pr: 1.25, fontSize: 12, fontWeight: 600, ...(c ? { color: c, bgcolor: alpha(c, 0.13), '&:hover': { bgcolor: alpha(c, 0.2) } } : { '&:hover': { bgcolor: 'action.hover' } }),
            ...(float && { height: 34, mr: 1, mb: 0.75, px: 1.5, borderRadius: '10px', border: 1, borderColor: t.palette.divider, bgcolor: 'background.paper', '&:hover': { bgcolor: 'background.paper' } }) }
        }}
      >
        <MdiIcon path={running ? mdiSwapVerticalBold : mdiSwapVertical} />
        {running > 0 && (
          <Box component="span" data-transfer-running={running}>
            {running}
          </Box>
        )}
        {failed > 0 && (
          <Box component="span" data-transfer-failed={failed} sx={{ color: 'error.main' }}>
            {failed}
          </Box>
        )}
      </ButtonBase>
      {!float && <Box aria-hidden sx={{ flex: 'none', width: '1px', bgcolor: 'divider' }} />}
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

import { Box, Dialog, DialogContent, DialogTitle, Typography } from '@mui/material'
import { mdiAlertCircleOutline, mdiAlertOutline, mdiInformationOutline } from '@mdi/js'
import { answerDialog, dialogStore } from '@/common/dialog/dialog'
import { useStore } from '@/common/util/useStore'
import { CtActions, CtSeg } from './Chaltteok'
import { MdiIcon } from './MdiIcon'

const ICON = { info: mdiInformationOutline, warning: mdiAlertOutline, error: mdiAlertCircleOutline } as const

// 공용 알림·확인 창 하나(앱 바깥틀에 한 번). 버튼 = 창 아래 끝 블록(찰떡)
export function AppDialog() {
  const d = useStore(dialogStore)
  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation() // 탁자 단축키로 새지 않게
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    const b = d?.buttons.find((x) => x.enter)
    if (!b) return
    e.preventDefault()
    answerDialog(b.key)
  }
  return (
    <Dialog
      open={!!d}
      onClose={() => answerDialog(null)}
      onKeyDown={onKey}
      maxWidth="xs"
      fullWidth
      data-app-dialog=""
      slotProps={{ paper: { sx: { overflow: 'hidden' } } }}
    >
      {d && (
        <>
          <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: 16, pb: 1 }}>
            <Box component="span" sx={{ color: `${d.tone}.main`, display: 'flex' }}>
              <MdiIcon path={ICON[d.tone]} size={20} />
            </Box>
            {d.title ?? (d.tone === 'error' ? '오류' : d.tone === 'warning' ? '확인' : '알림')}
          </DialogTitle>
          <DialogContent sx={{ pb: 0 }}>
            {d.lines.map((l, i) => (
              <Typography key={i} sx={{ fontSize: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', '& + &': { mt: 0.75 } }}>
                {l}
              </Typography>
            ))}
          </DialogContent>
          <CtActions>
            {d.buttons.map((b) => (
              <CtSeg key={b.key} big tone={b.tone ?? 'plain'} data-dialog-btn={b.key} onClick={() => answerDialog(b.key)}>
                {b.text}
              </CtSeg>
            ))}
          </CtActions>
        </>
      )}
    </Dialog>
  )
}

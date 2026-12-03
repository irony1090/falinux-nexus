import { Box, ButtonBase, Dialog, DialogTitle, Typography } from '@mui/material'
import { mdiServer } from '@mdi/js'
import { MdiIcon } from '@/components/MdiIcon'
import { CtActions, CtSeg } from '@/components/Chaltteok'
import { useStore } from '@/common/util/useStore'
import { osName } from '@/feature/worker/util/workerOs'
import { answerPick, pickStore } from '../cardActs'

// 실행 대상 인스턴스가 여럿일 때 하나 고르기(1개면 이 창 없이 바로). 끊긴 인스턴스는 흐리게만 — Vue WorkerPickDialog(RS5(표시 위치) ①)
const instText = (subKey: string, label?: string) => (label ? `${label} (#${subKey})` : `#${subKey}`)

export function InstancePick() {
  const p = useStore(pickStore)
  return (
    <Dialog open={!!p} onClose={() => answerPick(null)} maxWidth="xs" fullWidth data-instance-pick="" onKeyDown={(e) => e.stopPropagation()} slotProps={{ paper: { sx: { overflow: 'hidden' } } }}>
      {p && (
        <>
          <DialogTitle sx={{ fontSize: 16, pb: 0.5 }}>{p.title}</DialogTitle>
          <Typography sx={{ px: 3, pb: 1, fontSize: 12, color: 'text.secondary' }}>
            장비 {p.workers[0]?.mainKey} · 접속 {p.workers.length} / 명부 {p.workers.length + p.offline.length}
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column' }}>
            {p.workers.map((w) => (
              <ButtonBase key={w.instanceKey} data-instance={w.instanceKey} onClick={() => answerPick(w.instanceKey)} sx={{ justifyContent: 'flex-start', gap: 1.5, px: 3, py: 1, '&:hover': { bgcolor: 'action.hover' } }}>
                <MdiIcon path={mdiServer} size={18} />
                <Box sx={{ textAlign: 'left', fontSize: 14 }}>
                  {instText(w.subKey, w.label)}
                  <Box component="span" sx={{ ml: 1, fontSize: 12, color: 'text.secondary' }}>
                    {osName(w.os)}
                  </Box>
                </Box>
              </ButtonBase>
            ))}
            {p.offline.map((i) => (
              <Box key={i.instanceKey} sx={{ display: 'flex', gap: 1.5, px: 3, py: 1, fontSize: 14, opacity: 0.45 }} title="접속 끊김">
                <MdiIcon path={mdiServer} size={18} />
                {instText(i.subKey, i.label)} · 끊김
              </Box>
            ))}
          </Box>
          <CtActions>
            <CtSeg big onClick={() => answerPick(null)}>
              취소
            </CtSeg>
          </CtActions>
        </>
      )}
    </Dialog>
  )
}

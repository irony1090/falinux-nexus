import { Box, ButtonBase, Dialog, DialogContent, DialogTitle, TextField, Typography } from '@mui/material'
import { mdiChevronDown, mdiChevronRight } from '@mdi/js'
import { useState, type FormEvent } from 'react'
import { CtActions, CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { useWorkerRoster } from '@/feature/worker/store/roster'
import { osName } from '@/feature/worker/util/workerOs'
import { agoText } from '../util/text'
import { Dot } from './Dot'

// 폴더의 장비(main_key) 지정(Vue NodeDeviceDialog): 직접 입력 + 명부에서 고르기 + 비우기. 서버는 폴더 주인이 등록한 장비만 받음
export function DeviceDialog({ name, initial, onSubmit, onClose }: { name: string; initial: string; onSubmit(deviceKey: string | null): Promise<unknown>; onClose(): void }) {
  const { devices } = useWorkerRoster()
  const [key, setKey] = useState(initial)
  const [open, setOpen] = useState<Record<string, boolean>>(initial ? { [initial]: true } : {})
  const [busy, setBusy] = useState(false)
  const trimmed = key.trim()
  const list = [...devices.values()].sort((a, b) => a.mainKey.localeCompare(b.mainKey))
  const dev = devices.get(trimmed)
  const status = !trimmed
    ? '지정 안 함 — 상위 폴더의 장비를 따릅니다'
    : !dev
      ? '명부에 없는 장비 — 폴더 주인이 등록한 장비만 지정할 수 있습니다'
      : dev.online
        ? `접속 중인 인스턴스 ${dev.online}개 / 명부 ${dev.instances.length}개`
        : `접속 중인 worker 없음 / 명부 ${dev.instances.length}개`

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    await onSubmit(trimmed || null)
    setBusy(false)
  }

  return (
    <Dialog
      open
      onClose={busy ? undefined : onClose}
      onKeyDown={(e) => e.stopPropagation()}
      maxWidth="xs"
      fullWidth
      data-dialog="device"
      slotProps={{ paper: { sx: { overflow: 'hidden' } } }}
    >
      <Box component="form" onSubmit={submit} noValidate sx={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <DialogTitle sx={{ fontSize: 16, pb: 1, overflowWrap: 'anywhere' }}>{`장비 지정: ${name}`}</DialogTitle>
        <DialogContent sx={{ pb: 0, pr: 0 }}>
          <Box sx={{ pr: 3 }}>
            <TextField label="장비 키 (main_key)" size="small" fullWidth autoFocus margin="dense" autoComplete="off" value={key} disabled={busy} helperText={status} onChange={(e) => setKey(e.target.value)} />
          </Box>
          <Typography sx={{ mt: 2, mb: 0.5, fontSize: 12, color: 'text.secondary' }}>알려진 장비 (명부)</Typography>
          {!list.length && <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>없음 — 접속한 worker가 아직 없습니다</Typography>}
          <Box sx={{ maxHeight: 240, overflowY: 'auto' }}>
            {list.map((d) => (
              <Box key={d.mainKey} data-device={d.mainKey}>
                <Box sx={(t) => ({ display: 'flex', alignItems: 'center', gap: 0.5, minHeight: 36, pl: 0.75, borderRadius: '6px 0 0 6px', bgcolor: d.mainKey === trimmed ? `color-mix(in srgb, ${t.palette.primary.main} 8%, transparent)` : undefined })}>
                  <ButtonBase
                    title="이 장비로 지정"
                    onClick={() => setKey(d.mainKey)}
                    sx={(t) => ({ flex: 1, minWidth: 0, justifyContent: 'flex-start', gap: 1, alignSelf: 'stretch', fontFamily: t.mono, fontSize: 13, '&:hover': { color: 'primary.main' } })}
                  >
                    <Dot on={d.online > 0} />
                    <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {d.mainKey}
                    </Box>
                  </ButtonBase>
                  <CtGroup edge="r">
                    <CtSeg tone={d.online > 0 ? 'success' : 'txt'}>{`접속 ${d.online} / ${d.instances.length}`}</CtSeg>
                    <CtSeg aria-label={open[d.mainKey] ? '접기' : '인스턴스 펼치기'} onClick={() => setOpen((o) => ({ ...o, [d.mainKey]: !o[d.mainKey] }))}>
                      <MdiIcon path={open[d.mainKey] ? mdiChevronDown : mdiChevronRight} />
                    </CtSeg>
                  </CtGroup>
                </Box>
                {open[d.mainKey] &&
                  d.instances.map((i) => (
                    <Box key={i.subKey} sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 30, pl: 3, pr: 2, fontSize: 12 }}>
                      <Dot on={i.online} />
                      <Box component="span" title={`OS: ${osName(i.os)}`} sx={(t) => ({ fontFamily: t.mono, fontWeight: 600 })}>
                        {osName(i.os).charAt(0).toUpperCase()}
                      </Box>
                      {i.label && <Box component="span" sx={{ maxWidth: '45%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>{i.label}</Box>}
                      <Box component="span" sx={(t) => ({ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: t.mono, opacity: i.online ? 1 : 0.7 })}>
                        {`#${i.subKey}`}
                      </Box>
                      <Box component="span" sx={{ whiteSpace: 'nowrap', color: i.online ? 'success.main' : 'text.secondary' }}>
                        {i.online ? '접속 중' : agoText(i.lastSeen)}
                      </Box>
                    </Box>
                  ))}
              </Box>
            ))}
          </Box>
        </DialogContent>
        <CtActions>
          <CtSeg big data-dialog-btn="clear" disabled={busy || !key} title="입력칸을 비움 — 확인하면 상위 폴더의 장비를 따름" onClick={() => setKey('')}>
            비우기
          </CtSeg>
          <CtSeg big data-dialog-btn="cancel" disabled={busy} onClick={onClose}>
            취소
          </CtSeg>
          <CtSeg big tone="primary" type="submit" data-dialog-btn="ok" disabled={busy}>
            확인
          </CtSeg>
        </CtActions>
      </Box>
    </Dialog>
  )
}

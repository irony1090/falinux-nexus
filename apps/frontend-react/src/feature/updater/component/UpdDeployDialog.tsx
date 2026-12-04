import { Box, Checkbox, Dialog, DialogTitle, Typography } from '@mui/material'
import { useEffect, useState } from 'react'
import { CtActions, CtSeg } from '@/components/Chaltteok'
import { deployBuild, refName, useUpdDevice, type Ref, type Updater } from '../api/updater.api'
import { useUpdRun } from '../hook/useUpdActions'
import { runKey } from '../util/updKey'
import { ErrorLine, Hint, Row, RowText, Tag } from './parts'

const free = (i: Updater) => i.online && !i.running && !i.deploying
export const instState = (i: Updater) => (!i.online ? '오프라인' : i.deploying ? `배포 중 #${i.deploying}` : i.running ? `단계 실행 중 #${i.running}` : '대기')
const sub = (i: Updater) => [i.subKey, i.os && `${i.os}/${i.arch}`, `설치본 ${i.installedVersion || '없음'}`, i.installDir || '경로 없음'].filter(Boolean).join(' · ')

// 배포 대상 고르기(REF-update-p3.md "합의한 해석") — 같은 메인키 인스턴스, 기본 = 붙어 있고 한가한 것 전부.
// 배포가 시작된 인스턴스마다 Run · Log 카드를 빌드 카드 옆에 연다(onStarted). 열 때마다 새로 마운트
export function UpdDeployDialog({ bundle, onStarted, onClose }: { bundle: Ref; onStarted(key: string): void; onClose(): void }) {
  const { busy, message, run } = useUpdRun()
  const q = useUpdDevice(bundle.owner)
  const instances = q.data?.instances ?? []
  const [picked, setPicked] = useState<Record<string, boolean>>()
  const [errors, setErrors] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!picked && q.data) setPicked(Object.fromEntries(q.data.instances.map((i) => [i.subKey, free(i)])))
  }, [picked, q.data])
  const chosen = instances.filter((i) => free(i) && picked?.[i.subKey]).map((i) => i.subKey)

  const go = () =>
    void run(() => deployBuild(bundle, chosen), (res) => {
      for (const it of res.items) if (it.deployId && !it.error) onStarted(runKey(it.deployId))
      const failed = Object.fromEntries(res.items.filter((it) => it.error).map((it) => [it.subKey, it.error!]))
      setErrors(failed)
      if (!Object.keys(failed).length) onClose()
    })

  return (
    <Dialog
      open
      onClose={onClose}
      onKeyDown={(e) => e.stopPropagation()}
      maxWidth="xs"
      fullWidth
      data-dialog="deploy"
      slotProps={{ paper: { sx: { overflow: 'hidden' } } }}
    >
      <DialogTitle sx={{ fontSize: 16, pb: 1, overflowWrap: 'anywhere' }}>배포 · {refName(bundle)}</DialogTitle>
      <Box sx={(t) => ({ maxHeight: '50vh', overflowY: 'auto', borderTop: `1px solid ${t.palette.divider}` })}>
        {instances.map((i) => (
          <Row
            key={i.subKey}
            data-row={i.subKey}
            sx={{ pl: 1, opacity: free(i) ? 1 : 0.6 }}
            onClick={free(i) && !busy ? () => setPicked((p) => ({ ...p, [i.subKey]: !p?.[i.subKey] })) : undefined}
          >
            <Checkbox
              size="small"
              checked={!!picked?.[i.subKey]}
              disabled={!free(i) || busy}
              slotProps={{ input: { 'aria-label': `${i.label || i.subKey} 고르기` } }}
              sx={{ p: 0.5 }}
            />
            <RowText main={i.label || i.subKey} sub={sub(i)}>
              {errors[i.subKey] && <Box component="span" sx={{ fontSize: 12, color: 'error.main' }}>{errors[i.subKey]}</Box>}
            </RowText>
            <Tag wall tone={free(i) ? 'success' : 'dim'}>{instState(i)}</Tag>
          </Row>
        ))}
        {!!q.data && !instances.length && <Hint>이 장비에 붙은 updater가 없습니다</Hint>}
      </Box>
      <Typography sx={{ px: 2, pt: 1.25, fontSize: 12, color: 'text.secondary' }}>
        같은 메인키 인스턴스는 같은 파일과 steps.json을 받습니다. 성공 판정은 한 대라도 끝까지 성공하면 됩니다.
      </Typography>
      {message && <ErrorLine sx={{ mx: 2, mt: 1 }}>{message}</ErrorLine>}
      <CtActions>
        <CtSeg big data-dialog-btn="cancel" onClick={onClose}>
          {Object.keys(errors).length ? '닫기' : '취소'}
        </CtSeg>
        <CtSeg big tone="primary" data-dialog-btn="ok" disabled={busy || !chosen.length} onClick={go}>
          배포 {chosen.length}대
        </CtSeg>
      </CtActions>
    </Dialog>
  )
}

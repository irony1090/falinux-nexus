import { Box, Dialog, DialogContent, DialogTitle, LinearProgress, Typography } from '@mui/material'
import { useCallback, useEffect, useState } from 'react'
import type { CatchErrorResponse } from '@/common/api/api.util'
import { CtActions, CtGroup, CtSeg } from '@/components/Chaltteok'
import type { Card } from '@/feature/desk/api/desk.api'
import { adoptProcess } from '@/feature/desk/cardActs'
import { killUnregistered, listUnregistered, type UnregisteredProcess } from '@/feature/worker/api/worker.api'

// 미등록 process(Vue UnregisteredDialog.vue, REF-supervisor-move.md 주소-5(화면)): 이 서버에 기록이 없는데 장비에서 살아 있는 process.
// 자동으로 끄지 않고 여기서 끄거나, 실행(EXEC)은 가져와 터미널 카드로. 목록은 열 때·끈 뒤에 다시 읽음. 연 폴더 주인만

const RELOAD_AFTER_KILL_MS = 800 // 끈 뒤 worker가 끝남을 알릴 때까지

const startedText = (s: number) => (s ? new Date(s * 1000).toLocaleString() : '시작 시각 모름')
// 둘째 줄 = 이름이 있으면 실제 명령도, 그다음 폴더·pid·시작 시각
const subText = (p: UnregisteredProcess) => [p.label ? p.cmd : '', p.cwd, `pid ${p.pid || '-'}`, startedText(p.startedAt)].filter(Boolean).join(' · ')

const errText = (e: unknown, fallback: string) => {
  const err = e as CatchErrorResponse
  const msg = err?.message || fallback
  return err?.status === 403 || err?.status === 404 ? `연 폴더의 주인만 볼 수 있습니다 (${msg})` : msg
}

// 창은 열 때마다 새로 마운트(부른 쪽이 조건부로 그림)
export function UnregisteredDialog({ card, onClose }: { card: Card; onClose(): void }) {
  const [list, setList] = useState<UnregisteredProcess[]>()
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState<string>()
  const [message, setMessage] = useState<string>()
  const instance = card.instance ?? ''
  const folderId = card.nodeId

  const load = useCallback(async () => {
    if (!instance || folderId === null) return
    setLoading(true)
    try {
      setList(await listUnregistered(instance, folderId))
    } catch (e) {
      setMessage(errText(e, '목록을 못 읽었습니다'))
    } finally {
      setLoading(false)
    }
  }, [instance, folderId])
  useEffect(() => void load(), [load])

  const kill = async (p: UnregisteredProcess, force: boolean) => {
    if (folderId === null) return
    setBusy(p.uid)
    setMessage(undefined)
    try {
      await killUnregistered(instance, folderId, p.uid, force)
      await new Promise((r) => setTimeout(r, RELOAD_AFTER_KILL_MS))
      await load()
    } catch (e) {
      setMessage(errText(e, '끄기에 실패했습니다'))
    } finally {
      setBusy(undefined)
    }
  }

  // 가져오면 장비 카드 옆에 터미널 카드가 뜨므로 창은 닫음. 실패 알림은 adoptProcess가 띄움
  const adopt = async (p: UnregisteredProcess) => {
    setBusy(p.uid)
    setMessage(undefined)
    const ok = await adoptProcess(card, p.uid)
    setBusy(undefined)
    if (ok) onClose()
    else void load()
  }

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth data-dialog="unregistered" onKeyDown={(e) => e.stopPropagation()} slotProps={{ paper: { sx: { overflow: 'hidden' } } }}>
      <DialogTitle sx={{ fontSize: 16, pb: 0.5 }}>미등록 process</DialogTitle>
      <Box sx={{ height: 2 }}>{loading && <LinearProgress sx={{ height: 2 }} />}</Box>
      {/* 오른쪽 패딩 0 = 행 끝 묶음이 창 벽에 붙음(찰떡) */}
      <DialogContent sx={{ pr: 0, pt: 1, pb: 0 }}>
        <Box sx={{ pr: 3 }}>
          <Typography sx={(t) => ({ fontSize: 13, opacity: 0.7, fontFamily: t.mono, mb: 0.5 })}>{instance}</Typography>
          <Typography sx={{ fontSize: 13, opacity: 0.7, mb: 1 }}>
            이 서버에 기록이 없는 process입니다. 가져오면 내 터미널 카드가 되고, 다른 서버(supervisor)로 돌아가면 그쪽 기록으로 이어집니다
          </Typography>
          {list && !list.length && <Typography sx={{ fontSize: 13, opacity: 0.7, mb: 1 }}>미등록 process가 없습니다</Typography>}
        </Box>
        {list?.map((p) => (
          <Box key={p.uid} data-unreg-uid={p.uid} sx={(t) => ({ display: 'flex', alignItems: 'center', gap: 1, minHeight: 44, py: 0.5, borderTop: `1px solid ${t.palette.divider}` })}>
            <Box sx={(t) => ({ flex: 1, minWidth: 0, fontFamily: t.mono, '& > *': { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } })}>
              <Box sx={{ fontSize: 13 }} title={p.label || p.cmd}>
                <Box component="span" sx={{ fontSize: 11, px: '6px', mr: '4px', borderRadius: '999px', bgcolor: 'action.hover' }}>
                  {p.kind === 'EDIT' ? '편집' : '실행'}
                </Box>
                {p.label || p.cmd || '(명령 모름)'}
              </Box>
              <Box sx={{ fontSize: 11, opacity: 0.7 }} title={subText(p)}>
                {subText(p)}
              </Box>
            </Box>
            {/* 편집은 결과를 저장할 곳이 없어 가져오기 없음 */}
            <CtGroup edge="r">
              {p.kind !== 'EDIT' && (
                <CtSeg tone="accent" data-act="adopt" title="내 터미널 카드로 가져오기" disabled={!!busy} onClick={() => void adopt(p)}>
                  가져오기
                </CtSeg>
              )}
              <CtSeg tone="error" data-act="kill" disabled={!!busy} onClick={() => void kill(p, false)}>
                끄기
              </CtSeg>
              <CtSeg tone="txt" data-act="force" title="응답 없을 때 강제 종료" disabled={!!busy} onClick={() => void kill(p, true)}>
                강제
              </CtSeg>
            </CtGroup>
          </Box>
        ))}
        {message && (
          <Typography data-unreg-error="" sx={{ fontSize: 13, color: 'error.main', pr: 3, py: 1 }}>
            {message}
          </Typography>
        )}
      </DialogContent>
      <CtActions>
        <CtSeg big data-act="reload" disabled={loading} onClick={() => (setMessage(undefined), void load())}>
          새로 고침
        </CtSeg>
        <CtSeg big tone="primary" data-act="close-dialog" onClick={onClose}>
          닫기
        </CtSeg>
      </CtActions>
    </Dialog>
  )
}

import { Box, ButtonBase, Checkbox, Dialog, DialogContent, DialogTitle, MenuItem, TextField, Typography } from '@mui/material'
import { useEffect, useState, type FormEvent } from 'react'
import { CtActions, CtGroup, CtSeg } from '@/components/Chaltteok'
import { Dot } from '@/feature/folder/component/Dot'
import { instanceAddrs, moveDevices, type DeviceMoveResult, type DeviceResponse } from '../api/device.api'
import { invalidateMember } from '../api/queries'
import { instanceText } from '../util/member.util'
import { splitWsAddr } from '../util/wsAddr'
import { Tag } from './parts'

// 열린 장비 카드의 supervisor 주소 일괄 변경(옛 Vue DeviceMoveDialog.vue): instance를 골라 보냄. 1개 = 저장된 주소 순위 / 여럿 = 바뀔 이름 — REF-device-move.md
// 열 때마다 새로 마운트(기본 선택 = 접속 중 전부)

// what = 대상이 된 카드 이름(관리 탁자 = 열린 장비 카드, 모아 보기 탭 = 열린 장비 상세·장비 디렉토리 카드)
export function DeviceMoveDialog({ admin, devices, onClose, what = '열린 장비 카드' }: { admin: boolean; devices: DeviceResponse[]; onClose(): void; what?: string }) {
  const rows = devices.flatMap((d) => d.instances.map((i) => ({ ...i, text: instanceText(i.subKey, i.label) })))
  const [picked, setPicked] = useState<string[]>(() => rows.filter((r) => r.online).map((r) => r.instanceKey))
  const [scheme, setScheme] = useState<'ws' | 'wss'>('ws')
  const [host, setHost] = useState('')
  const [now, setNow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()
  const [done, setDone] = useState<string>()
  const [addrs, setAddrs] = useState<string[]>()
  const [results, setResults] = useState<Record<string, DeviceMoveResult>>({})
  const pickedRows = rows.filter((r) => picked.includes(r.instanceKey))
  const one = pickedRows.length === 1 ? pickedRows[0] : undefined

  const toggle = (key: string) => setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]))

  // 하나만 고르면 그 worker의 주소 순위를 읽음
  useEffect(() => {
    setAddrs(undefined)
    if (!one) return
    let stale = false
    instanceAddrs(admin, one.mainKey, one.subKey)
      .then((r) => !stale && setAddrs(r.addrs))
      .catch((err) => !stale && setMessage(err?.message || '주소 목록을 못 읽었습니다'))
    return () => {
      stale = true
    }
  }, [admin, one?.instanceKey])

  // 순위 주소를 누르면 입력칸에만 넣음(저장·옮기기는 버튼으로)
  const pick = (a: string) => {
    const p = splitWsAddr(a)
    if (!p) return
    setScheme(p.scheme)
    setHost(p.host)
    setMessage(undefined)
  }

  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    if (busy || !picked.length) return
    const h = host.trim()
    if (!h) return setMessage('주소(호스트:포트) 입력이 필수입니다')
    setBusy(true)
    setMessage(undefined)
    setDone(undefined)
    moveDevices(admin, picked, `${scheme}://${h}`, now)
      .then(async (r) => {
        const by = Object.fromEntries(r.map((x) => [x.instanceKey, x]))
        setResults(by)
        const failed = r.filter((x) => x.error).length
        setDone(`${r.length - failed}개 ${now ? '옮김' : '저장'}` + (failed ? ` · ${failed}개 실패` : ''))
        if (one && !by[one.instanceKey]?.error) setAddrs(by[one.instanceKey]?.addrs)
        await invalidateMember()
      })
      .catch((err) => setMessage(err?.message || '주소 변경에 실패했습니다'))
      .finally(() => setBusy(false))
  }

  const note = { fontSize: 13, color: 'text.secondary' } as const
  return (
    <Dialog
      open
      onClose={busy ? undefined : onClose}
      onKeyDown={(e) => e.stopPropagation()} // 탁자 단축키로 새지 않게
      maxWidth="xs"
      fullWidth
      data-dialog="device-move"
      slotProps={{ paper: { sx: { overflow: 'hidden' } } }}
    >
      <DialogTitle sx={{ fontSize: 16, pb: 1 }}>supervisor 주소 변경</DialogTitle>
      <DialogContent sx={{ pb: 0, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Typography sx={note}>{what}의 instance 중 고른 것에 보냅니다. 접속 중인 것만 고를 수 있습니다</Typography>
        <Box sx={{ maxHeight: 240, flex: 'none', overflowY: 'auto', border: 1, borderColor: 'divider', borderRadius: '12px' }}>
          {!devices.length && <Typography sx={{ ...note, p: 2, textAlign: 'center' }}>{what}가 없습니다</Typography>}
          {devices.map((d) => (
            <Box key={d.mainKey}>
              <Typography sx={(t) => ({ px: 1.5, py: 0.5, bgcolor: 'action.hover', fontSize: 12, fontWeight: 600, fontFamily: t.mono })}>{d.mainKey}</Typography>
              {!d.instances.length && <Typography sx={{ px: 1.5, py: 1, fontSize: 12, color: 'text.secondary' }}>접속 기록 없음</Typography>}
              {d.instances.map((i) => {
                const r = results[i.instanceKey]
                return (
                  <Box component="label" key={i.instanceKey} data-target={i.instanceKey} sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 40, pl: 0.5, opacity: i.online ? 1 : 0.6, cursor: i.online ? 'pointer' : 'default' }}>
                    <Checkbox size="small" checked={picked.includes(i.instanceKey)} disabled={!i.online || busy} onChange={() => toggle(i.instanceKey)} />
                    <Dot on={i.online} />
                    <Box component="span" sx={{ flex: 1, minWidth: 0, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {instanceText(i.subKey, i.label)}
                    </Box>
                    <Box component="span" sx={{ maxWidth: '50%', display: 'flex', overflow: 'hidden' }}>
                      {r?.error ? <Tag tone="error">{r.error}</Tag> : r ? <Tag tone="success">{r.addrs[0]}</Tag> : !i.online ? <Tag tone="dim">접속 안 됨</Tag> : null}
                    </Box>
                  </Box>
                )
              })}
            </Box>
          ))}
        </Box>
        <Box component="form" onSubmit={submit} noValidate>
          <Box sx={{ display: 'flex', gap: '1px' }}>
            <TextField select size="small" value={scheme} disabled={busy} onChange={(e) => setScheme(e.target.value as 'ws' | 'wss')} sx={{ flex: '0 0 92px' }} slotProps={{ htmlInput: { 'aria-label': '방식' } }}>
              <MenuItem value="ws">ws</MenuItem>
              <MenuItem value="wss">wss</MenuItem>
            </TextField>
            <TextField
              size="small"
              fullWidth
              autoFocus
              autoComplete="off"
              value={host}
              disabled={busy}
              error={!!message}
              placeholder="호스트:포트 (예: example.com:8012)"
              onChange={(e) => {
                setHost(e.target.value)
                setMessage(undefined)
              }}
              slotProps={{ htmlInput: { 'aria-label': '호스트:포트' } }}
            />
          </Box>
          {message && <Typography role="alert" sx={{ mt: 0.5, fontSize: 12, color: 'error.main' }}>{message}</Typography>}
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mr: -3 }}>
          <CtGroup edge="r">
            <CtSeg data-act="move-save" aria-pressed={!now} tone={now ? 'plain' : 'primary'} disabled={busy} onClick={() => setNow(false)}>
              저장만
            </CtSeg>
            <CtSeg data-act="move-now" aria-pressed={now} tone={now ? 'primary' : 'plain'} disabled={busy} onClick={() => setNow(true)}>
              바로 옮기기
            </CtSeg>
          </CtGroup>
        </Box>
        <Typography sx={note}>{now ? '지금 연결을 끊고 새 주소로 붙습니다. 못 붙으면 옛 주소로 돌아옵니다' : '지금 연결은 그대로 두고, 이 supervisor가 끊기면 새 주소부터 시도합니다'}</Typography>
        {one && (
          <Box>
            <Typography sx={{ fontSize: 12, fontWeight: 600, color: 'text.secondary' }}>저장된 주소(순위) · {one.text}</Typography>
            {addrs && (
              <Box component="ol" data-ranks="" sx={(t) => ({ m: 0, pl: 2.75, fontFamily: t.mono, fontSize: 12 })}>
                {addrs.map((a) => (
                  <li key={a}>
                    <ButtonBase title="입력칸에 넣기" disabled={busy} onClick={() => pick(a)} sx={{ font: 'inherit', textAlign: 'left', textDecoration: 'underline', textUnderlineOffset: 2, wordBreak: 'break-all' }}>
                      {a}
                    </ButtonBase>
                  </li>
                ))}
              </Box>
            )}
          </Box>
        )}
        {pickedRows.length > 1 && (
          <Box>
            <Typography sx={{ fontSize: 12, fontWeight: 600, color: 'text.secondary' }}>바뀔 instance {pickedRows.length}개</Typography>
            <Typography sx={(t) => ({ fontFamily: t.mono, fontSize: 12, whiteSpace: 'pre-line' })}>{pickedRows.map((r) => `${r.mainKey} · ${r.text}`).join('\n')}</Typography>
          </Box>
        )}
        {done && <Typography role="status" sx={{ fontSize: 13, color: 'success.main' }}>{done}</Typography>}
      </DialogContent>
      <CtActions>
        <CtSeg big data-dialog-btn="cancel" disabled={busy} onClick={onClose}>
          닫기
        </CtSeg>
        <CtSeg big tone="primary" data-dialog-btn="ok" disabled={busy || !picked.length} onClick={() => submit()}>
          {now ? '옮기기' : '저장'}
        </CtSeg>
      </CtActions>
    </Dialog>
  )
}

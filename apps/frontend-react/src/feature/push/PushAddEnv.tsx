import { Box, ButtonBase, Dialog, DialogContent, DialogTitle, Radio, TextField, Typography } from '@mui/material'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import { alertDialog } from '@/common/dialog/dialog'
import { type CatchErrorResponse } from '@/common/api/api.util'
import { CtActions, CtSeg } from '@/components/Chaltteok'
import { addEnvVar, createEnvPreset, type EnvPreset } from '@/feature/env/env.api'
import { cache, useEnvPresets } from '@/feature/env/env.queries'
import { checkNewVarName, checkVarName } from '@/feature/env/env.util'
import { ErrorLine, Tag } from '@/feature/member/component/parts'
import { cut, errText } from './pushParts'
import { presetNameFor } from './push.util'

// 환경 변수에 넣기 창(시안 ④): 만든 송신 키를 고른 프리셋의 변수 하나로 넣는다. 새 프리셋이면 "알림"(겹치면 "알림 2"…)

const DEFAULT_NAME = 'NEXUS_PUSH_KEY'

// 이름이 겹쳐 409면 다음 번호로 다시(다른 탭이 먼저 만든 경우)
const makePreset = async (taken: readonly string[]): Promise<EnvPreset> => {
  const used = [...taken]
  for (let i = 0; i < 6; i++) {
    const name = presetNameFor(used)
    try {
      return await createEnvPreset(name)
    } catch (e) {
      if ((e as CatchErrorResponse)?.status !== 409) throw e
      used.push(name)
    }
  }
  throw { message: '새 프리셋 이름을 정하지 못했습니다' }
}

export function PushAddEnv({ value, onClose }: { value: string; onClose(): void }) {
  const q = useEnvPresets()
  const presets = useMemo(() => q.data ?? [], [q.data])
  const [name, setName] = useState(DEFAULT_NAME)
  const [pick, setPick] = useState<number | 'new' | null>(null) // null = 아직 안 고름(기본 프리셋 또는 첫 프리셋)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const made = useRef<EnvPreset | null>(null) // 새 프리셋을 만든 뒤 변수 넣기가 실패하면 다시 만들지 않고 그 프리셋에 이어서

  const sel = pick ?? (presets.length ? (presets.find((p) => p.isDefault) ?? presets[0]).id : 'new')
  const target = typeof sel === 'number' ? presets.find((p) => p.id === sel) : undefined
  const newName = presetNameFor(presets.map((p) => p.name))
  const nameErr = target ? checkNewVarName(target, name) : checkVarName(name)
  const blocked = busy || !q.data || !!nameErr

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (blocked) return
    setBusy(true)
    setErr('')
    try {
      const preset = target ?? (made.current ??= await makePreset(presets.map((p) => p.name)))
      await addEnvVar(preset.id, { name, value })
      void cache.reload()
      onClose()
      void alertDialog([`${preset.name} 프리셋에 ${name} 변수를 넣었습니다.`, '이미 연 shell에는 안 들어가고 새로 실행할 때부터 씁니다.'], { tone: 'info', title: '넣었습니다' })
    } catch (e2) {
      setErr(errText(e2, '변수를 넣지 못했습니다'))
      setBusy(false)
    }
  }

  return (
    <Dialog open onClose={busy ? undefined : onClose} onKeyDown={(e) => e.stopPropagation()} maxWidth="xs" fullWidth data-dialog="push-add-env" slotProps={{ paper: { sx: { overflow: 'hidden' } } }}>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <DialogTitle sx={{ fontSize: 16, pb: 1 }}>환경 변수에 넣기</DialogTitle>
        <DialogContent sx={{ pb: 0 }}>
          <Typography sx={{ mb: 1, fontSize: 12, color: 'text.secondary' }}>고른 프리셋에 변수 하나를 만듭니다. 이미 연 shell에는 안 들어가고 새로 실행할 때부터 씁니다.</Typography>
          <TextField
            label="변수 이름"
            size="small"
            fullWidth
            autoFocus
            margin="dense"
            value={name}
            disabled={busy}
            error={!!nameErr}
            helperText={nameErr || ' '}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setName(e.target.value)}
            slotProps={{ htmlInput: { spellCheck: false, autoComplete: 'off', 'data-push-env-name': '' } }}
            sx={(t) => ({ '& .MuiOutlinedInput-root': { borderRadius: '999px' }, '& .MuiInputBase-input': { fontFamily: t.mono, fontSize: 13 } })}
          />
          <Typography sx={{ fontSize: 11, fontWeight: 700, color: 'text.secondary', pb: 0.5 }}>프리셋</Typography>
          <Box role="radiogroup" aria-label="프리셋" sx={{ mx: -3, borderTop: 1, borderColor: 'divider' }}>
            {q.isPending && <Typography sx={{ px: 3, py: 1.25, fontSize: 12, color: 'text.secondary' }}>불러오는 중…</Typography>}
            {q.isError && !q.data && <ErrorLine sx={{ m: 1.5 }}>{errText(q.error, '프리셋을 불러오지 못했습니다')}</ErrorLine>}
            {presets.map((p) => (
              <Choice key={p.id} id={p.id} checked={sel === p.id} disabled={busy} onPick={() => setPick(p.id)} end={p.isDefault ? <Tag tone="primary">기본</Tag> : undefined}>
                {p.name}
              </Choice>
            ))}
            {q.data && (
              <Choice id="new" checked={sel === 'new'} disabled={busy} onPick={() => setPick('new')}>
                새 프리셋 &quot;{made.current?.name ?? newName}&quot; 만들기
              </Choice>
            )}
          </Box>
          {err && <ErrorLine sx={{ mt: 1.25 }}>{err}</ErrorLine>}
        </DialogContent>
        <CtActions>
          <CtSeg big data-dialog-btn="cancel" disabled={busy} onClick={onClose}>
            취소
          </CtSeg>
          <CtSeg big tone="primary" type="submit" data-dialog-btn="ok" disabled={blocked}>
            넣기
          </CtSeg>
        </CtActions>
      </form>
    </Dialog>
  )
}

function Choice({ id, checked, disabled, onPick, end, children }: { id: number | 'new'; checked: boolean; disabled: boolean; onPick(): void; end?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Box sx={(t) => ({ display: 'flex', alignItems: 'center', borderBottom: `1px solid ${t.palette.action.hover}` })}>
      <ButtonBase
        role="radio"
        aria-checked={checked}
        disabled={disabled}
        data-push-env-preset={id}
        onClick={onPick}
        sx={{ flex: 1, minWidth: 0, height: 40, justifyContent: 'flex-start', gap: 1, pl: 2.25, textAlign: 'left' }}
      >
        <Radio size="small" checked={checked} tabIndex={-1} disableRipple sx={{ p: 0.5, pointerEvents: 'none' }} slotProps={{ input: { 'aria-hidden': true } }} />
        <Box component="span" sx={{ ...cut, minWidth: 0, fontSize: 13, fontWeight: 600 }}>
          {children}
        </Box>
      </ButtonBase>
      {end}
    </Box>
  )
}

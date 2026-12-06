import { Dialog, DialogContent, DialogTitle, TextField } from '@mui/material'
import { useState, type FormEvent } from 'react'
import { CtActions, CtSeg } from '@/components/Chaltteok'

// 글자 하나 입력 창 — 프리셋 이름(새로·변경)·변수 값 수정이 같이 씀. 검사는 입력 중 바로(check = 문제 글, 없으면 '')
// onSubmit이 끝나면 닫는 것은 부른 쪽. 실패 알림도 부른 쪽(runOn)
export function EnvTextDialog({ title, label, initial = '', mono, check, onSubmit, onClose }: {
  title: string
  label: string
  initial?: string
  mono?: boolean
  check(v: string): string
  onSubmit(v: string): Promise<unknown>
  onClose(): void
}) {
  const [text, setText] = useState(initial)
  const [busy, setBusy] = useState(false)
  const error = check(text)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (error || busy) return
    setBusy(true)
    await onSubmit(text)
    setBusy(false)
  }
  return (
    <Dialog open onClose={busy ? undefined : onClose} onKeyDown={(e) => e.stopPropagation()} maxWidth="xs" fullWidth data-dialog="env-text" slotProps={{ paper: { sx: { overflow: 'hidden' } } }}>
      <form onSubmit={submit} noValidate>
        <DialogTitle sx={{ fontSize: 16, pb: 1 }}>{title}</DialogTitle>
        <DialogContent sx={{ pb: 0 }}>
          <TextField
            label={label}
            size="small"
            fullWidth
            autoFocus
            margin="dense"
            value={text}
            disabled={busy}
            error={!!error && text !== initial}
            helperText={(text !== initial && error) || ' '}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setText(e.target.value)}
            slotProps={{ htmlInput: { spellCheck: false, autoComplete: 'off', 'data-env-input': '' } }}
            sx={(t) => ({ '& .MuiOutlinedInput-root': { borderRadius: '999px' }, ...(mono && { '& .MuiInputBase-input': { fontFamily: t.mono, fontSize: 13 } }) })}
          />
        </DialogContent>
        <CtActions>
          <CtSeg big data-dialog-btn="cancel" disabled={busy} onClick={onClose}>
            취소
          </CtSeg>
          <CtSeg big tone="primary" type="submit" data-dialog-btn="ok" disabled={busy || !!error}>
            확인
          </CtSeg>
        </CtActions>
      </form>
    </Dialog>
  )
}

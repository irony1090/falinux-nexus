import { Dialog, DialogContent, DialogTitle, TextField } from '@mui/material'
import { useState, type FormEvent } from 'react'
import { CtActions, CtSeg } from '@/components/Chaltteok'

// 노드 이름 입력 — 새 폴더·새 스크립트·이름 변경이 같이 씀(Vue NodeNameDialog). 열 때마다 새로 마운트(초기값 = initial)
// onSubmit이 true를 돌려주면 닫는 것은 부른 쪽. 실패 알림은 부른 쪽(runOn)
export function NameDialog({ title, initial = '', onSubmit, onClose }: { title: string; initial?: string; onSubmit(name: string): Promise<unknown>; onClose(): void }) {
  const [name, setName] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const v = name.trim()
    if (!v) return setError('이름 입력이 필수입니다')
    setBusy(true)
    await onSubmit(v)
    setBusy(false)
  }

  return (
    <Dialog
      open
      onClose={busy ? undefined : onClose}
      onKeyDown={(e) => e.stopPropagation()} // 탁자 단축키로 새지 않게
      maxWidth="xs"
      fullWidth
      data-dialog="name"
      slotProps={{ paper: { sx: { overflow: 'hidden' } } }}
    >
      <form onSubmit={submit} noValidate>
        <DialogTitle sx={{ fontSize: 16, pb: 1 }}>{title}</DialogTitle>
        <DialogContent sx={{ pb: 0 }}>
          <TextField
            label="이름"
            size="small"
            fullWidth
            autoFocus
            margin="dense"
            autoComplete="off"
            value={name}
            disabled={busy}
            error={!!error}
            helperText={error || ' '}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              setName(e.target.value)
              setError('')
            }}
          />
        </DialogContent>
        <CtActions>
          <CtSeg big data-dialog-btn="cancel" disabled={busy} onClick={onClose}>
            취소
          </CtSeg>
          <CtSeg big tone="primary" type="submit" data-dialog-btn="ok" disabled={busy}>
            확인
          </CtSeg>
        </CtActions>
      </form>
    </Dialog>
  )
}

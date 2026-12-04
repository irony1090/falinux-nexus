import { Box, Dialog, DialogContent, DialogTitle, TextField } from '@mui/material'
import { useState, type FormEvent } from 'react'
import { CtActions, CtSeg } from '@/components/Chaltteok'
import { badFileName } from './pathText'

// 새 파일 이름 창(Vue NodeNameDialog + onNewFile). 열 때마다 새로 마운트. onSubmit = 폴더에 붙일 이름
export function NewFileDialog({ win, onClose, onSubmit }: { win: boolean; onClose(): void; onSubmit(name: string): void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const v = name.trim()
    if (!v) return setError('이름 입력이 필수입니다')
    if (badFileName(v, win)) return setError(`파일 이름에 경로를 넣을 수 없습니다: ${v}`)
    onSubmit(v)
  }
  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth data-dialog="new-file" onKeyDown={(e) => e.stopPropagation()} slotProps={{ paper: { sx: { overflow: 'hidden' } } }}>
      <DialogTitle sx={{ fontSize: 16 }}>새 파일</DialogTitle>
      <Box component="form" noValidate onSubmit={submit}>
        <DialogContent sx={{ pt: 1, pb: 0 }}>
          <TextField
            autoFocus
            fullWidth
            size="small"
            label="이름"
            value={name}
            error={!!error}
            helperText={error || ' '}
            onChange={(e) => {
              setName(e.target.value)
              setError('')
            }}
            slotProps={{ htmlInput: { spellCheck: false, autoComplete: 'off' } }}
            sx={{ '& .MuiOutlinedInput-root': { borderRadius: '999px' } }}
          />
        </DialogContent>
        <CtActions>
          <CtSeg big data-act="cancel" onClick={onClose}>
            취소
          </CtSeg>
          <CtSeg big tone="primary" type="submit" data-act="ok">
            확인
          </CtSeg>
        </CtActions>
      </Box>
    </Dialog>
  )
}

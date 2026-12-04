import { Dialog, DialogContent, DialogTitle, MenuItem, TextField, Typography } from '@mui/material'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CtActions, CtSeg } from '@/components/Chaltteok'

// 이름 입력 창(새 장비·새 빌드·새 버전·새 텍스트 파일·권한). 카드가 usePrompt()로 창 하나를 들고 부른다
export type PromptField = { key: string; label: string; placeholder?: string; value?: string; optional?: boolean; hint?: string; pattern?: RegExp; patternMsg?: string; items?: { title: string; value: string }[] }
export type PromptSpec = { title: string; note?: string; ok: string; fields: PromptField[] }
export type PromptValues = Record<string, string>
export type Prompt = (spec: PromptSpec) => Promise<PromptValues | null>

type Open = { id: number; spec: PromptSpec; resolve(v: PromptValues | null): void }

export function usePrompt(): [ReactNode, Prompt] {
  const [open, setOpen] = useState<Open | null>(null)
  const cur = useRef<Open | null>(null)
  const seq = useRef(0)
  const close = useCallback((v: PromptValues | null) => {
    const c = cur.current
    cur.current = null
    setOpen(null)
    c?.resolve(v)
  }, [])
  const prompt = useCallback<Prompt>((spec) => {
    cur.current?.resolve(null)
    return new Promise((resolve) => {
      const next = { id: ++seq.current, spec, resolve }
      cur.current = next
      setOpen(next)
    })
  }, [])
  // 카드가 닫히면 창도 취소
  useEffect(() => () => cur.current?.resolve(null), [])
  return [open ? <PromptDialog key={open.id} spec={open.spec} onDone={close} /> : null, prompt]
}

function PromptDialog({ spec, onDone }: { spec: PromptSpec; onDone(v: PromptValues | null): void }) {
  const [values, setValues] = useState<PromptValues>(() => Object.fromEntries(spec.fields.map((f) => [f.key, f.value ?? ''])))
  const bad = (f: PromptField) => {
    const v = (values[f.key] ?? '').trim()
    return !!v && !!f.pattern && !f.pattern.test(v)
  }
  const ready = spec.fields.every((f) => f.items || ((f.optional || (values[f.key] ?? '').trim()) && !bad(f)))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (ready) onDone(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()])))
  }
  return (
    <Dialog
      open
      onClose={() => onDone(null)}
      onKeyDown={(e) => e.stopPropagation()} // 탁자 단축키로 새지 않게
      maxWidth="xs"
      fullWidth
      data-dialog="upd-prompt"
      slotProps={{ paper: { sx: { overflow: 'hidden' } } }}
    >
      <form onSubmit={submit} noValidate>
        <DialogTitle sx={{ fontSize: 16, pb: 1, overflowWrap: 'anywhere' }}>{spec.title}</DialogTitle>
        <DialogContent sx={{ pb: 0 }}>
          {spec.fields.map((f, i) => (
            <TextField
              key={f.key}
              name={f.key}
              label={f.label}
              size="small"
              fullWidth
              margin="dense"
              autoComplete="off"
              autoFocus={i === 0 && !f.items}
              select={!!f.items}
              placeholder={f.placeholder}
              value={values[f.key] ?? ''}
              error={bad(f)}
              helperText={bad(f) ? (f.patternMsg ?? '쓸 수 없는 글자가 있습니다') : f.hint}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              slotProps={{
                inputLabel: f.items || f.placeholder ? { shrink: true } : undefined,
                select: f.items ? { displayEmpty: true } : undefined,
                htmlInput: { spellCheck: false },
              }}
            >
              {f.items?.map((o) => (
                <MenuItem key={o.value} value={o.value} sx={{ fontSize: 14 }}>
                  {o.title}
                </MenuItem>
              ))}
            </TextField>
          ))}
          {spec.note && <Typography sx={{ mt: 1, fontSize: 12, color: 'text.secondary' }}>{spec.note}</Typography>}
        </DialogContent>
        <CtActions>
          <CtSeg big data-dialog-btn="cancel" onClick={() => onDone(null)}>
            취소
          </CtSeg>
          <CtSeg big tone="primary" type="submit" data-dialog-btn="ok" disabled={!ready}>
            {spec.ok}
          </CtSeg>
        </CtActions>
      </form>
    </Dialog>
  )
}

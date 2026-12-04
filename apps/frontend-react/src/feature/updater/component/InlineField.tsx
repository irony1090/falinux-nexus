import { TextField } from '@mui/material'
import { useState } from 'react'

// 카드 안에서 바로 고치는 한 줄 칸(메모·설명) — Enter·포커스 이동 때 저장, Esc = 되돌림. 오른쪽 벽에 붙음(벽 쪽 선 없음)
export function InlineField({ label, value, placeholder, maxLength, disabled, onSave }: { label: string; value: string; placeholder: string; maxLength: number; disabled?: boolean; onSave(v: string): Promise<unknown> }) {
  const [draft, setDraft] = useState<string>()
  // 저장에 성공할 때까지 고친 글을 남겨 둔다(실패하면 다시 시도할 수 있게)
  const save = async () => {
    if (draft === undefined) return
    const v = draft.trim()
    if (v === value) return setDraft(undefined)
    if ((await onSave(v)) !== undefined) setDraft(undefined)
  }
  return (
    <TextField
      size="small"
      fullWidth
      value={draft ?? value}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void save()}
      onKeyDown={(e) => {
        e.stopPropagation() // 탁자 단축키로 새지 않게
        const el = e.target as HTMLInputElement
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) el.blur()
        else if (e.key === 'Escape') setDraft(undefined)
      }}
      slotProps={{
        input: { readOnly: disabled, sx: { borderRadius: '999px 0 0 999px', fontSize: 13, '& fieldset': { borderRightWidth: '0 !important' } } },
        htmlInput: { maxLength, 'aria-label': label },
      }}
    />
  )
}

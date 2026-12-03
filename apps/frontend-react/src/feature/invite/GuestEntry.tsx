import { Box, TextField } from '@mui/material'
import { useState, type FormEvent } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { GUEST_NAME_MAX } from './inviteText'
import { InviteText } from './InviteCard'

// "손님으로 보기" 칸: 이름 입력칸 + 붙은 버튼(찰떡). Enter = 들어가기
export function GuestEntry({ busy, onEnter, onType }: { busy: boolean; onEnter: (name: string) => void; onType: () => void }) {
  const [name, setName] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (name.trim()) onEnter(name.trim())
  }
  return (
    <Box component="form" noValidate onSubmit={submit} sx={{ mt: 1.75 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, mb: 1, fontSize: 12, color: 'text.secondary', '&::before, &::after': { content: '""', flex: 1, height: '1px', bgcolor: 'divider' } }}>
        손님으로 보기
      </Box>
      <Box sx={{ display: 'flex' }}>
        <TextField
          size="small"
          placeholder={`보일 이름 (1~${GUEST_NAME_MAX}자)`}
          autoComplete="off"
          value={name}
          disabled={busy}
          onChange={(e) => {
            setName(e.target.value)
            onType()
          }}
          slotProps={{ htmlInput: { maxLength: GUEST_NAME_MAX, 'aria-label': '손님 이름', 'data-inv': 'guest-name' } }}
          sx={{ flex: 1, minWidth: 0, '& .MuiOutlinedInput-root': { borderRadius: '999px 0 0 999px' }, '& input': { fontSize: 16, px: 2 } }}
        />
        <CtGroup edge="l" size="lg" sx={{ fontSize: 12 }}>
          <CtSeg type="submit" tone="accent" data-inv="guest-enter" disabled={busy || !name.trim()}>
            보기 전용으로 들어가기
          </CtSeg>
        </CtGroup>
      </Box>
      <InviteText>손님은 링크 단계와 관계없이 늘 보기만 하고, 이 링크가 끝나면 함께 나갑니다.</InviteText>
    </Box>
  )
}

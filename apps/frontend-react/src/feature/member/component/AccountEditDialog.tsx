import { Box, Dialog, DialogContent, DialogTitle, TextField, Typography } from '@mui/material'
import { useState, type FormEvent } from 'react'
import { CtActions, CtGroup, CtSeg } from '@/components/Chaltteok'
import { useAvailable, type AvailableResult } from '@/feature/user/hook/useAvailable'
import { adminPatchAccount, adminResetPassword, type AdminUserResponse } from '../api/device.api'
import { invalidateMember } from '../api/queries'

// 회원 계정 수정(관리자, 옛 Vue MemberAccountDialog.vue): 아이디·닉네임(로그인 유지) / 비밀번호 재설정(그 회원 기기 전부 로그아웃) — REF-account.md "관리자 계정 수정"
// 열 때마다 새로 마운트(초기값 = user)

export function AccountEditDialog({ user, me, onClose }: { user: AdminUserResponse; me: boolean; onClose(): void }) {
  const [ident, setIdent] = useState(user.identification)
  const [nick, setNick] = useState(user.nickname)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; err?: boolean }>()
  const same = (now: string) => (v: string) => v.toLowerCase() === now.toLowerCase()
  const idCheck = useAvailable('identification', ident, same(user.identification))
  const nickCheck = useAvailable('nickname', nick, same(user.nickname))
  const idChanged = ident.trim() !== user.identification
  const nickChanged = nick.trim() !== user.nickname
  const accountOff = busy || idCheck.state === 'checking' || nickCheck.state === 'checking' || (!idChanged && !nickChanged) || idCheck.state === 'bad' || nickCheck.state === 'bad'
  const hint = (c: AvailableResult, idle: string) => (c.state === 'bad' ? c.message : c.state === 'checking' ? '확인 중…' : c.state === 'ok' ? '쓸 수 있습니다' : idle)
  const mismatch = !!pw2 && pw !== pw2
  const type = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value)
    setMessage(undefined)
  }

  const run = (job: () => Promise<unknown>, done: string) => {
    setBusy(true)
    job()
      .then(async () => {
        setMessage({ text: done })
        await invalidateMember()
      })
      .catch((err) => setMessage({ text: err?.message || '요청에 실패했습니다', err: true }))
      .finally(() => setBusy(false))
  }
  const saveAccount = (e: FormEvent) => {
    e.preventDefault()
    if (accountOff) return
    run(() => adminPatchAccount(user.id, { ...(idChanged && { identification: ident.trim() }), ...(nickChanged && { nickname: nick.trim() }) }), '아이디·닉네임을 바꿨습니다')
  }
  const resetPw = (e: FormEvent) => {
    e.preventDefault()
    if (!pw) return setMessage({ text: '새 비밀번호를 입력하세요', err: true })
    if (pw !== pw2) return setMessage({ text: '새 비밀번호 확인이 다릅니다', err: true })
    run(
      () =>
        adminResetPassword(user.id, pw).then(() => {
          setPw('')
          setPw2('')
        }),
      me ? '비밀번호를 바꿨습니다 · 다른 기기는 로그아웃했습니다' : '비밀번호를 바꿨습니다 · 이 회원의 모든 기기를 로그아웃했습니다',
    )
  }

  const field = { size: 'small', fullWidth: true, disabled: busy, margin: 'dense' } as const
  return (
    <Dialog
      open
      onClose={busy ? undefined : onClose}
      onKeyDown={(e) => e.stopPropagation()} // 탁자 단축키로 새지 않게
      maxWidth="xs"
      fullWidth
      data-dialog="member-account"
      slotProps={{ paper: { sx: { overflow: 'hidden' } } }}
    >
      <DialogTitle sx={{ fontSize: 16, pb: 1, overflowWrap: 'anywhere' }}>{user.nickname} 계정 수정</DialogTitle>
      <DialogContent sx={{ pb: 0, pr: 0 }}>
        <Box component="form" noValidate onSubmit={saveAccount}>
          <Box sx={{ pr: 3 }}>
            <TextField
              {...field}
              label="아이디"
              autoComplete="off"
              placeholder="로그인 아이디(공백 없이)"
              value={ident}
              onChange={type(setIdent)}
              error={idCheck.state === 'bad'}
              helperText={hint(idCheck, user.identification ? ' ' : '아이디가 없어 로그인할 수 없습니다')}
            />
            <TextField {...field} label="닉네임" autoComplete="off" value={nick} onChange={type(setNick)} error={nickCheck.state === 'bad'} helperText={hint(nickCheck, ' ')} />
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <CtGroup edge="r">
              <CtSeg tone="primary" type="submit" data-dialog-btn="save-account" disabled={accountOff}>
                아이디·닉네임 저장
              </CtSeg>
            </CtGroup>
          </Box>
        </Box>
        <Box component="form" noValidate onSubmit={resetPw} sx={{ mt: 2 }}>
          <Typography sx={{ fontSize: 12, fontWeight: 500, color: 'text.secondary' }}>비밀번호 재설정 {me ? '· 다른 기기는 로그아웃' : '· 이 회원의 모든 기기 로그아웃'}</Typography>
          <Box sx={{ pr: 3 }}>
            <TextField {...field} type="password" label="새 비밀번호" autoComplete="new-password" value={pw} onChange={type(setPw)} />
            <TextField {...field} type="password" label="새 비밀번호 확인" autoComplete="new-password" value={pw2} onChange={type(setPw2)} error={mismatch} helperText={mismatch ? '새 비밀번호가 서로 다릅니다' : ' '} />
          </Box>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <CtGroup edge="r">
              <CtSeg tone="warning" type="submit" data-dialog-btn="reset-pw" disabled={busy}>
                비밀번호 재설정
              </CtSeg>
            </CtGroup>
          </Box>
        </Box>
        {message && (
          <Typography role="status" sx={{ mt: 1, pr: 3, fontSize: 13, color: message.err ? 'error.main' : 'success.main' }}>
            {message.text}
          </Typography>
        )}
      </DialogContent>
      <CtActions>
        <CtSeg big data-dialog-btn="close" disabled={busy} onClick={onClose}>
          닫기
        </CtSeg>
      </CtActions>
    </Dialog>
  )
}

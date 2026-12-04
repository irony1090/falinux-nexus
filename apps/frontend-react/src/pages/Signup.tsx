import { TextField } from '@mui/material'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { AuthCard, ErrorLine } from '../components/AuthCard'
import { createUser } from '../feature/user/api/user.api'
import { useAvailable, type AvailableResult } from '../feature/user/hook/useAvailable'
import { SignupCodeCard } from '../feature/user/SignupCodeCard'
import { useAuth } from '../feature/user/store/useAuth'

// 회원가입 — 로그인 아이디 · 공개 닉네임 · 이메일, 입력이 멈추면 중복 확인. 인증 대기(signupPending)면 인증번호 칸, 첫 계정(관리자)은 바로 로그인 — 인증번호 = REF-email-pin.md
const errorOf = (c: AvailableResult) => (c.state === 'bad' ? c.message : undefined)
const hintOf = (c: AvailableResult, idle: string, ok: string) => (c.state === 'checking' ? '확인 중…' : c.state === 'ok' ? ok : idle)

export function Signup() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const { search } = useLocation()
  const toLogin = () => navigate({ pathname: '/login', search }) // redirect 주소 유지

  const [id, setId] = useState('')
  const [nick, setNick] = useState('')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [sentTo, setSentTo] = useState<string>() // 인증번호를 보낸 주소 — 값이 있으면 번호 화면
  const mismatch = !!pw2 && pw !== pw2

  const idCheck = useAvailable('identification', id)
  const nickCheck = useAvailable('nickname', nick)
  const emailCheck = useAvailable('email', email)

  // 입력이 바뀌면 오류 줄을 지운다
  const bind = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value)
    setError(undefined)
  }

  // 인증 대기 = 로그인하지 않고 번호 화면. 인증 면제(첫 계정)는 로그인하면 이동은 RootLayout이 한다
  const submit = () => {
    if (!id.trim() || !nick.trim() || !email.trim() || !pw) return setError('아이디·닉네임·이메일·비밀번호를 입력하세요')
    if (idCheck.state === 'bad' || nickCheck.state === 'bad' || emailCheck.state === 'bad') return setError('아이디·닉네임·이메일을 바꿔 주세요')
    if (pw !== pw2) return setError('비밀번호 확인이 다릅니다')
    setBusy(true)
    createUser({ identification: id.trim(), nickname: nick.trim(), email: email.trim(), password: pw })
      .then((user) => {
        if (!user.signupPending) return login(id.trim(), pw)
        setSentTo(user.email || email.trim())
      })
      .catch((err) => setError(err?.message || '가입에 실패했습니다'))
      .finally(() => setBusy(false))
  }

  if (sentTo) return <SignupCodeCard from="signup" identification={id.trim()} password={pw} email={sentTo} onBack={toLogin} />

  return (
    <AuthCard title="회원가입" submitLabel="가입" busy={busy} onSubmit={submit} onBack={toLogin} note="가입 뒤 이메일로 온 번호를 입력해야 로그인할 수 있습니다">
      <TextField
        label="아이디"
        autoComplete="off"
        size="small"
        fullWidth
        value={id}
        disabled={busy}
        onChange={bind(setId)}
        error={!!errorOf(idCheck)}
        helperText={errorOf(idCheck) ?? hintOf(idCheck, '로그인할 때 씁니다(공백 없이)', '쓸 수 있는 아이디입니다')}
      />
      <TextField
        label="닉네임"
        autoComplete="off"
        size="small"
        fullWidth
        value={nick}
        disabled={busy}
        onChange={bind(setNick)}
        error={!!errorOf(nickCheck)}
        helperText={errorOf(nickCheck) ?? hintOf(nickCheck, '화면에 이름으로 보입니다', '쓸 수 있는 닉네임입니다')}
      />
      <TextField
        label="이메일"
        type="email"
        autoComplete="off"
        size="small"
        fullWidth
        value={email}
        disabled={busy}
        onChange={bind(setEmail)}
        error={!!errorOf(emailCheck)}
        helperText={errorOf(emailCheck) ?? hintOf(emailCheck, '인증번호를 받을 주소입니다', '쓸 수 있는 이메일입니다')}
      />
      <TextField label="비밀번호" type="password" autoComplete="off" size="small" fullWidth value={pw} disabled={busy} onChange={bind(setPw)} />
      <TextField
        label="비밀번호 확인"
        type="password"
        autoComplete="off"
        size="small"
        fullWidth
        value={pw2}
        disabled={busy}
        onChange={bind(setPw2)}
        error={mismatch}
        helperText={mismatch ? '비밀번호가 서로 다릅니다' : undefined}
      />
      {error && <ErrorLine>{error}</ErrorLine>}
    </AuthCard>
  )
}

import { Button, TextField, Typography } from '@mui/material'
import { useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { AuthCard, ErrorLine, InfoLine, OkLine } from '../components/AuthCard'
import { OtpField, type OtpFieldHandle } from '../components/OtpField'
import { findIdentification, requestPasswordReset, resetPassword } from '../feature/user/api/email.api'
import { useCooldown } from '../feature/user/hook/useCooldown'

// 아이디·비밀번호 찾기 — 가입 때 인증한 이메일로만 보낸다(계정 유무와 상관없이 같은 안내). 재설정 = 번호 + 새 비밀번호 한 번에 -> REF-email-pin.md
type Msg = { text: string; err?: boolean }

export function Find() {
  const navigate = useNavigate()
  const { search } = useLocation() // 로그인 화면이 받은 redirect 주소(초대 링크 등)를 돌아갈 때도 유지
  const [stage, setStage] = useState<'email' | 'code' | 'done'>('email')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>()

  const send = (call: (email: string) => Promise<{ message: string }>) => {
    const v = email.trim()
    if (!v) {
      setMsg({ text: '이메일을 입력하세요', err: true })
      return Promise.resolve(undefined)
    }
    setBusy(true)
    setMsg(undefined)
    return call(v)
      .catch((err) => {
        setMsg({ text: err?.message || '요청에 실패했습니다', err: true })
        return undefined
      })
      .finally(() => setBusy(false))
  }
  const findId = () =>
    send(findIdentification).then((r) => {
      if (r) setMsg({ text: r.message })
    })

  // ---- 재설정 ----
  const { left, start } = useCooldown()
  const pin = useRef<OtpFieldHandle>(null)
  const [code, setCode] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [bad, setBad] = useState(false)
  const mismatch = !!pw2 && pw !== pw2

  // 번호·비밀번호를 고치면 틀림 표시와 안내 줄을 지운다(번호가 있을 때만)
  const touch = () => {
    if (code) {
      setBad(false)
      setMsg(undefined)
    }
  }

  const requestCode = () =>
    send(requestPasswordReset).then((r) => {
      if (!r) return
      setStage('code')
      setCode('')
      setBad(false)
      start()
      pin.current?.focus()
    })

  const reset = () => {
    if (code.length < 6) {
      setMsg({ text: '인증번호 6자리를 입력하세요', err: true })
      pin.current?.focus()
      return
    }
    if (!pw) return setMsg({ text: '새 비밀번호를 입력하세요', err: true })
    if (pw !== pw2) return setMsg({ text: '비밀번호 확인이 다릅니다', err: true })
    setBusy(true)
    setMsg(undefined)
    resetPassword(email.trim(), code, pw)
      .then(() => setStage('done'))
      .catch((err) => {
        setMsg({ text: err?.message || '비밀번호를 바꾸지 못했습니다', err: true })
        if (err?.status !== 400) return
        setCode('')
        setBad(true)
        pin.current?.focus()
      })
      .finally(() => setBusy(false))
  }

  if (stage === 'email') {
    return (
      <AuthCard
        title="아이디·비밀번호 찾기"
        submitLabel="재설정 번호 받기"
        busy={busy}
        onSubmit={requestCode}
        onBack={() => navigate({ pathname: '/login', search })}
        actions={
          <Button type="button" size="small" color="secondary" disabled={busy} onClick={findId}>
            아이디 찾기
          </Button>
        }
      >
        <TextField
          label="이메일"
          type="email"
          autoComplete="off"
          size="small"
          fullWidth
          value={email}
          disabled={busy}
          onChange={(e) => {
            setEmail(e.target.value)
            setMsg(undefined)
          }}
          helperText="가입 때 인증한 이메일로만 보냅니다"
        />
        {msg && (msg.err ? <ErrorLine>{msg.text}</ErrorLine> : <OkLine>{msg.text}</OkLine>)}
      </AuthCard>
    )
  }

  if (stage === 'code') {
    return (
      <AuthCard
        title="비밀번호 재설정"
        submitLabel="바꾸기"
        busy={busy}
        onSubmit={reset}
        onBack={() => navigate({ pathname: '/login', search })}
        note="30분 안에 입력"
        actions={
          <Button type="button" size="small" color="secondary" disabled={busy || left > 0} onClick={requestCode}>
            {left > 0 ? `새 번호 (${left}초)` : '새 번호 받기'}
          </Button>
        }
      >
        <Typography variant="body2" role="status">
          <b>{email.trim()}</b>(이)가 등록된 이메일이면 인증번호를 보냈습니다.
        </Typography>
        <OtpField
          ref={pin}
          value={code}
          onChange={(v) => {
            setCode(v)
            if (v) {
              setBad(false)
              setMsg(undefined)
            }
          }}
          autoFocus
          error={bad}
        />
        <TextField
          label="새 비밀번호"
          type="password"
          autoComplete="off"
          size="small"
          fullWidth
          value={pw}
          disabled={busy}
          onChange={(e) => {
            setPw(e.target.value)
            touch()
          }}
        />
        <TextField
          label="비밀번호 확인"
          type="password"
          autoComplete="off"
          size="small"
          fullWidth
          value={pw2}
          disabled={busy}
          onChange={(e) => {
            setPw2(e.target.value)
            touch()
          }}
          error={mismatch}
          helperText={mismatch ? '비밀번호가 서로 다릅니다' : undefined}
        />
        {msg && <ErrorLine>{msg.text}</ErrorLine>}
      </AuthCard>
    )
  }

  return (
    <AuthCard title="비밀번호 재설정" submitLabel="로그인으로" onSubmit={() => navigate({ pathname: '/login', search })}>
      <InfoLine>비밀번호를 바꿨습니다. 로그인한 모든 기기에서 로그아웃했습니다. 새 비밀번호로 로그인해 주세요.</InfoLine>
    </AuthCard>
  )
}

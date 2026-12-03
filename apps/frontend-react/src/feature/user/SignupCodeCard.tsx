import { Button, Typography } from '@mui/material'
import { useRef, useState } from 'react'
import { AuthCard, ErrorLine, OkLine } from '../../components/AuthCard'
import { OtpField, type OtpFieldHandle } from '../../components/OtpField'
import { codeFailOf, resendVerify, verifySignup, type CodeLock } from './api/email.api'
import { useCooldown } from './hook/useCooldown'
import { useAuth } from './store/useAuth'

// 이메일 인증번호 카드 — 가입 직후(signup)와 인증 전 로그인(login, 자동 발송 없음). 6칸이 차면 바로 확인, 맞으면 로그인(이동은 RootLayout) -> REF-email-pin.md
interface Props {
  from: 'signup' | 'login'
  identification: string
  password: string
  email: string
  onBack(): void
  onDone?(): void
}

export function SignupCodeCard({ from, identification, password, email, onBack, onDone }: Props) {
  const { refresh } = useAuth()
  const { left, start } = useCooldown()
  const pin = useRef<OtpFieldHandle>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState(false)
  const [bad, setBad] = useState(false)
  const [lock, setLock] = useState<CodeLock>()
  const [error, setError] = useState<string>()
  const [resent, setResent] = useState(false) // 새 번호 안내 줄(다음 확인 때 사라짐)
  const [fresh, setFresh] = useState(false) // 이 화면에서 새 번호를 받은 적 있음 — 로그인 쪽 문구가 "가입할 때 보낸"에서 바뀜

  const onCode = (v: string) => {
    setCode(v)
    if (v) {
      setError(undefined)
      setBad(false)
    }
  }

  const note = lock ? '' : from === 'login' && !fresh ? '없으면 [새 번호 받기]를 누르세요' : '30분 안에 입력'

  const submit = (c = code) => {
    if (busy || lock || c.length < 6) return
    setBusy(true)
    setError(undefined)
    setResent(false)
    verifySignup(identification, password, c)
      .then(() => {
        onDone?.()
        return refresh()
      })
      .catch((err) => {
        const fail = codeFailOf(err)
        setError(err?.message || '인증하지 못했습니다')
        if (!fail.failed) return
        setCode('')
        setLock(fail.lock)
        setBad(!fail.lock)
        pin.current?.focus()
      })
      .finally(() => setBusy(false))
  }

  const resend = () => {
    setSending(true)
    setError(undefined)
    resendVerify(identification, password)
      .then(() => {
        setCode('')
        setLock(undefined)
        setBad(false)
        setResent(true)
        setFresh(true)
        start()
        pin.current?.focus()
      })
      .catch((err) => {
        setError(err?.message || '새 번호를 보내지 못했습니다')
        if (codeFailOf(err).lock) setLock(codeFailOf(err).lock)
      })
      .finally(() => setSending(false))
  }

  return (
    <AuthCard
      title="이메일 인증"
      submitLabel="확인"
      busy={busy}
      off={!!lock || code.length < 6}
      onSubmit={() => submit()}
      onBack={onBack}
      note={note}
      actions={
        <Button type="button" size="small" color="secondary" disabled={sending || left > 0 || lock === 'day'} onClick={resend}>
          {left > 0 ? `새 번호 (${left}초)` : '새 번호 받기'}
        </Button>
      }
    >
      {from === 'signup' ? (
        <Typography variant="body2">
          <b>{email}</b>(으)로 인증번호 6자리를 보냈습니다. 입력하면 가입이 끝납니다.
        </Typography>
      ) : (
        <Typography variant="body2">
          {fresh ? '' : '가입할 때 '}
          <b>{email}</b>(으)로 보낸 {fresh ? '새 ' : ''}인증번호를 입력하세요.
        </Typography>
      )}
      <OtpField ref={pin} value={code} onChange={onCode} onFinish={submit} error={bad} disabled={!!lock} autoFocus />
      {error ? <ErrorLine>{error}</ErrorLine> : resent ? <OkLine>새 번호를 보냈습니다. 전에 받은 번호는 쓸 수 없습니다</OkLine> : null}
    </AuthCard>
  )
}

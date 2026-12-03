import { Button, Checkbox, FormControlLabel, TextField } from '@mui/material'
import Cookies from 'js-cookie'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { AuthCard, ErrorLine } from '../components/AuthCard'
import { STATUS_NEED_VERIFY } from '../feature/user/api/email.api'
import { useLazyOff } from '../feature/user/hook/useLazyOff'
import { SignupCodeCard } from '../feature/user/SignupCodeCard'
import { useAuth } from '../feature/user/store/useAuth'

const REMEMBER_ID_COOKIE_KEY = 'remember_id'

// 로그인 — 가운데 카드 하나, 오류 = 빨간 글씨 한 줄. 성공 뒤 이동은 RootLayout(로그인 상태가 바뀌면 redirect 주소로)
export function Login() {
  const { loading, login, offline } = useAuth()
  const navigate = useNavigate()
  const { search } = useLocation() // redirect 주소(초대 링크 등)를 가입 화면에도 넘김
  const busy = useLazyOff(loading)

  // 개발용 기본값은 `.env.development.local`(git 제외)에만
  const [id, setId] = useState(Cookies.get(REMEMBER_ID_COOKIE_KEY) ?? import.meta.env.VITE_DEV_LOGIN_ID ?? '')
  const [pw, setPw] = useState(import.meta.env.VITE_DEV_LOGIN_PW ?? '')
  const [rememberId, setRememberId] = useState(Cookies.get(REMEMBER_ID_COOKIE_KEY) !== undefined)
  const [error, setError] = useState<string>()
  const [verifyTo, setVerifyTo] = useState<string>() // 로그인이 428(가입 이메일 인증 전) — 값(번호를 보낸 주소)이 있으면 번호 화면
  const shownError = error ?? (offline ? '서버에 연결할 수 없습니다' : undefined)

  const saveId = () => {
    if (rememberId) Cookies.set(REMEMBER_ID_COOKIE_KEY, id, { expires: 7 })
    else Cookies.remove(REMEMBER_ID_COOKIE_KEY)
  }

  const submit = () => {
    if (!id || !pw) {
      setError('아이디와 비밀번호를 입력하세요')
      return
    }
    login(id, pw)
      .then(saveId)
      .catch((err) => {
        if (err?.status === STATUS_NEED_VERIFY) setVerifyTo(String(err.data?.email ?? ''))
        else setError(err?.message || '로그인에 실패했습니다')
      })
  }

  if (verifyTo !== undefined) {
    return <SignupCodeCard from="login" identification={id} password={pw} email={verifyTo} onBack={() => setVerifyTo(undefined)} onDone={saveId} />
  }

  return (
    <AuthCard
      title="NEXUS"
      submitLabel="로그인"
      busy={busy}
      onSubmit={submit}
      note={
        <>
          처음이면{' '}
          <Button type="button" size="small" color="secondary" onClick={() => navigate({ pathname: '/signup', search })}>
            회원가입
          </Button>
          <Button type="button" size="small" color="secondary" onClick={() => navigate({ pathname: '/find', search })}>
            아이디·비밀번호 찾기
          </Button>
        </>
      }
    >
      <TextField
        label="아이디"
        name="identification"
        autoComplete="off"
        size="small"
        fullWidth
        value={id}
        disabled={busy}
        onChange={(e) => {
          setId(e.target.value)
          setError(undefined)
        }}
      />
      <TextField
        label="비밀번호"
        name="password"
        type="password"
        autoComplete="off"
        size="small"
        fullWidth
        value={pw}
        disabled={busy}
        onChange={(e) => {
          setPw(e.target.value)
          setError(undefined)
        }}
      />
      <FormControlLabel control={<Checkbox size="small" checked={rememberId} onChange={(e) => setRememberId(e.target.checked)} />} label="아이디 저장" />
      {shownError && <ErrorLine>{shownError}</ErrorLine>}
    </AuthCard>
  )
}

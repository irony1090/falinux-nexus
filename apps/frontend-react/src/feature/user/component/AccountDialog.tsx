import { Box, Dialog, DialogContent, DialogTitle, TextField, Typography } from '@mui/material'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { openDialog } from '@/common/dialog/dialog'
import { useStore } from '@/common/util/useStore'
import { mdiChevronLeft, mdiChevronRight } from '@mdi/js'
import { MdiIcon } from '@/components/MdiIcon'
import { pageNumbers } from '@/feature/member/util/member.util'
import { SettingsPanel } from '@/feature/settings/SettingsPanel'
import { CtActions, CtGroup, CtSeg } from '@/components/Chaltteok'
import { OtpField, type OtpFieldHandle } from '@/components/OtpField'
import { Dot } from '@/feature/folder/component/Dot'
import { agoText } from '@/feature/folder/util/text'
import { parseUserAgent } from '@/feature/member/util/userAgent'
import { changeNickname, changePassword, endAllLogins, endLogin, listLogins, type LoginResponse } from '../api/account.api'
import { cancelChangeEmail, changeEmail, codeFailOf, verifyChangedEmail, type CodeLock } from '../api/email.api'
import type { UserResponse } from '../api/user.api'
import { useAvailable } from '../hook/useAvailable'
import { accountOpenStore, closeAccount, openAccount, type AccountTab } from '../store/accountUi.store'
import { useAuth } from '../store/useAuth'
import { Hint, Line, Sec } from './dialogParts'

// 계정 창(F7-4(계정 창)·F7-7(설정·계정 창 보강)): 탭 = 설정 | 계정(닉네임·이메일·비밀번호·로그인한 기기). 옛 Vue SettingsDialog·AccountPanel.vue를 옮김 — REF-account.md 세션-5(설정 화면), 이메일 = REF-email-pin.md

export function AccountDialog() {
  const open = useStore(accountOpenStore)
  const { auth } = useAuth()
  // 로그아웃·세션 만료로 사라질 때 닫음 — 안 닫으면 다시 로그인하자마자 창이 뜸
  useEffect(() => () => closeAccount(), [])
  return open && auth ? <AccountWindow auth={auth} tab={open} /> : null
}

type Msg = { text: string; err?: boolean; ok?: boolean }
const LOGIN_PAGE = 5 // 로그인한 기기 한 쪽 줄 수(지금 기기 빼고)

const TABS: [AccountTab, string][] = [
  ['settings', '설정'],
  ['account', '계정'],
]

function AccountWindow({ auth, tab }: { auth: UserResponse; tab: AccountTab }) {
  return (
    <Dialog
      open
      onClose={closeAccount}
      onKeyDown={(e) => e.stopPropagation()} // 탁자 단축키로 새지 않게
      maxWidth="xs"
      fullWidth
      data-dialog="account"
      slotProps={{ paper: { sx: { overflow: 'hidden' } } }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center' }}>
        <DialogTitle sx={{ flex: 1, minWidth: 0, fontSize: 16 }}>{tab === 'settings' ? '설정' : '계정'}</DialogTitle>
        {/* 창 오른쪽 벽에 붙는 탭 묶음(찰떡) */}
        <CtGroup edge="r" role="tablist" aria-label="설정 탭">
          {TABS.map(([key, text]) => (
            <CtSeg key={key} role="tab" data-tab={key} aria-selected={tab === key} tone={tab === key ? 'primary' : 'plain'} onClick={() => openAccount(key)}>
              {text}
            </CtSeg>
          ))}
        </CtGroup>
      </Box>
      <DialogContent sx={{ px: 0, pb: 0, pt: '0 !important' }}>
        {tab === 'settings' ? (
          <SettingsPanel />
        ) : (
          <>
            <NickSection auth={auth} />
            <MailSection auth={auth} />
            <PasswordAndLogins />
          </>
        )}
      </DialogContent>
      <CtActions>
        <CtSeg big data-dialog-btn="close" onClick={closeAccount}>
          닫기
        </CtSeg>
      </CtActions>
    </Dialog>
  )
}

function NickSection({ auth }: { auth: UserResponse }) {
  const { refresh } = useAuth()
  const [nick, setNick] = useState(auth.nickname)
  const check = useAvailable('nickname', nick, (v) => v.toLowerCase() === auth.nickname.toLowerCase())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>()
  const changed = nick.trim() !== '' && nick.trim() !== auth.nickname
  const off = busy || !changed || check.state === 'bad' || check.state === 'checking'
  const hint = msg?.text ?? (check.state === 'bad' ? check.message : check.state === 'checking' ? '확인 중…' : check.state === 'ok' ? '쓸 수 있는 닉네임입니다' : '화면에 이름으로 보입니다')

  const save = (e: FormEvent) => {
    e.preventDefault()
    if (off) return
    setBusy(true)
    changeNickname(nick.trim())
      .then(() => refresh())
      .then(() => setMsg({ text: '바꿨습니다' }))
      .catch((err) => setMsg({ text: err?.message || '바꾸지 못했습니다', err: true }))
      .finally(() => setBusy(false))
  }

  return (
    <>
      <Sec sub={`아이디 ${auth.identification}`}>닉네임</Sec>
      <Line
        top
        onSubmit={save}
        action={
          <CtSeg tone="primary" type="submit" data-act="nick-save" disabled={off}>
            변경
          </CtSeg>
        }
      >
        <TextField
          size="small"
          autoComplete="nickname"
          value={nick}
          disabled={busy}
          onChange={(e) => {
            setNick(e.target.value)
            setMsg(undefined)
          }}
          slotProps={{ htmlInput: { 'aria-label': '닉네임' } }}
        />
        <Hint err={msg ? msg.err : check.state === 'bad'}>{hint}</Hint>
      </Line>
    </>
  )
}

// 인증 전 주소(첫 관리자)는 미리 채워 한 번에 보냄. 받은 번호를 아래 줄에 입력해야 바뀜(6칸이 차면 바로 확인)
function MailSection({ auth }: { auth: UserResponse }) {
  const { refresh } = useAuth()
  const [mail, setMail] = useState(auth.email && !auth.emailVerified ? auth.email : '')
  const check = useAvailable('email', mail, (v) => v.toLowerCase() === auth.email.toLowerCase())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>()
  const [pinTo, setPinTo] = useState<string>() // 번호를 보낸 주소 — 값이 있으면 번호 줄
  const pin = useRef<OtpFieldHandle>(null)
  const [code, setCode] = useState('')
  const [pinBusy, setPinBusy] = useState(false)
  const [pinBad, setPinBad] = useState(false)
  const [lock, setLock] = useState<CodeLock>()
  const [pinErr, setPinErr] = useState<string>()

  const v = mail.trim()
  const sameAsPin = !!pinTo && v.toLowerCase() === pinTo.toLowerCase()
  const todo = v !== '' && (v.toLowerCase() !== auth.email.toLowerCase() || !auth.emailVerified)
  const off = busy || pinBusy || lock === 'day' || (sameAsPin && !lock) || !todo || check.state === 'bad' || check.state === 'checking'
  const hint =
    msg?.text ??
    (sameAsPin ? '번호를 입력해야 바뀝니다' : check.state === 'bad' ? check.message : check.state === 'checking' ? '확인 중…' : check.state === 'ok' ? '쓸 수 있는 이메일입니다' : '새 주소로 인증번호를 보냅니다')

  const closePin = () => {
    setPinTo(undefined)
    setLock(undefined)
    setPinErr(undefined)
    setCode('')
    setPinBad(false)
  }
  const send = (e: FormEvent) => {
    e.preventDefault()
    if (off) return
    setBusy(true)
    setMsg(undefined)
    changeEmail(v)
      .then(() => {
        closePin()
        setPinTo(v)
        pin.current?.focus()
      })
      .catch((err) => {
        setMsg({ text: err?.message || '인증번호를 보내지 못했습니다', err: true })
        if (pinTo && codeFailOf(err).lock) setLock(codeFailOf(err).lock)
      })
      .finally(() => setBusy(false))
  }
  const submitPin = (c: string) => {
    if (pinBusy || lock) return
    setPinBusy(true)
    const first = !auth.emailVerified
    verifyChangedEmail(c)
      .then(() => refresh())
      .then(() => {
        closePin()
        setMail('')
        setMsg({ text: first ? '이메일을 등록했습니다' : '이메일을 바꿨습니다', ok: true })
      })
      .catch((err) => {
        const fail = codeFailOf(err)
        setPinErr(err?.message || '확인하지 못했습니다')
        if (!fail.failed) return
        setCode('')
        setLock(fail.lock)
        setPinBad(!fail.lock)
        pin.current?.focus()
      })
      .finally(() => setPinBusy(false))
  }
  const cancel = () => {
    setPinBusy(true)
    cancelChangeEmail()
      .then(closePin)
      .catch((err) => setPinErr(err?.message || '취소하지 못했습니다'))
      .finally(() => setPinBusy(false))
  }

  return (
    <>
      <Sec sub="아이디·비밀번호 찾기에 씁니다">이메일</Sec>
      <Line>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: 13, fontWeight: 500, overflowWrap: 'anywhere' }}>
          {auth.email && <Dot on={auth.emailVerified} />}
          {auth.email || '등록된 이메일 없음'}
        </Box>
        {auth.email && <Hint>{auth.emailVerified ? '인증됨' : '인증 전'}</Hint>}
      </Line>
      <Line
        top
        onSubmit={send}
        action={
          <CtSeg tone="primary" type="submit" data-act="mail-send" disabled={off}>
            인증번호 받기
          </CtSeg>
        }
      >
        <TextField
          size="small"
          type="email"
          autoComplete="off"
          placeholder="새 이메일"
          value={mail}
          disabled={busy}
          onChange={(e) => {
            setMail(e.target.value)
            setMsg(undefined)
          }}
          slotProps={{ htmlInput: { 'aria-label': '새 이메일' } }}
        />
        <Hint role="status" err={msg ? msg.err : !sameAsPin && check.state === 'bad'} ok={msg?.ok}>
          {hint}
        </Hint>
      </Line>
      {pinTo && (
        <Line
          top
          action={
            <CtSeg data-act="mail-cancel" disabled={pinBusy} onClick={cancel}>
              취소
            </CtSeg>
          }
        >
          <OtpField
            ref={pin}
            value={code}
            autoFocus
            error={pinBad}
            disabled={!!lock}
            onFinish={submitPin}
            onChange={(c) => {
              setCode(c)
              if (c) {
                setPinErr(undefined)
                setPinBad(false)
              }
            }}
          />
          {pinErr ? (
            <Hint err role="alert">
              {pinErr}
            </Hint>
          ) : (
            <Hint role="status">{pinTo}(으)로 보냈습니다 · 30분 동안 쓸 수 있습니다</Hint>
          )}
        </Line>
      )}
    </>
  )
}

// 비밀번호를 바꾸면 다른 기기가 로그아웃되므로 목록을 같이 다시 읽음 -> 한 컴포넌트
function PasswordAndLogins() {
  const { ended } = useAuth()
  const [logins, setLogins] = useState<LoginResponse[]>([])
  const [loginErr, setLoginErr] = useState<string>()
  const [loginBusy, setLoginBusy] = useState(false)
  const load = () =>
    listLogins()
      .then((items) => {
        setLogins(items)
        setLoginErr(undefined)
      })
      .catch((err) => setLoginErr(err?.message || '기기 목록을 불러오지 못했습니다'))
  useEffect(() => void load(), [])

  const [pw, setPw] = useState({ cur: '', next: '', next2: '' })
  const [pwBusy, setPwBusy] = useState(false)
  const [pwMsg, setPwMsg] = useState<Msg>()
  const mismatch = !!pw.next2 && pw.next !== pw.next2
  const savePw = (e: FormEvent) => {
    e.preventDefault()
    if (!pw.cur || !pw.next) return setPwMsg({ text: '현재 비밀번호와 새 비밀번호를 입력하세요', err: true })
    if (pw.next !== pw.next2) return setPwMsg({ text: '새 비밀번호 확인이 다릅니다', err: true })
    setPwBusy(true)
    changePassword(pw.cur, pw.next)
      .then(() => {
        setPw({ cur: '', next: '', next2: '' })
        setPwMsg({ text: '바꿨습니다 · 다른 기기는 로그아웃했습니다' })
        void load()
      })
      .catch((err) => setPwMsg({ text: err?.message || '바꾸지 못했습니다', err: true }))
      .finally(() => setPwBusy(false))
  }
  const field = (key: keyof typeof pw, label: string, extra?: { error?: boolean; helperText?: string }) => (
    <TextField
      size="small"
      type="password"
      autoComplete="off"
      placeholder={label}
      value={pw[key]}
      disabled={pwBusy}
      onChange={(e) => {
        setPw((p) => ({ ...p, [key]: e.target.value }))
        setPwMsg(undefined)
      }}
      slotProps={{ htmlInput: { 'aria-label': label } }}
      {...extra}
    />
  )

  // 지금 기기는 늘 맨 위, 나머지는 서버 순서(최근 로그인 먼저)로 LOGIN_PAGE개씩 쪽 넘김(F7-7)
  const mine = logins.filter((l) => l.current)
  const others = logins.filter((l) => !l.current)
  const [page, setPage] = useState(1)
  const pages = Math.max(1, Math.ceil(others.length / LOGIN_PAGE))
  const cur = Math.min(page, pages) // 로그아웃으로 끝 쪽이 사라지면 앞 쪽
  const shown = [...mine, ...others.slice((cur - 1) * LOGIN_PAGE, cur * LOGIN_PAGE)]
  const sub = (l: LoginResponse) => [l.current && '지금 기기', l.online ? '접속 중' : `마지막 활동 ${agoText(l.lastSeenAt)}`, `로그인 ${agoText(l.createdAt)}`].filter(Boolean).join(' · ')

  // 이 기기까지 끝났으면 창을 닫고 로그아웃 상태로
  const out = () => {
    closeAccount()
    ended()
  }
  const logoutOne = (l: LoginResponse) => {
    setLoginBusy(true)
    endLogin(l.key)
      .then((r) => (r.current ? out() : load()))
      .catch((err) => {
        setLoginErr(err?.message || '로그아웃하지 못했습니다')
        void load()
      })
      .finally(() => setLoginBusy(false))
  }
  const logoutAll = async () => {
    const answer = await openDialog({
      tone: 'warning',
      title: '모든 기기에서 로그아웃',
      lines: ['이 기기를 포함해 로그인한 모든 기기에서 로그아웃합니다.', '실행 중인 process는 그대로 남습니다.'],
      buttons: [
        { key: 'cancel', text: '취소' },
        { key: 'ok', text: '모두 로그아웃', tone: 'primary' },
      ],
    })
    if (answer !== 'ok') return
    setLoginBusy(true)
    endAllLogins()
      .then(out)
      .catch((err) => setLoginErr(err?.message || '로그아웃하지 못했습니다'))
      .finally(() => setLoginBusy(false))
  }

  return (
    <>
      <Sec sub="바꾸면 다른 기기는 로그아웃">비밀번호</Sec>
      <Line
        top
        onSubmit={savePw}
        action={
          <CtSeg tone="primary" type="submit" data-act="pw-save" disabled={pwBusy}>
            변경
          </CtSeg>
        }
      >
        {field('cur', '현재 비밀번호')}
        {field('next', '새 비밀번호')}
        {field('next2', '새 비밀번호 확인', { error: mismatch, helperText: mismatch ? '새 비밀번호가 서로 다릅니다' : undefined })}
        {pwMsg && (
          <Hint role="status" err={pwMsg.err}>
            {pwMsg.text}
          </Hint>
        )}
      </Line>

      <Sec sub={`${logins.length}대`}>로그인한 기기</Sec>
      {loginErr && (
        <Line>
          <Hint err>{loginErr}</Hint>
        </Line>
      )}
      {shown.map((l) => (
        <Line
          key={l.key}
          data={{ 'data-login': l.current ? 'current' : 'other' }}
          action={
            l.current ? undefined : (
              <CtSeg data-act="login-end" disabled={loginBusy} onClick={() => logoutOne(l)}>
                로그아웃
              </CtSeg>
            )
          }
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: 13, fontWeight: 500 }}>
            <Dot on={l.online} />
            {parseUserAgent(l.userAgent)}
          </Box>
          <Hint>{sub(l)}</Hint>
        </Line>
      ))}
      {pages > 1 && <LoginPager page={cur} pages={pages} onGo={setPage} />}
      <Line
        action={
          <CtSeg tone="error" data-act="login-end-all" disabled={loginBusy} onClick={() => void logoutAll()}>
            모든 기기에서 로그아웃
          </CtSeg>
        }
      >
        <Hint>이 기기를 포함해 전부 로그아웃합니다</Hint>
      </Line>
    </>
  )
}

// 로그인한 기기 쪽 넘김 — 회원 목록 카드와 같은 모양, 창 오른쪽 벽에 붙음
function LoginPager({ page, pages, onGo }: { page: number; pages: number; onGo(p: number): void }) {
  return (
    <Box component="nav" aria-label="기기 목록 페이지" data-login-pager="" sx={{ display: 'flex', justifyContent: 'flex-end', py: 0.5 }}>
      <CtGroup edge="r" sx={{ '& > *': { minWidth: 32 } }}>
        <CtSeg data-act="login-prev" aria-label="이전 페이지" disabled={page <= 1} onClick={() => onGo(page - 1)}>
          <MdiIcon path={mdiChevronLeft} size={18} />
        </CtSeg>
        {pageNumbers(page, pages).map((p, i) =>
          p === null ? (
            <CtSeg key={`gap${i}`} aria-hidden="true">
              …
            </CtSeg>
          ) : (
            <CtSeg key={p} data-act="login-page" data-page={p} aria-current={p === page ? 'page' : undefined} tone={p === page ? 'primary' : 'plain'} onClick={() => onGo(p)}>
              {p}
            </CtSeg>
          ),
        )}
        <CtSeg data-act="login-next" aria-label="다음 페이지" disabled={page >= pages} onClick={() => onGo(page + 1)}>
          <MdiIcon path={mdiChevronRight} size={18} />
        </CtSeg>
      </CtGroup>
    </Box>
  )
}

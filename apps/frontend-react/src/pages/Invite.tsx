import { Box, CircularProgress } from '@mui/material'
import { useNavigate, useParams } from 'react-router'
import { loginPath } from '../app/authPath'
import { ErrorLine } from '../components/AuthCard'
import { CtSeg } from '../components/Chaltteok'
import type { InviteInfo } from '../feature/desk/api/zone.api'
import { GuestEntry } from '../feature/invite/GuestEntry'
import { InviteCard, InviteFacts, InviteText } from '../feature/invite/InviteCard'
import { LEVEL_TEXT, untilText } from '../feature/invite/inviteText'
import { useInvite } from '../feature/invite/useInvite'
import { useAuth } from '../feature/user/store/useAuth'

// 초대 링크 페이지 /invite/:token(F5-6(초대 페이지)) — 로그인 없이도 열림
export function Invite() {
  const { token = '' } = useParams()
  return <InvitePage key={token} token={token} />
}

function InvitePage({ token }: { token: string }) {
  const invite = useInvite(token)
  const { view } = invite
  const state = view.kind === 'info' ? view.info.me : view.kind
  return (
    <Box data-page="invite" data-invite-state={state} sx={{ minHeight: '100dvh', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', px: { xs: 0, sm: 2 }, py: 2 }}>
      {view.kind === 'loading' && <CircularProgress size={28} />}
      {view.kind === 'gone' && <Gone />}
      {view.kind === 'failed' && (
        <InviteCard
          title="초대 링크를 확인하지 못했습니다"
          actions={
            <CtSeg big tone="primary" onClick={invite.retry}>
              다시 시도
            </CtSeg>
          }
        >
          <InviteText>{view.message}</InviteText>
        </InviteCard>
      )}
      {view.kind === 'info' && <Info token={token} info={view.info} invite={invite} />}
    </Box>
  )
}

function Gone() {
  const { auth, guest } = useAuth()
  const navigate = useNavigate()
  return (
    <InviteCard
      title="링크가 끝났거나 없습니다"
      actions={
        auth ? (
          <CtSeg big tone="primary" data-inv="home" onClick={() => navigate('/')}>
            {guest ? '보던 탁자로' : '내 탁자로'}
          </CtSeg>
        ) : (
          <CtSeg big tone="primary" data-inv="login" onClick={() => navigate('/login')}>
            로그인 화면으로
          </CtSeg>
        )
      }
    >
      <InviteText>기간이 지났거나 주인이 링크를 끊었습니다. 초대한 사람에게 새 링크를 받으세요.</InviteText>
    </InviteCard>
  )
}

function Info({ token, info, invite }: { token: string; info: InviteInfo; invite: ReturnType<typeof useInvite> }) {
  const { auth } = useAuth()
  const navigate = useNavigate()
  const { busy, error } = invite
  const { me, ownerNickname: owner } = info
  const back = `/invite/${token}`
  const blockedGuest = me === 'guest' && !info.allowGuest // 서버가 401을 주므로 들어가기를 내지 않음

  const rows: [string, React.ReactNode][] = [
    [
      '구역',
      <Box component="b" sx={(t) => ({ color: t.color.share })}>
        {info.zoneName || '이름 없는 구역'}
      </Box>,
    ],
    ['단계', LEVEL_TEXT[info.level] ?? String(info.level)],
    ['기간', untilText(info.expiresAt)],
  ]
  if (auth && me === 'member') rows.push(['나', `${auth.nickname} (${auth.identification})`])
  if (auth && me === 'guest') rows.push(['나', `${auth.nickname} · 손님`])

  const enterSeg = (text: string) => (
    <CtSeg big tone="primary" data-inv="enter" disabled={busy} onClick={() => void invite.enter()}>
      {text}
    </CtSeg>
  )

  let note: string | undefined
  let actions
  if (me === 'none') {
    note = '로그인·가입 뒤 이 링크로 돌아옵니다'
    actions = (
      <>
        <CtSeg big data-inv="signup" disabled={busy} onClick={() => navigate(`/signup?redirect=${encodeURIComponent(back)}`)}>
          가입
        </CtSeg>
        <CtSeg big tone="primary" data-inv="login" disabled={busy} onClick={() => navigate(loginPath(back))}>
          로그인
        </CtSeg>
      </>
    )
  } else if (blockedGuest) {
    note = '지금은 손님으로 들어와 있습니다'
    actions = (
      <CtSeg big tone="primary" data-inv="login" disabled={busy} onClick={() => void invite.leaveForLogin()}>
        손님 나가고 로그인
      </CtSeg>
    )
  } else if (me === 'guest') {
    note = '손님은 링크 단계와 관계없이 보기만 합니다'
    actions = enterSeg('들어가기')
  } else actions = enterSeg(me === 'owner' ? '탁자로' : '들어가기')

  return (
    <InviteCard title={me === 'owner' ? '내 탁자의 구역입니다' : `${owner} 님이 공유 구역에 초대했습니다`} note={note} actions={actions}>
      {me !== 'owner' && <InviteText>들어가면 {owner}의 탁자에서 이 구역과 그 위 카드를 봅니다.</InviteText>}
      <InviteFacts rows={rows} />
      {blockedGuest && <InviteText>이 링크는 로그인한 회원만 들어갈 수 있습니다.</InviteText>}
      {me === 'none' && info.allowGuest && <GuestEntry busy={busy} onEnter={(name) => void invite.enter(name)} onType={() => invite.setError(undefined)} />}
      {error && (
        <Box sx={{ mt: 1 }}>
          <ErrorLine>{error}</ErrorLine>
        </Box>
      )}
    </InviteCard>
  )
}

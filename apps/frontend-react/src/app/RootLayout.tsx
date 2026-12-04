import { useEffect, useRef } from 'react'
import { Outlet, useLocation, useMatches, useNavigate } from 'react-router'
import { AppDialog } from '../components/AppDialog'
import { AccountDialog } from '../feature/user/component/AccountDialog'
import { ScriptEditHost } from '../feature/folder/component/ScriptEditHost'
import { SocketLostPill } from '../components/SocketLostPill'
import { useAuth } from '../feature/user/store/useAuth'
import { loginPath, redirectTarget } from './authPath'
import type { RouteHandle } from './authRoute'

// 모든 페이지 바깥틀. 보는 중에 로그인 상태가 바뀜(로그인·로그아웃·세션 만료)을 따라 이동한다 — 첫 이동은 로더(authRoute)가 맡는다
export function RootLayout() {
  const { auth } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const matches = useMatches()
  const now = useRef({ location, matches })
  now.current = { location, matches }

  useEffect(() => {
    if (auth === undefined) return
    const { location: loc, matches: ms } = now.current
    if (ms.some((m) => (m.handle as RouteHandle | undefined)?.open)) return // 초대 링크: 로그인 상태가 바뀌어도 그 페이지가 스스로 처리
    const isPublic = ms.some((m) => (m.handle as RouteHandle | undefined)?.public)
    if (!auth && !isPublic) navigate(loginPath(loc.pathname + loc.search), { replace: true })
    else if (auth && isPublic) navigate(redirectTarget(loc.search), { replace: true })
  }, [auth, navigate])

  return (
    <>
      <Outlet />
      <SocketLostPill on={!!auth} />
      <ScriptEditHost />
      <AppDialog />
      {auth && !auth.guest && <AccountDialog />}
    </>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { loginPath } from '@/app/authPath'
import type { CatchErrorResponse } from '@/common/api/api.util'
import { acceptInvite, inviteInfo, type InviteInfo } from '@/feature/desk/api/zone.api'
import { boardPath } from '@/feature/desk/component/DeskFooter'
import { getAuth, logout, refresh } from '@/feature/user/store/auth.store'
import { TOKEN_SHAPE } from './inviteText'

// 초대 링크 하나의 확인·들어오기 — 서버 약속 = REF-react-rework-s4.md 초대-4(들어오기)

export type InviteView =
  | { kind: 'loading' }
  | { kind: 'gone' } // 없음·기간 지남·끊김(전부 404)
  | { kind: 'failed'; message: string } // 그 밖의 실패(서버 연결 등) — 다시 시도
  | { kind: 'info'; info: InviteInfo }

const errOf = (e: unknown) => e as CatchErrorResponse

export function useInvite(token: string) {
  const navigate = useNavigate()
  const [view, setView] = useState<InviteView>({ kind: 'loading' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const seq = useRef(0) // 늦게 온 응답을 버림

  const load = useCallback(async () => {
    const n = ++seq.current
    if (!TOKEN_SHAPE.test(token)) return setView({ kind: 'gone' })
    try {
      const info = await inviteInfo(token)
      // 서버와 화면의 로그인 여부가 어긋남(만료·다른 탭에서 로그인) -> 세션을 다시 읽음. 안 하면 /login이 도로 이 페이지로 보냄
      if ((info.me === 'none') === !!getAuth()) await refresh()
      if (n === seq.current) setView({ kind: 'info', info })
    } catch (e) {
      if (n !== seq.current) return
      setView(errOf(e)?.status === 404 ? { kind: 'gone' } : { kind: 'failed', message: errOf(e)?.message || '서버에 연결할 수 없습니다' })
    }
  }, [token])

  useEffect(() => void load(), [load])

  const retry = () => {
    setView({ kind: 'loading' })
    void load()
  }

  // guestName이 있으면 손님으로(세션 없음), 없으면 지금 세션으로
  const enter = async (guestName?: string) => {
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      const r = await acceptInvite(token, guestName)
      // 순서 의존: 손님은 방금 쿠키가 생김 — 세션을 읽은 뒤 이동해야 protectedLoader가 /login으로 보내지 않음
      if (r.guest || !getAuth()) await refresh()
      if (!getAuth()) return setError('세션을 확인하지 못했습니다. 다시 눌러 주세요')
      navigate(boardPath(r.boardHash), { replace: true })
    } catch (e) {
      const status = errOf(e)?.status
      if (status === 401) {
        // 세션이 그 사이 끝남. 401 알림이 화면 로그인 상태를 이미 비웠으므로 서버 값을 다시 읽고 링크도 다시 확인
        await refresh()
        await load()
        return
      }
      if (status === 404) return setView({ kind: 'gone' })
      setError(errOf(e)?.message || (status === 409 ? '구역이 가득 찼습니다' : '들어가지 못했습니다'))
    } finally {
      setBusy(false)
    }
  }

  // 손님 세션으로는 회원 전용 링크에 못 들어감 -> 손님을 끝내고 로그인으로(돌아올 주소 = 이 링크)
  const leaveForLogin = async () => {
    setBusy(true)
    await logout()
    navigate(loginPath(`/invite/${token}`))
  }

  return { view, busy, error, setError, enter, retry, leaveForLogin }
}

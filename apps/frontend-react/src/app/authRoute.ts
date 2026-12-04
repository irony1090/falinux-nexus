import { redirect, type LoaderFunctionArgs } from 'react-router'
import { ensureSession, getAuth } from '../feature/user/store/auth.store'
import { loginPath, redirectTarget } from './authPath'
import { PERM_ADMIN } from '../feature/user/api/user.api'

// 비로그인 = `/login?redirect=원래 주소`, 로그인 상태로 `/login` = redirect 주소로
// handle.public = 로그인 없이 보는 페이지(로그인 상태면 밖으로) / handle.open = 로그인 여부와 상관없이 여는 페이지(초대 링크)
export type RouteHandle = { public?: boolean; open?: boolean }

const fullPath = (request: Request) => {
  const u = new URL(request.url)
  return u.pathname + u.search
}

export const protectedLoader = async ({ request }: LoaderFunctionArgs) => {
  await ensureSession()
  return getAuth() ? null : redirect(loginPath(fullPath(request)))
}

export const publicLoader = async ({ request }: LoaderFunctionArgs) => {
  await ensureSession()
  return getAuth() ? redirect(redirectTarget(new URL(request.url).searchParams)) : null
}

// 로그인 여부와 상관없이 여는 페이지(초대 링크): 세션만 읽어 둔다
export const openLoader = async () => {
  await ensureSession()
  return null
}

// 관리 탁자(F7): /devices = 회원(손님 아님), /admin·/updater = 관리자 권한. 안 되면 탁자로(인가는 서버가 다시 봄)
export const memberLoader = async (a: LoaderFunctionArgs) => {
  const r = await protectedLoader(a)
  return r ?? (getAuth()?.guest ? redirect('/') : null)
}
export const adminLoader = async (a: LoaderFunctionArgs) => {
  const r = await memberLoader(a)
  return r ?? (getAuth()?.perms.includes(PERM_ADMIN) ? null : redirect('/'))
}

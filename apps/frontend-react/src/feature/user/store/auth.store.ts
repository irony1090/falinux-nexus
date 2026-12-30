import { onUnauthorized, type CatchErrorResponse } from '@/common/api/api.util'
import { queryClient } from '@/common/api/queryClient'
import type { SocketContext } from '@/common/socket/socket'
import { createStore, type ReadStore } from '@/common/util/store'
import { clearUserPrefs } from '@/common/util/userPrefs.util'
import { checkSession, signIn, signOut, type UserResponse } from '../api/user.api'

// 로그인 상태는 모듈 하나에 둔다 — 라우터 로더(컴포넌트 밖)와 화면이 같은 값을 본다
// auth: undefined = 아직 확인 전 / null = 로그인 안 됨 / 값 = 로그인됨
export type AuthSnapshot = {
  auth: UserResponse | null | undefined
  offline: boolean // 마지막 세션 확인이 서버 연결 실패(401 아님)
  loading: boolean
}

const store = createStore<AuthSnapshot>({ auth: undefined, offline: false, loading: false })
export const authStore: ReadStore<AuthSnapshot> = store

const patch = (p: Partial<AuthSnapshot>) => store.set({ ...store.get(), ...p })
export const getAuth = () => store.get().auth
export const isGuest = () => !!store.get().auth?.guest // 초대 링크 손님 세션

let pending: Promise<void> | null = null

// 사용자 설정은 로그아웃·세션 만료(401)일 때만 지운다. 서버 연결 실패로는 지우지 않는다(401만 로그아웃)
const expire = () => {
  patch({ auth: null })
  clearUserPrefs()
  queryClient.clear() // 재발 방지(BM-B1): 다음 계정에 앞 계정의 목록·값이 보임
}

const confirm = (): Promise<void> => {
  if (pending) return pending
  patch({ loading: true })
  pending = checkSession()
    .then((res) => {
      if (store.get().auth?.id !== res.id) queryClient.clear() // 다른 탭에서 계정이 바뀐 경우도(BM-B1)
      patch({ auth: res, offline: false })
    })
    .catch((err: CatchErrorResponse) => {
      if (err?.status === 401) {
        patch({ offline: false })
        expire()
        return
      }
      patch({ offline: true })
      if (store.get().auth === undefined) patch({ auth: null }) // 처음 확인이 실패하면 로그인 화면으로(설정은 유지)
    })
    .finally(() => {
      patch({ loading: false })
      pending = null
    })
  return pending
}

// 라우터 로더용 — 처음 한 번만 서버에 묻고, 이후로는 바로 끝난다
export const ensureSession = () => (store.get().auth === undefined ? confirm() : Promise.resolve())

// 다른 API가 401을 받으면 = 세션 만료
onUnauthorized(() => {
  if (store.get().auth) expire()
})

export const login = (id: string, pw: string) => {
  patch({ loading: true })
  return signIn({ identification: id, password: pw })
    .then(() => confirm())
    .finally(() => patch({ loading: false }))
}

// 서버 요청이 실패해도 이 화면은 로그아웃 상태로 둔다
export const logout = () => {
  patch({ loading: true })
  return signOut()
    .catch(() => {})
    .finally(() => {
      patch({ loading: false })
      expire()
    })
}

// 서버 값 다시 읽기(닉네임 변경 뒤 등)
export const refresh = () => confirm()

// 서버가 이미 이 기기 세션을 끝냄(모든 기기 로그아웃·이 기기 로그아웃) — 요청 없이 로그아웃 상태로
export const ended = () => expire()

// 앱 시작 때 한 번 — 다른 기기에서 이 세션을 끝내면 서버가 SESSION:END 뒤 소켓을 끊는다. 세션을 다시 확인해 401이면 로그아웃(REF-account.md 세션-2(기기 API))
export const bindSessionEnd = (socket: SocketContext) => {
  socket.on('SESSION:END', () => void confirm())
}

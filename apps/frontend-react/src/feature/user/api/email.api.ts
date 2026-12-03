import { BaseAxios, throwCatch, throwThen } from '@/common/api/api.util'
import { toUserResponse, type UserResponseDto } from './user.api'

// 백엔드: apps/core/cmd/supervisor/router/email.go — 가입 인증·이메일 변경·비밀번호 재설정·아이디 찾기 -> REF-email.md, 6자리 인증번호 -> REF-email-pin.md
type Empty = Record<string, never>

// 로그인 응답 = 가입 이메일 인증 전(응답 data.email = 번호를 보낸 주소)
export const STATUS_NEED_VERIFY = 428

// 번호 확인 실패(400) — left = 이 번호의 남은 횟수, lock = 'code'(새 번호를 받아야 함) · 'day'(24시간 횟수를 다 씀)
export type CodeLock = 'code' | 'day'
export const codeFailOf = (err: unknown): { failed: boolean; lock?: CodeLock } => {
  const { left, lock } = (err as { data?: { left?: unknown; lock?: CodeLock } } | undefined)?.data ?? {}
  return { failed: left !== undefined || lock !== undefined, lock }
}

// POST /users/verify/resend — 인증 전 계정이 로그인 정보로 새 번호를 받는다(전 번호는 무효)
export const resendVerify = (identification: string, password: string) =>
  BaseAxios.post('/users/verify/resend', { identification, password }).then(throwThen<Empty>).catch(throwCatch)

// POST /users/verify — 가입 인증. 번호가 맞으면 서버가 바로 로그인시킨다(세션 쿠키)
export const verifySignup = (identification: string, password: string, code: string) =>
  BaseAxios.post('/users/verify', { identification, password, code }).then(throwThen<UserResponseDto>).then(toUserResponse).catch(throwCatch)

// PUT /users/email — 새 주소로 인증번호를 보낸다(번호를 입력해야 바뀜)
export const changeEmail = (email: string) => BaseAxios.put('/users/email', { email }).then(throwThen<Empty>).catch(throwCatch)

// POST /users/email/verify — 새 주소로 받은 번호. 맞으면 주소가 바뀐다
export const verifyChangedEmail = (code: string) =>
  BaseAxios.post('/users/email/verify', { code }).then(throwThen<UserResponseDto>).then(toUserResponse).catch(throwCatch)

// DELETE /users/email/pending — 보낸 번호도 못 쓰게
export const cancelChangeEmail = () => BaseAxios.delete('/users/email/pending').then(throwThen<Empty>).catch(throwCatch)

// POST /users/password/reset-request — 계정 유무와 상관없이 같은 메시지
export const requestPasswordReset = (email: string) =>
  BaseAxios.post('/users/password/reset-request', { email }).then(throwThen<{ message: string }>).catch(throwCatch)

// POST /users/password/reset — 실패 이유(틀림·만료·계정 없음)는 모두 같은 문구. 성공하면 서버가 이 계정의 모든 기기를 로그아웃
export const resetPassword = (email: string, code: string, password: string) =>
  BaseAxios.post('/users/password/reset', { email, code, password }).then(throwThen<Empty>).catch(throwCatch)

// POST /users/identification/find
export const findIdentification = (email: string) =>
  BaseAxios.post('/users/identification/find', { email }).then(throwThen<{ message: string }>).catch(throwCatch)

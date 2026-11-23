import { BaseAxios, throwCatch, throwThen } from '@/common/api/api.util'

// 백엔드: apps/core/cmd/supervisor/router/email.go — 가입 인증·이메일 변경·비밀번호 재설정·아이디 찾기 → REF-email.md
type Empty = Record<string, never>

// 로그인 응답 = 가입 이메일 인증 전
export const STATUS_NEED_VERIFY = 428

// POST /users/verify/resend — 인증 전 계정이 로그인 정보로 메일을 다시 받는다
export const resendVerify = (identification: string, password: string) => BaseAxios.post('/users/verify/resend', { identification, password })
.then(throwThen<Empty>).catch(throwCatch)

// POST /users/verify — 메일 링크의 토큰. signup = 가입 인증(아니면 이메일 변경 인증)
export const verifyEmail = (token: string) => BaseAxios.post('/users/verify', { token })
.then(throwThen<{ signup: boolean }>).catch(throwCatch)

// PUT /users/email — 새 주소로 인증 메일을 보낸다(링크를 열어야 바뀜)
export const changeEmail = (email: string) => BaseAxios.put('/users/email', { email })
.then(throwThen<Empty>).catch(throwCatch)

// POST /users/password/reset-request — 계정 유무와 상관없이 같은 메시지
export const requestPasswordReset = (email: string) => BaseAxios.post('/users/password/reset-request', { email })
.then(throwThen<{ message: string }>).catch(throwCatch)

// POST /users/password/reset — 성공하면 서버가 이 계정의 모든 기기를 로그아웃
export const resetPassword = (token: string, password: string) => BaseAxios.post('/users/password/reset', { token, password })
.then(throwThen<Empty>).catch(throwCatch)

// POST /users/identification/find
export const findIdentification = (email: string) => BaseAxios.post('/users/identification/find', { email })
.then(throwThen<{ message: string }>).catch(throwCatch)

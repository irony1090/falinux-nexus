import { BaseAxios, throwCatch, throwThen } from '@/common/api/api.util'

// 백엔드: apps/core/cmd/supervisor/router/user.go (group "/users")
// userResponse{identification, nickname, createdAt(unix sec), updatedAt(*unix sec), perms, email, emailVerified, signupPending, guest}

export type UserResponse = {
  id: number
  identification: string
  nickname: string
  createdAt: Date // unix sec (.Unix())
  updatedAt: Date | null // nullable
  perms: string[] // 계정 권한 이름 — 화면 메뉴 보이기용(인가는 서버)
  workerLimit: number // 등록할 수 있는 장비 이름 수 — REF-member.md
  email: string
  emailVerified: boolean
  signupPending: boolean // 가입 직후 이메일 인증 대기 — true면 로그인하지 않고 인증번호 화면 — REF-email.md
  guest: boolean // 초대 링크 손님(보기만, identification = "") — 회원 전용 API는 403
}
export type UserResponseDto = Omit<UserResponse, 'createdAt' | 'updatedAt'> & {
  createdAt: number
  updatedAt: number | null
}

// 로그인 아이디 · 공개 닉네임 따로, 둘 다 대소문자 무시 중복 금지
export type CreateUserRequest = {
  identification: string
  nickname: string
  email: string
  password: string
}

export type SignInRequest = {
  identification: string
  password: string
}

export const toUserResponse = (res: UserResponseDto): UserResponse => {
  const { createdAt, updatedAt, ...other } = res
  return {
    ...other,
    createdAt: new Date(createdAt * 1000),
    updatedAt: updatedAt && updatedAt !== 0 ? new Date(updatedAt * 1000) : null,
  }
}

// POST /users — 신규 계정 생성
export const createUser = (param: CreateUserRequest) =>
  BaseAxios.post('/users', param).then(throwThen<UserResponseDto>).then(toUserResponse).catch(throwCatch)

// POST /users/session — 로그인(세션 발급)
export const signIn = (param: SignInRequest) =>
  BaseAxios.post('/users/session', param).then(throwThen<UserResponseDto>).then(toUserResponse).catch(throwCatch)

// GET /users/session — 현재 세션 검증(미로그인=401)
export const checkSession = () => BaseAxios.get('/users/session').then(throwThen<UserResponseDto>).then(toUserResponse).catch(throwCatch)

// DELETE /users/session — 로그아웃(쿠키 만료 + 세션 행 삭제)
export const signOut = () => BaseAxios.delete('/users/session').then(throwThen<Record<string, never>>).catch(throwCatch)

// 계정 권한 이름(users.perms) — 서버 user.go와 같게
export const PERM_WORKER_MOVE = 'worker_move' // 전체 worker 주소 변경
export const PERM_ADMIN = 'admin' // 관리자 페이지
export const PERM_WORKER_REGISTER = 'worker_register' // 장비 이름 등록

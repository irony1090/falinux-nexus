/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string // 다른 출처 서버를 쓸 때만. 없으면 location.origin + /api
  readonly VITE_DEV_LOGIN_ID?: string // 개발 로그인 기본값(.env.development.local, git 제외)
  readonly VITE_DEV_LOGIN_PW?: string
}

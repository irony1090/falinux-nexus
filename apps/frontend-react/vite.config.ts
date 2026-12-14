import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv, type Plugin } from 'vite'

// 재발 방지: nginx가 30초 무통신 연결을 끊으면 vite 클라이언트가 페이지를 새로고침한다(Vue 프론트 vite.config.mts와 같은 방식).
const hmrKeepAlive = (ms: number): Plugin => ({
  name: 'hmr-keepalive',
  apply: 'serve',
  configureServer(server) {
    const timer = setInterval(() => server.ws.send('nexus:keepalive'), ms)
    server.httpServer?.on('close', () => clearInterval(timer))
  },
})

// 개발 서버 = 8021(strictPort). /api(소켓 /api/subscribe 포함)는 supervisor(8022)로 넘김 -> 같은 출처라 쿠키·CORS 문제 없음
// 격리 시험은 env로 바꿈: PORT(개발 서버 포트)·SUPERVISOR_URL(임시 DB에 붙은 supervisor, 예: 5051)

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), '')
  return {
    plugins: [react(), ...(env.HMR_CLIENT_PORT ? [hmrKeepAlive(20_000)] : [])],
    resolve: { alias: { '@': fileURLToPath(new URL('src', import.meta.url)) } },
    server: {
      host: '127.0.0.1',
      port: Number(env.PORT) || 8021,
      strictPort: true,
      hmr: env.HMR_CLIENT_PORT ? { clientPort: Number(env.HMR_CLIENT_PORT) } : undefined,
      proxy: {
        '/api': { target: env.SUPERVISOR_URL || 'http://127.0.0.1:8022', ws: true },
        '^/page/': { target: env.SUPERVISOR_URL || 'http://127.0.0.1:8022' }, // PP(공개 페이지) — 화면 라우터가 아니라 supervisor가 그림
      },
    },
  }
})

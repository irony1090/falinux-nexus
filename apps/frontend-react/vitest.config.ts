import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// board 시험은 순수 TS라 node 환경. 컴포넌트가 필요한 시험이 생기면 그때 환경을 나눈다
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('src', import.meta.url)) } },
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
})

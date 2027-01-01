// 격리 시험의 vite만 의존성 캐시를 따로 씀(f4-env.mjs의 F4_VITE_CACHE). 나머지 설정은 vite.config.ts 그대로
import { defineConfig, mergeConfig } from 'vite'
import base from '../../vite.config.ts'

export default defineConfig((env) => mergeConfig(base(env), { cacheDir: process.env.F4_VITE_CACHE }))

/**
 * router/index.ts
 *
 * Manual routes for ./src/pages/*.vue
 */

// Composables
import { createRouter, createWebHistory } from 'vue-router'
import { installAuthGuard } from './authGuard'
import { installLastBoard } from './lastBoard'

const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes: [
        // 보드(작업 공간): 기본 = `/`, 그 외 = `/w/{hash}` — REF-workspace.md "URL". meta.board = 헤더에 보드 메뉴 자리
        {
            path: '/',
            component: () => import('@/pages/index.vue'),
            meta: { board: true },
        },
        {
            path: '/w/:hash',
            component: () => import('@/pages/index.vue'),
            meta: { board: true },
        },
        {
            path: '/login',
            component: () => import('@/pages/Login.vue'),
            meta: { public: true },
        },
        // 회원 관리 — REF-member.md. meta.admin = 관리자만(아니면 보드로)
        {
            path: '/signup',
            component: () => import('@/pages/Signup.vue'),
            meta: { public: true },
        },
        // 아이디·비밀번호 찾기(비로그인) — REF-email.md
        {
            path: '/find',
            component: () => import('@/pages/Find.vue'),
            meta: { public: true },
        },
        {
            path: '/verify',    // 옛 메일 링크(번호-Q6(옛 링크 페이지)) — query 토큰은 버린다
            redirect: () => ({ path: '/login', query: {} }),
        },
        {
            path: '/reset',
            redirect: () => ({ path: '/find', query: {} }),
        },
        {
            path: '/devices',
            component: () => import('@/pages/Devices.vue'),
        },
        {
            path: '/admin',
            component: () => import('@/pages/Admin.vue'),
            meta: { admin: true },
        },
        // 업데이트 app(관리자 전용) — REF-update-deploy.md
        {
            path: '/updater',
            component: () => import('@/pages/Updater.vue'),
            meta: { admin: true },
        },
    ],
})

installAuthGuard(router)
installLastBoard(router)

export default router

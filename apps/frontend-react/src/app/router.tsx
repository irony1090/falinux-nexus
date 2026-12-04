import { createBrowserRouter, redirect } from 'react-router'
import { Find } from '../pages/Find'
import { Invite } from '../pages/Invite'
import { Login } from '../pages/Login'
import { Signup } from '../pages/Signup'
import { Table } from '../pages/Table'
import { AdminPage, DevicesPage, UpdaterPage } from '../pages/AdminPages'
import { adminLoader, memberLoader, openLoader, protectedLoader, publicLoader, type RouteHandle } from './authRoute'
import { RootLayout } from './RootLayout'

const isPublic: RouteHandle = { public: true }

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    HydrateFallback: () => null,
    children: [
      { path: '/', loader: protectedLoader, element: <Table /> },
      { path: '/b/:hash', loader: protectedLoader, element: <Table /> },
      { path: '/devices', loader: memberLoader, element: <DevicesPage /> },
      { path: '/admin', loader: adminLoader, element: <AdminPage /> },
      { path: '/updater', loader: adminLoader, element: <UpdaterPage /> },
      { path: '/login', loader: publicLoader, handle: isPublic, element: <Login /> },
      { path: '/signup', loader: publicLoader, handle: isPublic, element: <Signup /> },
      { path: '/find', loader: publicLoader, handle: isPublic, element: <Find /> },
      // 초대 링크: 로그인 없이도 열림(세션만 읽어 둠) — F5-6(초대 페이지)
      { path: '/invite/:token', loader: openLoader, handle: { open: true } satisfies RouteHandle, element: <Invite /> },
      // 옛 메일 링크 — query 토큰은 버린다
      { path: '/verify', loader: () => redirect('/login') },
      { path: '/reset', loader: () => redirect('/find') },
      { path: '*', loader: () => redirect('/') },
    ],
  },
])

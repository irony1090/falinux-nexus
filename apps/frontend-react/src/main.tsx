import '@fontsource-variable/noto-sans-kr'
import GlobalStyles from '@mui/material/GlobalStyles'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { bootstrap } from './app/bootstrap'
import { queryClient } from './common/api/queryClient'
import { router } from './app/router'
import { AppTheme } from './theme/AppTheme'

bootstrap()

// 문서 당김·튕김 막기(iOS는 가상 키보드가 뜰 때 문서를 밀어 올림) — REF-mobile-viewport.md
const globalStyles = <GlobalStyles styles={{ 'html, body': { overscrollBehavior: 'none' }, 'button, input, textarea, select': { fontFamily: 'inherit' } }} />

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AppTheme>
        {globalStyles}
        <RouterProvider router={router} />
      </AppTheme>
    </QueryClientProvider>
  </StrictMode>,
)

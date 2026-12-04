import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'
import { useSyncExternalStore, type ReactNode } from 'react'
import { useStoreSel } from '@/common/util/useStore'
import { settingsStore } from '@/feature/settings/settings.store'
import { themes } from './theme'
import type { Mode } from './tokens'

const DARK_QUERY = '(prefers-color-scheme: dark)'
const media = () => window.matchMedia(DARK_QUERY)
const subscribe = (cb: () => void) => {
  const m = media()
  m.addEventListener('change', cb)
  return () => m.removeEventListener('change', cb)
}
const systemDark = () => media().matches

// 테마 설정(두 겹 합친 값, 로그인 전 = 기본 system) + 시스템 밝기 -> MUI 테마
export function AppTheme({ children }: { children: ReactNode }) {
  const pref = useStoreSel(settingsStore, (s) => s.value.theme)
  const dark = useSyncExternalStore(subscribe, systemDark)
  const mode: Mode = pref === 'system' ? (dark ? 'dark' : 'light') : pref
  return (
    <ThemeProvider theme={themes[mode]}>
      <CssBaseline enableColorScheme />
      {children}
    </ThemeProvider>
  )
}

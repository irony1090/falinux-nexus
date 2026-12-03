import { createTheme } from '@mui/material/styles'
import { ALPHA, CARD, COLOR, corners, FONT_FAMILY, GLASS, KIND_COLOR, MONO_FAMILY, onA, PROCESS, RADII, RADIUS, SPACING_UNIT, WEIGHT } from './tokens'

declare module '@mui/material/styles' {
  interface Theme {
    opacityStep: typeof ALPHA
    glass: typeof GLASS
    process: typeof PROCESS
    color: typeof COLOR
    kind: typeof KIND_COLOR
    card: typeof CARD
    radii: typeof RADII
    mono: string
  }
  interface ThemeOptions {
    opacityStep?: typeof ALPHA
    glass?: typeof GLASS
    process?: typeof PROCESS
    color?: typeof COLOR
    kind?: typeof KIND_COLOR
    card?: typeof CARD
    radii?: typeof RADII
    mono?: string
  }
}

// 앱 전체 테마. 나중에 테마를 통째로 바꿀 때 tokens.ts와 이 파일만 고친다. 다크 테마는 아직 없음(BACKLOG)
export const theme = createTheme({
  spacing: SPACING_UNIT,
  shape: { borderRadius: RADIUS },
  palette: {
    primary: { main: COLOR.primary, dark: COLOR.primaryDark, contrastText: COLOR.onPrimary },
    secondary: { main: COLOR.secondary },
    error: { main: COLOR.error },
    info: { main: COLOR.info },
    success: { main: COLOR.success },
    warning: { main: COLOR.warning },
    text: { primary: onA(ALPHA.hi), secondary: onA(ALPHA.mid) },
    background: { default: COLOR.page, paper: COLOR.surface },
    divider: onA(ALPHA.line),
  },
  typography: {
    fontFamily: FONT_FAMILY,
    fontWeightLight: WEIGHT.light,
    fontWeightRegular: WEIGHT.regular,
    fontWeightMedium: WEIGHT.medium,
    fontWeightBold: WEIGHT.bold,
  },
  components: {
    MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { borderRadius: corners(RADII.btn), textTransform: 'none' } } },
    MuiOutlinedInput: { styleOverrides: { root: { borderRadius: corners(RADII.input) } } },
    MuiPopover: { styleOverrides: { paper: { borderRadius: corners(RADII.menu) } } },
    MuiMenu: { styleOverrides: { paper: { borderRadius: corners(RADII.menu) } } },
    MuiDialog: { styleOverrides: { paper: { borderRadius: corners(RADII.menu) } } },
  },
  opacityStep: ALPHA,
  glass: GLASS,
  process: PROCESS,
  color: COLOR,
  kind: KIND_COLOR,
  card: CARD,
  radii: RADII,
  mono: MONO_FAMILY,
})

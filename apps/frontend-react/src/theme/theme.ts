import { createTheme, type Theme } from '@mui/material/styles'
import { ALPHA, corners, FONT_FAMILY, GLASS, MONO_FAMILY, RADII, RADIUS, SPACING_UNIT, tokensOf, WEIGHT, type Mode, type Tokens } from './tokens'

declare module '@mui/material/styles' {
  interface Theme {
    opacityStep: typeof ALPHA
    glass: typeof GLASS
    process: Tokens['PROCESS']
    color: Tokens['COLOR']
    kind: Tokens['KIND_COLOR']
    card: Tokens['CARD']
    radii: typeof RADII
    mono: string
    onA: Tokens['onA']
  }
  interface ThemeOptions {
    opacityStep?: typeof ALPHA
    glass?: typeof GLASS
    process?: Tokens['PROCESS']
    color?: Tokens['COLOR']
    kind?: Tokens['KIND_COLOR']
    card?: Tokens['CARD']
    radii?: typeof RADII
    mono?: string
    onA?: Tokens['onA']
  }
}

// 앱 테마(밝게·어둡게). 테마를 통째로 바꿀 때 tokens.ts와 이 파일만 고친다
export const makeTheme = (mode: Mode) => {
  const { COLOR, KIND_COLOR, CARD, PROCESS, onA } = tokensOf(mode)
  return createTheme({
    spacing: SPACING_UNIT,
    shape: { borderRadius: RADIUS },
    palette: {
      mode,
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
      MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } }, // 어둡게에서 MUI가 씌우는 밝은 겹 끔(바탕은 아래 raised로)
      MuiPopover: { styleOverrides: { paper: { borderRadius: corners(RADII.menu), backgroundColor: COLOR.raised } } },
      MuiMenu: { styleOverrides: { paper: { borderRadius: corners(RADII.menu), backgroundColor: COLOR.raised } } },
      MuiDialog: { styleOverrides: { paper: { borderRadius: corners(RADII.menu), backgroundColor: COLOR.raised } } },
    },
    opacityStep: ALPHA,
    glass: GLASS,
    process: PROCESS,
    color: COLOR,
    kind: KIND_COLOR,
    card: CARD,
    radii: RADII,
    mono: MONO_FAMILY,
    onA,
  })
}

// 한 번만 만들어 둔다(테마 참조가 바뀌면 아래가 전부 다시 그려짐)
export const themes: Record<Mode, Theme> = { light: makeTheme('light'), dark: makeTheme('dark') }

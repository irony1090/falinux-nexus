// 스타일 값을 적는 유일한 곳(theme.ts와 함께). 컴포넌트는 숫자·색을 직접 쓰지 않고 theme에서 읽는다.
// 값 = Nexus(Vue·Vuetify 4) 테마 + 시안 가 v3(REF-react-rework-mock.md "확정된 모양 값"). F2(탁자·카드 틀)에서 community 색을 걷어 냄

// theme.spacing(1) = 8px (MUI 기본 단위). 4px = spacing(0.5)
export const SPACING_UNIT = 8

export const FONT_FAMILY = '"Noto Sans KR Variable", "Noto Sans KR", system-ui, sans-serif'
export const MONO_FAMILY = '"JetBrains Mono", ui-monospace, "D2Coding", Consolas, monospace'

export const WEIGHT = { light: 300, regular: 400, medium: 500, bold: 700 } as const

// 글자·테두리 투명도 단계(Vuetify high/medium emphasis·border)
export const ALPHA = { hi: 0.87, mid: 0.6, line: 0.12, faint: 0.07 } as const

export const RADIUS = 6 // MUI shape.borderRadius(sx 숫자 배수 기준)

// 터미널 안 색 — 앱 테마(밝게·어둡게)와 상관없이 고정
export const TERMINAL = { bg: '#10161E', fg: '#C8D3DF' } as const

export type Mode = 'light' | 'dark'

const ON: Record<Mode, string> = { light: '0, 0, 0', dark: '255, 255, 255' } // 글자·선의 바탕 색

// Vuetify 기본 + Nexus 등록 색(옛 Vue 프론트 plugins/vuetify.ts에서 옮김)
const LIGHT = {
  primary: '#1867C0', onPrimary: '#FFFFFF', primaryDark: '#1F5592',
  secondary: '#48A9A6',
  error: '#B00020', info: '#2196F3', success: '#4CAF50', warning: '#FB8C00',
  share: '#1F8F86', video: '#7B1FA2', // video = 탁자에서 새로 등록(12-01 사용자 "영상 = 보라")
  select: '#2E7D32', onSelect: '#FFFFFF', // 선택 모드 알약·고리(12-06 Q3(초록 색): success는 흰 글자 대비 2.8:1이라 따로)
  terminal: TERMINAL.bg, onTerminal: TERMINAL.fg,
  surface: '#FFFFFF', raised: '#FFFFFF', page: '#F3F5F8', // raised = 떠 있는 창·메뉴 바탕
  ground: '#E8ECF1', dot: 'rgba(20, 40, 70, 0.20)', // 탁자 바탕 + 단위 점
}
export type ColorSet = { readonly [K in keyof typeof LIGHT]: string }
const DARK: ColorSet = {
  primary: '#6EA8FE', onPrimary: '#0B1A2E', primaryDark: '#4A8AE8',
  secondary: '#54B6B2',
  error: '#CF6679', info: '#29B6F6', success: '#66BB6A', warning: '#FFA726',
  share: '#4FD1C5', video: '#BA68C8',
  select: '#66BB6A', onSelect: '#0B1A2E',
  terminal: TERMINAL.bg, onTerminal: TERMINAL.fg,
  surface: '#242B34', raised: '#2C343F', page: '#1B2027',
  ground: '#181D24', dot: 'rgba(200, 215, 235, 0.16)',
}
const COLORS: Record<Mode, ColorSet> = { light: LIGHT, dark: DARK }

const SHADOW: Record<Mode, string> = {
  light: '0 1px 2px rgba(0,0,0,.08), 0 6px 18px rgba(20,40,80,.10)',
  dark: '0 1px 2px rgba(0,0,0,.40), 0 6px 18px rgba(0,0,0,.35)',
}

// 대각선 둥글기 [왼쪽 위, 오른쪽 위, 오른쪽 아래, 왼쪽 아래](px)
export type Corners = readonly [number, number, number, number]
export const RADII = {
  card: [6, 6, 6, 6], btn: [6, 6, 6, 6], btnSm: [4, 4, 4, 4], input: [6, 6, 6, 6], menu: [8, 8, 8, 8], chip: [999, 999, 999, 999],
} as const satisfies Record<string, Corners>

export const corners = (c: Corners, add = 0) => c.map((v) => `${v + add}px`).join(' ')

export const CARD_HEAD = 32 // 카드 머리 띠 높이(시안 가 v3)

// 떠 있는 아래 줄 알약·축소 지도: 반투명 배경 투명도 + 뒤 흐림(px) + 그림자 단계(MUI shadows 번호)
export const GLASS = { alpha: 0.9, blur: 8, shadow: 2 } as const

const build = (mode: Mode) => {
  const onA = (a: number) => `rgba(${ON[mode]}, ${a})`
  const COLOR = COLORS[mode]
  return {
    COLOR,
    // 카드 종류 색(옛 TILE_KINDS 그대로 + 영상 보라, 모아 보기 = 보조 글자색)
    KIND_COLOR: { folder: COLOR.warning, device: COLOR.info, terminal: COLOR.primary, image: COLOR.success, video: COLOR.video, root: onA(ALPHA.mid), devinfo: COLOR.info, devnew: COLOR.success },
    // 카드: 머리 띠 높이·테두리, 끌 때 그림자
    CARD: { head: CARD_HEAD, border: onA(ALPHA.line), shadow: SHADOW[mode] },
    // 로그인·가입·찾기 카드(과정용 카드)
    PROCESS: { card: COLOR.surface, cardBorder: onA(ALPHA.line), head: onA(0.04) },
    onA,
  }
}
export type Tokens = ReturnType<typeof build>

const TOKENS: Record<Mode, Tokens> = { light: build('light'), dark: build('dark') }
export const tokensOf = (mode: Mode) => TOKENS[mode]

import { Box, Slider } from '@mui/material'
import { useEffect, useState } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { useStore } from '@/common/util/useStore'
import { Hint, Sec } from '@/feature/user/component/dialogParts'
import { setAccountSetting, setBrowserSetting, settingsStore, type BarAt, type TermGl, type ThemePref } from './settings.store'
import { isTouchDevice } from '@/feature/desk/baseZoom'
import { layered, ZOOM_PCT, type SettingKey } from './settings.util'

// 계정 창 "설정" 탭(F7-7b, 옛 Vue SettingsDialog): 묶음 두 개 = 계정 설정(모든 기기) / 이 브라우저에서만. 고르면 바로 적용
const BAR_AT: [BarAt, string][] = [
  ['top', '위'],
  ['bottom', '아래'],
]
// undefined = 계정 설정 따름(브라우저 값 지움)
const BAR_AT_HERE: [BarAt | undefined, string][] = [[undefined, '계정 따름'], ...BAR_AT]
const THEME: [ThemePref, string][] = [
  ['system', '시스템'],
  ['light', '밝게'],
  ['dark', '어둡게'],
]
const THEME_HERE: [ThemePref | undefined, string][] = [[undefined, '계정 따름'], ...THEME]
// 계정 겹이 없는 항목: undefined = 자동(값 지움)
const TERM_GL_HERE: [TermGl | undefined, string][] = [
  [undefined, '자동'],
  ['on', '켬'],
  ['off', '끔'],
]

export function SettingsPanel() {
  const { account, browser } = useStore(settingsStore)
  const touch = isTouchDevice(), zoomKey = touch ? 'baseZoomTouch' : 'baseZoomPc'
  return (
    <Box data-settings="" sx={{ pb: 1 }}>
      <Sec sub="모든 기기에 적용">계정 설정</Sec>
      <Row
        name="메뉴 줄 위치"
        hint={`폴더·장비 카드의 경로 줄을 붙일 곳${browser.tileBarAt ? " · 이 브라우저는 '이 브라우저에서만' 값을 씀" : ''}`}
        label="메뉴 줄 위치(계정)"
        setting="tileBarAt"
        scope="account"
        items={BAR_AT}
        cur={layered(account).tileBarAt} // 계정 값 ?? 기본(브라우저 값은 섞지 않음, 시험-F7-7-1)
        pick={(v) => v && void setAccountSetting('tileBarAt', v)}
      />
      <Row
        name="테마"
        hint={`화면 밝기(터미널 안은 그대로)${browser.theme ? " · 이 브라우저는 '이 브라우저에서만' 값을 씀" : ''}`}
        label="테마(계정)"
        setting="theme"
        scope="account"
        items={THEME}
        cur={layered(account).theme}
        pick={(v) => v && void setAccountSetting('theme', v)}
      />
      {/* BZ(기준 배율, vault REF-base-zoom.md): 기기 종류마다 하나 = 100% 걸림 대신 걸리는 배율 · 맞춤 상한 · 배율 알약 두 번 */}
      <ZoomRow name="기준 배율 · PC" hint={zoomHint('pc', !!browser.baseZoomPc)} label="기준 배율 PC(계정)" setting="baseZoomPc" scope="account" cur={layered(account).baseZoomPc} pick={(v) => v && void setAccountSetting('baseZoomPc', v)} />
      <ZoomRow name="기준 배율 · 터치" hint={zoomHint('touch', !!browser.baseZoomTouch)} label="기준 배율 터치(계정)" setting="baseZoomTouch" scope="account" cur={layered(account).baseZoomTouch} pick={(v) => v && void setAccountSetting('baseZoomTouch', v)} />
      <Sec sub="계정 설정보다 우선 · 로그아웃하면 지워짐">이 브라우저에서만</Sec>
      <Row name="메뉴 줄 위치" label="메뉴 줄 위치(이 브라우저)" setting="tileBarAt" scope="browser" items={BAR_AT_HERE} cur={browser.tileBarAt} pick={(v) => setBrowserSetting('tileBarAt', v)} />
      <Row name="테마" label="테마(이 브라우저)" setting="theme" scope="browser" items={THEME_HERE} cur={browser.theme} pick={(v) => setBrowserSetting('theme', v)} />
      <Row
        name="터미널 그리기"
        hint="그래픽 가속(WebGL)으로 그려 화면이 덜 버벅임 · 자동 = 그래픽 가속이 되는 기기는 켬"
        label="터미널 그리기(이 브라우저)"
        setting="termGl"
        scope="browser"
        items={TERM_GL_HERE}
        cur={browser.termGl === 'auto' ? undefined : browser.termGl}
        pick={(v) => setBrowserSetting('termGl', v)}
      />
      <ZoomRow
        name={`기준 배율 · ${touch ? '터치' : 'PC'}`}
        hint="이 기기 종류의 기준 배율만 · 계정 따름 = 위 계정 값"
        label={`기준 배율 ${touch ? '터치' : 'PC'}(이 브라우저)`}
        setting={zoomKey}
        scope="browser"
        cur={browser[zoomKey]}
        shown={layered(browser, account)[zoomKey]}
        pick={(v) => setBrowserSetting(zoomKey, v)}
      />
    </Box>
  )
}

function Row<T>({ name, hint, label, setting, scope, items, cur, pick }: { name: string; hint?: string; label: string; setting: SettingKey; scope: string; items: [T, string][]; cur: T; pick(v: T): void }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 0.75, pl: 3 }}>
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        <Box sx={{ fontSize: 13, fontWeight: 500 }}>{name}</Box>
        {hint && <Hint>{hint}</Hint>}
      </Box>
      {/* 창 오른쪽 벽에 붙는 묶음(찰떡) */}
      <CtGroup edge="r" role="group" aria-label={label} data-setting={setting} data-scope={scope}>
        {items.map(([v, text]) => (
          <CtSeg key={text} data-value={v ?? 'inherit'} aria-pressed={cur === v} tone={cur === v ? 'primary' : 'plain'} onClick={() => pick(v)}>
            {text}
          </CtSeg>
        ))}
      </CtGroup>
    </Box>
  )
}

const zoomHint = (kind: 'pc' | 'touch', here: boolean) =>
  `${kind === 'pc' ? '마우스 기기' : '폰·태블릿 등 터치 기기'}에서 확대가 걸리는 배율 · 맞춤·배율 알약 두 번의 배율${(kind === 'touch') === isTouchDevice() ? ' · 이 기기' : ''}${here ? " · 이 브라우저는 '이 브라우저에서만' 값을 씀" : ''}`

// BZ 슬라이더 줄: 끄는 동안은 화면 값만, 놓을 때 저장(계정 = 서버 PUT 한 번). cur undefined = 계정 따름(브라우저 겹), shown = 그때 보일 값
function ZoomRow({ name, hint, label, setting, scope, cur, shown, pick }: { name: string; hint: string; label: string; setting: SettingKey; scope: string; cur: number | undefined; shown?: number; pick(v: number | undefined): void }) {
  const val = cur ?? shown ?? ZOOM_PCT.min
  const [drag, setDrag] = useState<number | null>(null)
  useEffect(() => setDrag(null), [val])
  const now = drag ?? val
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 0.75, pl: 3 }}>
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        <Box sx={{ fontSize: 13, fontWeight: 500 }}>{name}</Box>
        <Hint>{hint}</Hint>
      </Box>
      <Box data-setting={setting} data-scope={scope} sx={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Slider
          size="small" aria-label={label} min={ZOOM_PCT.min} max={ZOOM_PCT.max} step={ZOOM_PCT.step} value={now}
          valueLabelDisplay="auto" valueLabelFormat={(v) => `${v}%`}
          onChange={(_, v) => setDrag(v as number)}
          onChangeCommitted={(_, v) => pick(v as number)}
          sx={{ width: 140, opacity: cur === undefined && scope === 'browser' && drag === null ? 0.5 : 1 }}
        />
        <Box data-zoom-pct={now} sx={{ width: 40, fontSize: 13, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{now}%</Box>
        {/* 찰떡: 창 오른쪽 벽에 붙는 묶음. 계정 겹은 늘 값이 있어 단추 없음 */}
        {scope === 'browser' ? (
          <CtGroup edge="r" role="group" aria-label={`${label} 계정 따름`}>
            <CtSeg data-value="inherit" aria-pressed={cur === undefined} tone={cur === undefined ? 'primary' : 'plain'} onClick={() => pick(undefined)}>
              계정 따름
            </CtSeg>
          </CtGroup>
        ) : (
          <Box sx={{ width: 4 }} />
        )}
      </Box>
    </Box>
  )
}

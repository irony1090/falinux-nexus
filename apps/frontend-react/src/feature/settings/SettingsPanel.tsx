import { Box } from '@mui/material'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { useStore } from '@/common/util/useStore'
import { Hint, Sec } from '@/feature/user/component/dialogParts'
import { setAccountSetting, setBrowserSetting, settingsStore, type BarAt } from './settings.store'
import { layered } from './settings.util'

// 계정 창 "설정" 탭(F7-7b, 옛 Vue SettingsDialog): 묶음 두 개 = 계정 설정(모든 기기) / 이 브라우저에서만. 고르면 바로 적용
const BAR_AT: [BarAt, string][] = [
  ['top', '위'],
  ['bottom', '아래'],
]
// undefined = 계정 설정 따름(브라우저 값 지움)
const BAR_AT_HERE: [BarAt | undefined, string][] = [[undefined, '계정 따름'], ...BAR_AT]

export function SettingsPanel() {
  const { account, browser } = useStore(settingsStore)
  return (
    <Box data-settings="" sx={{ pb: 1 }}>
      <Sec sub="모든 기기에 적용">계정 설정</Sec>
      <Row
        name="메뉴 줄 위치"
        hint={`폴더·장비 카드의 경로 줄을 붙일 곳${browser.tileBarAt ? " · 이 브라우저는 '이 브라우저에서만' 값을 씀" : ''}`}
        label="메뉴 줄 위치(계정)"
        scope="account"
        items={BAR_AT}
        cur={layered(account).tileBarAt} // 계정 값 ?? 기본(브라우저 값은 섞지 않음, 시험-F7-7-1)
        pick={(v) => v && void setAccountSetting('tileBarAt', v)}
      />
      <Sec sub="계정 설정보다 우선 · 로그아웃하면 지워짐">이 브라우저에서만</Sec>
      <Row name="메뉴 줄 위치" label="메뉴 줄 위치(이 브라우저)" scope="browser" items={BAR_AT_HERE} cur={browser.tileBarAt} pick={(v) => setBrowserSetting('tileBarAt', v)} />
    </Box>
  )
}

function Row<T>({ name, hint, label, scope, items, cur, pick }: { name: string; hint?: string; label: string; scope: string; items: [T, string][]; cur: T; pick(v: T): void }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 0.75, pl: 3 }}>
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.25 }}>
        <Box sx={{ fontSize: 13, fontWeight: 500 }}>{name}</Box>
        {hint && <Hint>{hint}</Hint>}
      </Box>
      {/* 창 오른쪽 벽에 붙는 묶음(찰떡) */}
      <CtGroup edge="r" role="group" aria-label={label} data-setting="tileBarAt" data-scope={scope}>
        {items.map(([v, text]) => (
          <CtSeg key={text} data-value={v ?? 'inherit'} aria-pressed={cur === v} tone={cur === v ? 'primary' : 'plain'} onClick={() => pick(v)}>
            {text}
          </CtSeg>
        ))}
      </CtGroup>
    </Box>
  )
}

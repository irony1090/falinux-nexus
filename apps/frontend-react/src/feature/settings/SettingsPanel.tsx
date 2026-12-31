import { Box, Slider } from '@mui/material'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { useStore } from '@/common/util/useStore'
import { Sec } from '@/feature/user/component/dialogParts'
import { isTouchDevice } from '@/feature/desk/baseZoom'
import { assignKey, blockedBy, clashing, judgeKey, keyName, MODE_KEYS_INIT, ROLES, type ModeKey, type ModeRole } from '@/feature/desk/modeKeys'
import { setAccountSetting, setBrowserSetting, settingsStore, type BarAt, type SettingKey, type Settings, type TermGl, type ThemePref } from './settings.store'
import { layered, ZOOM_PCT } from './settings.util'

// 계정 창 "설정" 탭(vault REF-shortcuts.md "C"): 맨 위 [모든 기기 | 이 브라우저만] = 고른 값을 어디에 저장할지, 그 아래 주제별 묶음. 고르면 바로 적용
type Scope = 'account' | 'browser'
const BAR_AT: [BarAt, string][] = [
  ['top', '위'],
  ['bottom', '아래'],
]
const THEME: [ThemePref, string][] = [
  ['system', '시스템'],
  ['light', '밝게'],
  ['dark', '어둡게'],
]
// 계정 겹이 없는 항목: undefined = 자동(값 지움)
const TERM_GL: [TermGl | undefined, string][] = [
  [undefined, '자동'],
  ['on', '켬'],
  ['off', '끔'],
]
const nameIn = <T,>(items: [T, string][]) => (v: T) => items.find((i) => i[0] === v)?.[1] ?? ''
const pct = (v: number) => `${v}%`

export function SettingsPanel() {
  const [scope, setScope] = useState<Scope>('account')
  const { browser } = useStore(settingsStore)
  const touch = isTouchDevice(), here = scope === 'browser'
  return (
    <Box data-settings="" data-settings-scope={scope} sx={{ pb: 1 }}>
      <Box sx={(t) => ({ py: 1, borderTop: `1px solid ${t.palette.divider}`, borderBottom: `1px solid ${t.palette.divider}` })}>
        <RowBox name="적용할 곳" bold hint={here ? '계정 설정보다 우선 · 로그아웃하면 지워짐' : '이 계정으로 로그인한 모든 기기에 적용'}>
          <CtGroup edge="r" role="group" aria-label="적용할 곳" data-scope-pick="">
            {([['account', '모든 기기'], ['browser', '이 브라우저만']] as const).map(([v, text]) => (
              <CtSeg key={v} data-value={v} aria-pressed={scope === v} tone={scope === v ? 'primary' : 'plain'} onClick={() => setScope(v)}>
                {text}
              </CtSeg>
            ))}
          </CtGroup>
        </RowBox>
      </Box>
      <Sec>화면</Sec>
      <PickRow scope={scope} setting="theme" name="테마" hint="터미널 안은 그대로" items={THEME} />
      <PickRow scope={scope} setting="tileBarAt" name="메뉴 줄 위치" hint="폴더·장비 카드의 경로 줄을 붙일 곳" items={BAR_AT} />
      <Sec>탁자</Sec>
      {/* BZ(기준 배율, vault REF-base-zoom.md): 기기 종류마다 하나 = 확대가 걸리는 배율 · 맞춤 상한 · 배율 알약 두 번. 이 브라우저만 = 이 기기 종류 것 하나 */}
      {(!here || !touch) && <ZoomRow scope={scope} setting="baseZoomPc" name="PC 기준 배율" hint="마우스 기기에서 확대가 걸리는 배율" />}
      {(!here || touch) && <ZoomRow scope={scope} setting="baseZoomTouch" name="터치 기준 배율" hint="폰·태블릿에서 확대가 걸리는 배율" />}
      <Sec>단축키</Sec>
      <KeyRows key={scope} scope={scope} view={touch} />
      {!touch && <FixedKeys />}
      <Sec sub="늘 이 브라우저에만 적용">터미널</Sec>
      <RowBox name="터미널 그리기" hint="그래픽 가속으로 덜 버벅임 · 자동 = 되는 기기만">
        <Segs label="터미널 그리기(이 브라우저)" setting="termGl" scope="browser" items={TERM_GL} cur={browser.termGl === 'auto' ? undefined : browser.termGl} pick={(v) => setBrowserSetting('termGl', v)} />
      </RowBox>
    </Box>
  )
}

// 한 줄: 이름 + 오른쪽 벽에 붙는 묶음(찰떡), 안내는 줄 아래(폰에서 단추와 안 부딪침)
type Tone = 'mid' | 'on' | 'err'
const HINT_COLOR = { mid: 'text.secondary', on: 'primary.main', err: 'error.main' } as const
function RowBox({ name, bold, hint, tone = 'mid', children }: { name: string; bold?: boolean; hint?: ReactNode; tone?: Tone; children: ReactNode }) {
  return (
    <Box data-setting-row="" sx={{ py: 0.75, pl: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, minHeight: 28 }}>
        <Box sx={{ flex: '1 0 auto', fontSize: 13, fontWeight: bold ? 700 : 500 }}>{name}</Box>
        {children}
      </Box>
      {hint && (
        <Box data-setting-hint={tone} role={tone === 'mid' ? undefined : 'status'} sx={{ pt: 0.25, pr: 3, fontSize: 12, lineHeight: '17px', overflowWrap: 'anywhere', color: HINT_COLOR[tone] }}>
          {hint}
        </Box>
      )}
    </Box>
  )
}

// 지금 고른 곳(scope)에서 이 항목의 값·안내·저장. 모든 기기 = 계정 값만 보임(브라우저 값을 섞지 않음, 시험-F7-7-1)
function useSetting<K extends SettingKey>(scope: Scope, k: K, base: string, show: (v: Settings[K]) => string) {
  const { account, browser } = useStore(settingsStore)
  const here = scope === 'browser', mine = browser[k] as Settings[K] | undefined, own = mine !== undefined
  const acc = layered(account)[k]
  const hint = !own ? base : here ? `이 브라우저에서 따로 정함 · 계정 값은 ${show(acc)}` : `이 브라우저는 따로 정한 값(${show(mine)})을 쓰는 중`
  return {
    value: here && own ? mine : acc,
    via: here && !own, // 계정 값을 따르는 중(옅은 파란색)
    back: here && own, // [계정 따름] 칸을 보임
    hint: { hint, tone: own ? ('on' as const) : ('mid' as const) },
    put: (v: Settings[K]) => (here ? setBrowserSetting(k, v) : void setAccountSetting(k, v)),
    drop: () => setBrowserSetting(k, undefined),
  }
}

function Segs<T extends string | undefined>({ label, setting, scope, items, cur, via, onBack, pick }: { label: string; setting: SettingKey; scope: Scope; items: [T, string][]; cur: T; via?: boolean; onBack?(): void; pick(v: T): void }) {
  return (
    <CtGroup edge="r" role="group" aria-label={label} data-setting={setting} data-scope={scope} data-via={via ? '' : undefined}>
      {onBack && <BackSeg onClick={onBack} />}
      {items.map(([v, text]) => (
        <CtSeg key={text} data-value={v ?? 'inherit'} aria-pressed={cur === v} tone={cur !== v ? 'plain' : via ? 'accent' : 'primary'} onClick={() => pick(v)}>
          {text}
        </CtSeg>
      ))}
    </CtGroup>
  )
}

const BackSeg = ({ onClick, value = 'inherit', text = '계정 따름' }: { onClick(): void; value?: string; text?: string }) => (
  <CtSeg data-value={value} onClick={onClick} sx={{ color: 'primary.main' }}>
    {text}
  </CtSeg>
)
const scopeName = (s: Scope) => (s === 'browser' ? '이 브라우저' : '계정')

function PickRow<K extends 'theme' | 'tileBarAt'>({ scope, setting, name, hint, items }: { scope: Scope; setting: K; name: string; hint: string; items: [Settings[K], string][] }) {
  const s = useSetting(scope, setting, hint, nameIn(items))
  return (
    <RowBox name={name} {...s.hint}>
      <Segs label={`${name}(${scopeName(scope)})`} setting={setting} scope={scope} items={items} cur={s.value} via={s.via} onBack={s.back ? s.drop : undefined} pick={s.put} />
    </RowBox>
  )
}

// 슬라이더 줄: 끄는 동안은 화면 값만, 놓을 때 저장(계정 = 서버 PUT 한 번)
function ZoomRow({ scope, setting, name, hint }: { scope: Scope; setting: 'baseZoomPc' | 'baseZoomTouch'; name: string; hint: string }) {
  const s = useSetting(scope, setting, hint, pct)
  const [drag, setDrag] = useState<number | null>(null)
  useEffect(() => setDrag(null), [s.value, scope])
  const now = drag ?? s.value
  return (
    <RowBox name={name} {...s.hint}>
      <Box data-setting={setting} data-scope={scope} data-via={s.via ? '' : undefined} sx={{ flex: '0 1 auto', minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Slider
          size="small" aria-label={`${name}(${scopeName(scope)})`} min={ZOOM_PCT.min} max={ZOOM_PCT.max} step={ZOOM_PCT.step} value={now}
          valueLabelDisplay="auto" valueLabelFormat={pct}
          onChange={(_, v) => setDrag(v as number)}
          onChangeCommitted={(_, v) => s.put(v as number)}
          sx={{ flex: '0 1 140px', width: 140, minWidth: 56, opacity: s.via && drag === null ? 0.5 : 1 }}
        />
        <CtGroup edge="r">
          {s.back && <BackSeg onClick={s.drop} />}
          <CtSeg data-zoom-pct={now} tone={s.via ? 'accent' : 'plain'} sx={{ minWidth: 52, fontVariantNumeric: 'tabular-nums' }}>
            {pct(now)}
          </CtSeg>
        </CtGroup>
      </Box>
    </RowBox>
  )
}

// ---- 모드 키(vault REF-shortcuts.md "A"): 칸을 누르고 키 하나를 눌러 등록. view = 보기만(터치 기기) ----
const ROLE_KEY = { move: 'moveKey', sel: 'selKey', foot: 'footKey' } as const
const ROLE_NAME = { move: '이동 모드 키', sel: '선택 모드 키', foot: '아래 알약 키' } as const
type Msg = { role: ModeRole; text: string; err?: boolean }

function KeyRows({ scope, view }: { scope: Scope; view: boolean }) {
  const move = useSetting(scope, 'moveKey', '길게 또는 두 번 = 이동 모드 · 누른 채 끌기 = 잠깐 이동', keyName)
  const sel = useSetting(scope, 'selKey', '길게 또는 두 번 = 선택 모드', keyName)
  const foot = useSetting(scope, 'footKey', '길게 또는 두 번 = 화면 아래 알약(탁자·알림·계정)으로 · 한 번 = 돌아가기', keyName)
  const rows = { move, sel, foot }
  const cur = { move: move.value, sel: sel.value, foot: foot.value }
  const [cap, setCap] = useState<ModeRole | null>(null)
  const [msg, setMsg] = useState<Msg | null>(null)

  const save = (role: ModeRole, key: ModeKey, note = '') => {
    const { patch, swapped } = assignKey(cur, role, key)
    for (const r of ROLES) if (patch[r] !== undefined) rows[r].put(patch[r])
    setCap(null)
    const text = swapped.map((r) => (patch[r] === 'none' ? `${ROLE_NAME[r]}는 사용 안 함이 됐습니다` : `${ROLE_NAME[r]}와 맞바꿨습니다`)).join(' · ') || note
    setMsg(text ? { role, text } : null)
  }
  // 계정 값으로 돌아간 키가 다른 역할의 이 브라우저 값과 겹치면 그 역할도 계정 값으로
  const drop = (role: ModeRole) => {
    const { account, browser } = settingsStore.get()
    const next = layered({ ...browser, [ROLE_KEY[role]]: undefined }, account)
    for (const r of [role, ...clashing({ move: next.moveKey, sel: next.selKey, foot: next.footKey }, role)]) rows[r].drop()
    setMsg(null)
  }

  const saveRef = useLatest(save)
  useEffect(() => {
    if (!cap) return
    // 창 capture에서 끊음: Esc가 창을 닫거나 누른 키가 단추·브라우저로 가지 않게
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.type === 'keyup' || e.repeat) return
      if (e.code === 'Escape') return void (setCap(null), setMsg(null))
      const r = judgeKey(e.code)
      if ('err' in r) setMsg({ role: cap, text: r.err, err: true })
      else saveRef.current(cap, r.key, r.note)
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keyup', onKey, true)
    }
  }, [cap, saveRef])

  const row = (role: ModeRole) => {
    const s = rows[role], on = cap === role, m = msg?.role === role ? msg : null, by = blockedBy(cur, role)
    const hint: { hint: string; tone: Tone } = view
      ? { hint: '키보드가 있는 기기에서 바꿉니다', tone: 'mid' }
      : m ? { hint: m.text, tone: m.err ? 'err' : 'on' }
      : on ? { hint: '길게·두 번 누를 키 하나를 누르세요 · Esc = 취소', tone: 'mid' }
      : by ? { hint: `${ROLE_NAME[by]}와 같아 작동하지 않습니다. 다른 키로 바꾸세요`, tone: 'err' }
      : s.hint
    return (
      <RowBox name={ROLE_NAME[role]} {...hint}>
        <CtGroup edge="r" role="group" aria-label={`${ROLE_NAME[role]}(${scopeName(scope)})`} data-setting={ROLE_KEY[role]} data-scope={scope} data-via={s.via ? '' : undefined}>
          {view ? null : on ? (
            <>
              <CtSeg data-value="cancel" onClick={() => (setCap(null), setMsg(null))}>취소</CtSeg>
              <CtSeg data-value="none" onClick={() => save(role, 'none')}>사용 안 함</CtSeg>
            </>
          ) : (
            <>
              {s.back && <BackSeg onClick={() => drop(role)} />}
              {scope === 'account' && s.value !== MODE_KEYS_INIT[role] && <BackSeg value="default" text="기본값" onClick={() => save(role, MODE_KEYS_INIT[role])} />}
            </>
          )}
          <CtSeg
            data-key={s.value}
            data-capture={on ? '' : undefined}
            aria-pressed={view ? undefined : on}
            tone={on ? 'primary' : s.via ? 'accent' : 'plain'}
            onClick={view ? undefined : () => (setCap(role), setMsg(null))}
          >
            {on ? '키를 누르세요…' : keyName(s.value)}
          </CtSeg>
        </CtGroup>
      </RowBox>
    )
  }
  return (
    <>
      {row('move')}
      {row('sel')}
      {row('foot')}
    </>
  )
}

function useLatest<T>(v: T) {
  const [ref] = useState(() => ({ current: v }))
  ref.current = v
  return ref
}

// 설정과 상관없이 늘 같은 키
const FIXED: [string, [string[], string][]][] = [
  ['디렉토리 카드를 골랐을 때', [
    [['← ↑ ↓ →'], '파일 포커스 이동'],
    [['Enter'], '포커스한 항목 열기'],
    [['Ctrl', '← →'], '뒤로 · 앞으로'],
    [['Ctrl', '↑'], '상위 폴더'],
    [['Ctrl', '↓'], '경로 입력(Ctrl+L도 같음)'],
  ]],
  ['화면 아래 알약에 포커스했을 때', [
    [['← →'], '옆 알약'],
    [['↑'], '열기(Enter도 같음)'],
    [['↓'], '탁자로 돌아가기(Esc도 같음)'],
  ]],
  ['탁자', [
    [['Ctrl', '휠'], '확대 · 축소'],
    [['이동 모드 키', '← ↑ ↓ →'], '그 방향의 가까운 카드'],
    [['이동 모드 키', 'PgUp PgDn'], '이전 · 앞으로 포커스한 카드'],
    [['이동 모드 키', 'Home End'], '모아 보기 카드 · 가장 최근 카드'],
  ]],
]
function FixedKeys() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <RowBox name="고정 단축키">
        <CtGroup edge="r">
          <CtSeg data-act="fixed-keys" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? '접기' : '보기'}
          </CtSeg>
        </CtGroup>
      </RowBox>
      {open && (
        <Box data-fixed-keys="" sx={{ mx: 3, mb: 0.75, display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', columnGap: 1.75, fontSize: 12, lineHeight: '24px', color: 'text.secondary' }}>
          {FIXED.map(([title, rows]) => (
            <Fragment key={title}>
              <Box sx={{ gridColumn: '1 / -1', fontWeight: 700 }}>{title}</Box>
              {rows.map(([keys, text]) => (
                <Fragment key={text}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    {keys.map((k) => (
                      <Box key={k} component="kbd" sx={(t) => ({ px: 0.75, font: 'inherit', fontSize: 11, lineHeight: '18px', whiteSpace: 'nowrap', border: `1px solid ${t.palette.divider}`, borderRadius: '4px', bgcolor: 'action.hover' })}>
                        {k}
                      </Box>
                    ))}
                  </Box>
                  <Box>{text}</Box>
                </Fragment>
              ))}
            </Fragment>
          ))}
        </Box>
      )}
    </>
  )
}

import { Box, ButtonBase, InputBase, ListItemIcon, ListItemText, Menu, MenuItem, Typography, type Theme } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiCheck, mdiChevronDown, mdiChevronRight, mdiContentCopy, mdiDotsVertical, mdiDragVertical, mdiPencilOutline, mdiPlus, mdiTrashCanOutline } from '@mdi/js'
import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import type { Card } from '@/feature/desk/api/desk.api'
import { runOn } from '@/feature/desk/cardActs'
import { ask, Empty, ErrorLine } from '@/feature/member/component/parts'
import { addEnvVar, copyEnvPreset, createEnvPreset, deleteEnvPreset, deleteEnvVar, orderEnvPresets, patchEnvPreset, patchEnvVar, type EnvDevice, type EnvPreset, type EnvVar } from './env.api'
import { cache, useEnvDevices, useEnvPresets } from './env.queries'
import { checkNewVarName, checkPresetName, checkVarValue, defaultIds, deviceName, devicesHaving, mergeEnv, moveId, PRESET_MAX, VAR_MAX, type EnvRow } from './env.util'
import { EnvTextDialog } from './EnvTextDialog'

// 모아 보기 카드 `환경 변수` 탭(시안 ①, vault REF-user-env.md): 프리셋 목록(위쪽이 이김, 끌어서 순서) · 펼치면 변수 줄 + 추가 줄 · 맨 아래 요약

type Dlg = { type: 'new' } | { type: 'rename'; p: EnvPreset } | { type: 'value'; v: EnvVar } | null

const opened = new Map<number, number[]>() // 카드별 펼친 프리셋(탭을 바꿔도 유지)
const offTitleSx = { '&.Mui-disabled': { pointerEvents: 'auto', cursor: 'default' } } as const
const cut = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const

export function EnvTab({ card }: { card: Card }) {
  const q = useEnvPresets()
  const devQ = useEnvDevices()
  const presets = useMemo(() => q.data ?? [], [q.data])
  const devices = useMemo(() => devQ.data ?? [], [devQ.data])
  const [dlg, setDlg] = useState<Dlg>(null)
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set(opened.get(card.id)))
  useEffect(() => void opened.set(card.id, [...open]), [card.id, open])
  const toggleOpen = (id: number) =>
    setOpen((s) => {
      const next = new Set(s)
      if (!next.delete(id)) next.add(id)
      return next
    })

  // 줄 표시 = 목록 전체 기준(위쪽이 이김), 요약 = 그냥 실행(기본 프리셋)
  const plain = useMemo(() => mergeEnv(presets, defaultIds(presets), devices), [presets, devices])
  // 가려짐 = 그냥 실행(기본 프리셋끼리, 위쪽이 이김) 기준. 기본 아닌 프리셋은 고를 때마다 달라서 꺼짐·장비 경고만
  const rows = useMemo(() => {
    const m = new Map(plain.rows.map((r) => [r.v.id, r]))
    for (const p of presets) if (!p.isDefault) for (const r of mergeEnv([p], new Set([p.id]), devices).rows) m.set(r.v.id, r)
    return m
  }, [plain, presets, devices])

  // ===== 끌어서 순서 바꾸기(손잡이만, 놓으면 저장) =====
  const listEl = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: number; order: number[] } | null>(null)
  const shown = drag ? drag.order.map((id) => presets.find((p) => p.id === id)!).filter(Boolean) : presets
  const onDragStart = (e: ReactPointerEvent<HTMLElement>, id: number) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    setDrag({ id, order: presets.map((p) => p.id) })
  }
  const onDragMove = (e: { clientY: number }) => {
    if (!drag || !listEl.current) return
    // 끄는 것을 뺀 나머지 프리셋의 가운데보다 위면 그 앞(가운데 기준 = 자리를 바꿔도 다시 튀지 않음)
    let before: number | null = null
    for (const el of listEl.current.querySelectorAll<HTMLElement>('[data-preset-id]')) {
      const id = Number(el.dataset.presetId)
      if (id === drag.id) continue
      const r = el.getBoundingClientRect()
      if (e.clientY < r.top + r.height / 2) {
        before = id
        break
      }
    }
    const order = moveId(drag.order, drag.id, before)
    if (order.join() !== drag.order.join()) setDrag({ ...drag, order })
  }
  const onDragEnd = () => {
    if (!drag) return
    const { order } = drag
    setDrag(null)
    if (order.join() === presets.map((p) => p.id).join()) return
    cache.setAll(order.map((id) => presets.find((p) => p.id === id)!))
    void runOn(card.id, () => orderEnvPresets(order)).then((list) => (list ? cache.setAll(list) : cache.reload()))
  }
  // 재발 방지: 손잡이 setPointerCapture는 아래로 끌 때 React가 끄는 줄을 다시 끼우며 풀려 pointerup을 놓쳤다(f9 tab 12-06).
  // 끄는 동안은 window에서 받는다 — 핸들러는 ref로 늘 최신 상태를 본다
  const dragFns = useRef({ move: onDragMove, end: onDragEnd })
  dragFns.current = { move: onDragMove, end: onDragEnd }
  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    const move = (e: PointerEvent) => dragFns.current.move(e)
    const end = () => dragFns.current.end()
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
  }, [dragging])

  // ===== 동작 =====
  const addPreset = async (name: string) => {
    const p = await runOn(card.id, () => createEnvPreset(name.trim()))
    if (!p) return
    cache.addPreset(p)
    setOpen((s) => new Set(s).add(p.id))
    setDlg(null)
  }
  const rename = async (p: EnvPreset, name: string) => {
    const r = await runOn(card.id, () => patchEnvPreset(p.id, { name: name.trim() }))
    if (!r) return
    cache.putPreset(r)
    setDlg(null)
  }
  const copy = async (p: EnvPreset) => {
    const r = await runOn(card.id, () => copyEnvPreset(p.id))
    if (r) void cache.reload() // 자리 = 원본 바로 아래(서버 순서를 다시 읽음)
  }
  const removePreset = async (p: EnvPreset) => {
    if (!(await ask('프리셋 삭제', [`"${p.name}" 프리셋과 변수 ${p.vars.length}개를 지웁니다.`], '삭제', 'error'))) return
    if ((await runOn(card.id, () => deleteEnvPreset(p.id).then(() => true))) !== undefined) cache.removePreset(p.id)
  }
  const toggleDefault = async (p: EnvPreset) => {
    const r = await runOn(card.id, () => patchEnvPreset(p.id, { isDefault: !p.isDefault }))
    if (r) cache.putPreset(r)
  }
  const toggleVar = async (v: EnvVar) => {
    const r = await runOn(card.id, () => patchEnvVar(v.id, { enabled: !v.enabled }))
    if (r) cache.putVar(r)
  }
  const editValue = async (v: EnvVar, value: string) => {
    const r = await runOn(card.id, () => patchEnvVar(v.id, { value }))
    if (!r) return
    cache.putVar(r)
    setDlg(null)
  }
  const removeVar = async (v: EnvVar) => {
    if (!(await ask('변수 삭제', [`${v.name} 변수를 지웁니다.`], '삭제', 'error'))) return
    if ((await runOn(card.id, () => deleteEnvVar(v.id).then(() => true))) !== undefined) cache.removeVar(v.id)
  }
  const addVar = async (p: EnvPreset, name: string, value: string) => {
    const v = await runOn(card.id, () => addEnvVar(p.id, { name, value }))
    if (v) cache.addVar(p.id, v)
    return !!v
  }

  const full = presets.length >= PRESET_MAX
  return (
    <Box data-env-tab="" sx={{ height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <Box sx={{ flex: 'none', display: 'flex', alignItems: 'stretch', height: 36, borderBottom: 1, borderColor: 'divider' }}>
        <Typography data-env-count={presets.length} sx={{ ...cut, flex: 1, minWidth: 0, alignSelf: 'center', pl: 1.5, pr: 0.5, fontSize: 12, color: 'text.secondary' }}>
          프리셋 {presets.length} · 위쪽이 이김
        </Typography>
        <CtGroup edge="r" sx={{ height: 'auto' }}>
          <CtSeg tone="primary" data-act="add-preset" disabled={full || !q.data} title={full ? `프리셋은 ${PRESET_MAX}개까지입니다` : '새 프리셋'} onClick={() => setDlg({ type: 'new' })} sx={offTitleSx}>
            <MdiIcon path={mdiPlus} size={14} />
            프리셋
          </CtSeg>
        </CtGroup>
      </Box>

      <Box ref={listEl} data-board-scroll="" sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain' }}>
        {q.isError && !q.data && <ErrorLine sx={{ m: 1.5 }}>{(q.error as { message?: string }).message || '프리셋을 불러오지 못했습니다'}</ErrorLine>}
        {q.isPending && <Typography sx={{ p: 1.5, fontSize: 12, color: 'text.secondary' }}>불러오는 중…</Typography>}
        {q.data && !presets.length && <Empty>프리셋이 없습니다 — ＋ 프리셋으로 만듭니다</Empty>}
        {shown.map((p) => (
          <Box key={p.id} data-preset-id={p.id} data-default={p.isDefault ? '' : undefined} data-expanded={open.has(p.id) ? '' : undefined} data-dragging={drag?.id === p.id ? '' : undefined} sx={drag?.id === p.id ? (t) => ({ position: 'relative', zIndex: 1, boxShadow: t.shadows[4] }) : undefined}>
            <PresetHead
              p={p}
              expanded={open.has(p.id)}
              full={full}
              onExpand={() => toggleOpen(p.id)}
              onDefault={() => void toggleDefault(p)}
              onRename={() => setDlg({ type: 'rename', p })}
              onCopy={() => void copy(p)}
              onRemove={() => void removePreset(p)}
              drag={{ onPointerDown: (e) => onDragStart(e, p.id) }}
            />
            {open.has(p.id) && (
              <>
                {p.vars.map((v) => (
                  <VarRow key={v.id} v={v} row={rows.get(v.id)} devices={devices} onToggle={() => void toggleVar(v)} onEdit={() => setDlg({ type: 'value', v })} onRemove={() => void removeVar(v)} />
                ))}
                <AddVarRow p={p} devices={devices} onAdd={(n, v) => addVar(p, n, v)} />
              </>
            )}
          </Box>
        ))}
      </Box>

      <Summary plain={plain} presets={presets} devices={devices} />

      {dlg?.type === 'new' && <EnvTextDialog title="새 프리셋" label="이름" check={checkPresetName} onSubmit={addPreset} onClose={() => setDlg(null)} />}
      {dlg?.type === 'rename' && <EnvTextDialog title="프리셋 이름 변경" label="이름" initial={dlg.p.name} check={checkPresetName} onSubmit={(n) => rename(dlg.p, n)} onClose={() => setDlg(null)} />}
      {dlg?.type === 'value' && <EnvTextDialog title={`값 수정: ${dlg.v.name}`} label="값" mono initial={dlg.v.value} check={checkVarValue} onSubmit={(v) => editValue(dlg.v, v)} onClose={() => setDlg(null)} />}
    </Box>
  )
}

type DragHandlers = { onPointerDown(e: ReactPointerEvent<HTMLElement>): void }

// 프리셋 줄: 손잡이 · 펼치기(이름 · 변수 수) · 오른쪽 벽 묶음 [기본][⋮]
function PresetHead({ p, expanded, full, onExpand, onDefault, onRename, onCopy, onRemove, drag }: {
  p: EnvPreset; expanded: boolean; full: boolean; onExpand(): void; onDefault(): void; onRename(): void; onCopy(): void; onRemove(): void; drag: DragHandlers
}) {
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const on = p.vars.filter((v) => v.enabled).length
  const act = (fn: () => void) => () => {
    setMenu(null)
    fn()
  }
  return (
    <Box data-preset-head="" sx={(t) => ({ display: 'flex', alignItems: 'stretch', height: 40, borderBottom: 1, borderColor: 'divider', bgcolor: alpha(t.palette.text.primary, 0.025) })}>
      <ButtonBase data-act="drag" aria-label="끌어서 순서 바꾸기" title="끌어서 순서 바꾸기" {...drag} sx={{ flex: 'none', width: 28, color: 'text.disabled', cursor: 'grab', touchAction: 'none', '&:active': { cursor: 'grabbing' } }}>
        <MdiIcon path={mdiDragVertical} size={16} />
      </ButtonBase>
      <ButtonBase data-act="expand" aria-expanded={expanded} onClick={onExpand} sx={{ flex: 1, minWidth: 0, justifyContent: 'flex-start', gap: 0.75, pr: 1, textAlign: 'left' }}>
        <MdiIcon path={expanded ? mdiChevronDown : mdiChevronRight} size={16} sx={{ color: 'text.secondary' }} />
        <Box component="span" data-preset-name="" sx={{ ...cut, flex: '0 1 auto', minWidth: 0, fontSize: 13, fontWeight: 600 }}>
          {p.name}
        </Box>
        <Box component="span" sx={{ ...cut, flex: '0 3 auto', minWidth: 0, fontSize: 12, color: 'text.secondary' }}>
          변수 {p.vars.length} · 켜짐 {on}
        </Box>
      </ButtonBase>
      <CtGroup edge="r" sx={{ height: 'auto' }}>
        <CtSeg data-act="default" aria-pressed={p.isDefault} tone={p.isDefault ? 'accent' : 'plain'} title={p.isDefault ? '그냥 실행할 때 들어감 — 누르면 끔' : '누르면 그냥 실행할 때도 들어감'} onClick={onDefault} sx={p.isDefault ? undefined : { color: 'text.secondary' }}>
          {p.isDefault && <MdiIcon path={mdiCheck} size={13} />}
          기본
        </CtSeg>
        <CtSeg data-act="preset-menu" aria-label="프리셋 메뉴" onClick={(e) => setMenu(e.currentTarget)} sx={{ minWidth: 28, ...(menu && { bgcolor: 'action.selected' }) }}>
          <MdiIcon path={mdiDotsVertical} size={14} />
        </CtSeg>
      </CtGroup>
      <Menu open={!!menu} anchorEl={menu} onClose={() => setMenu(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ list: { dense: true, sx: { minWidth: 160 } } }} onKeyDown={(e) => e.stopPropagation()}>
        <MenuItem data-act="rename" onClick={act(onRename)}>
          <ListItemIcon><MdiIcon path={mdiPencilOutline} /></ListItemIcon>
          <ListItemText>이름 변경</ListItemText>
        </MenuItem>
        <MenuItem data-act="copy" disabled={full} onClick={act(onCopy)}>
          <ListItemIcon><MdiIcon path={mdiContentCopy} /></ListItemIcon>
          <ListItemText>복제</ListItemText>
        </MenuItem>
        <MenuItem data-act="remove" onClick={act(onRemove)} sx={{ color: 'error.main' }}>
          <ListItemIcon sx={{ color: 'inherit' }}><MdiIcon path={mdiTrashCanOutline} /></ListItemIcon>
          <ListItemText>삭제</ListItemText>
        </MenuItem>
      </Menu>
    </Box>
  )
}

const names = (instances: readonly string[], all: readonly EnvDevice[]) => instances.map((i) => deviceName(i, all)).join(' · ')

// 변수 줄: 스위치 · 이름 = 값 · 오른쪽 벽 묶음 [경고 라벨][⋮]
function VarRow({ v, row, devices, onToggle, onEdit, onRemove }: { v: EnvVar; row?: EnvRow; devices: readonly EnvDevice[]; onToggle(): void; onEdit(): void; onRemove(): void }) {
  const [menu, setMenu] = useState<HTMLElement | null>(null)
  const state = row?.state ?? (v.enabled ? 'in' : 'off')
  const struck = state === 'shadow'
  const act = (fn: () => void) => () => {
    setMenu(null)
    fn()
  }
  const warn =
    state === 'shadow' ? { key: 'shadow', text: `가려짐 · ${row?.winner}`, title: `위 프리셋 ${row?.winner}의 같은 이름이 이깁니다` }
    : state === 'device' ? { key: 'device', text: `장비 ${row!.devices.length}곳에 있음`, title: `${names(row!.devices, devices)} 장비 환경에 이미 있어 그 장비에서는 들어가지 않습니다` }
    : null
  return (
    <Box data-var-id={v.id} data-var-state={state} sx={(t) => ({ display: 'flex', alignItems: 'center', gap: 1, height: 34, pl: '40px', borderBottom: `1px solid ${t.palette.action.hover}`, opacity: state === 'off' ? 0.55 : 1 })}>
      <Switch on={v.enabled} onClick={onToggle} />
      <Box component="span" data-var-name="" sx={(t) => ({ ...cut, flex: '0 1 auto', minWidth: 24, maxWidth: '45%', fontFamily: t.mono, fontSize: 12, fontWeight: 600, ...(struck && { textDecoration: 'line-through', color: 'text.disabled' }) })}>
        {v.name}
      </Box>
      <Box component="span" data-var-value="" title={v.value} sx={(t) => ({ ...cut, flex: '1 1 0', minWidth: 0, fontFamily: t.mono, fontSize: 12, color: struck ? 'text.disabled' : 'text.secondary' })}>
        = {v.value}
      </Box>
      <CtGroup edge="r" size="sm" sx={{ flex: '0 1 auto', minWidth: 0 }}>
        {state === 'off' && (
          <CtSeg tone="txt" data-env-off="" sx={{ color: 'text.secondary' }}>
            꺼짐
          </CtSeg>
        )}
        {warn && (
          <CtSeg tone="warning" data-env-warn={warn.key} title={warn.title} sx={{ flex: '0 1 auto', minWidth: 0, maxWidth: 140 }}>
            <Box component="span" sx={{ ...cut, minWidth: 0 }}>
              {warn.text}
            </Box>
          </CtSeg>
        )}
        <CtSeg data-act="var-menu" aria-label="변수 메뉴" onClick={(e) => setMenu(e.currentTarget)} sx={{ minWidth: 28, ...(menu && { bgcolor: 'action.selected' }) }}>
          <MdiIcon path={mdiDotsVertical} size={14} />
        </CtSeg>
      </CtGroup>
      <Menu open={!!menu} anchorEl={menu} onClose={() => setMenu(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }} slotProps={{ list: { dense: true, sx: { minWidth: 140 } } }} onKeyDown={(e) => e.stopPropagation()}>
        <MenuItem data-act="edit-value" onClick={act(onEdit)}>
          <ListItemIcon><MdiIcon path={mdiPencilOutline} /></ListItemIcon>
          <ListItemText>값 수정</ListItemText>
        </MenuItem>
        <MenuItem data-act="remove-var" onClick={act(onRemove)} sx={{ color: 'error.main' }}>
          <ListItemIcon sx={{ color: 'inherit' }}><MdiIcon path={mdiTrashCanOutline} /></ListItemIcon>
          <ListItemText>삭제</ListItemText>
        </MenuItem>
      </Menu>
    </Box>
  )
}

function Switch({ on, onClick }: { on: boolean; onClick(): void }) {
  return (
    <ButtonBase
      role="switch"
      aria-checked={on}
      aria-label={on ? '끄기' : '켜기'}
      data-act="toggle-var"
      onClick={onClick}
      sx={(t) => ({
        flex: 'none', position: 'relative', width: 28, height: 16, borderRadius: '999px', bgcolor: on ? t.palette.primary.main : alpha(t.palette.text.primary, 0.25),
        '&::after': { content: '""', position: 'absolute', top: 2, left: on ? 14 : 2, width: 12, height: 12, borderRadius: '50%', bgcolor: t.palette.background.paper, transition: 'left .12s' },
      })}
    />
  )
}

const fieldSx = (tone?: 'warning' | 'error') => (t: Theme) => {
  const c = tone ? t.palette[tone].main : t.palette.text.primary
  return { minWidth: 0, fontFamily: t.mono, fontSize: 12, color: tone ? c : 'text.primary', bgcolor: alpha(c, tone ? 0.13 : 0.06), '&.Mui-focused': { bgcolor: alpha(tone ? c : t.palette.primary.main, 0.12) }, '& input': { p: 0, pl: 0.25 } }
}

// 펼친 프리셋 맨 아래 추가 줄: [이름][값][추가] 한 묶음(오른쪽 벽). 이름을 치는 동안 바로 확인
function AddVarRow({ p, devices, onAdd }: { p: EnvPreset; devices: readonly EnvDevice[]; onAdd(name: string, value: string): Promise<boolean> }) {
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const nameEl = useRef<HTMLInputElement>(null)
  const nameErr = name ? checkNewVarName(p, name) : ''
  const valueErr = checkVarValue(value)
  const on = devicesHaving(name, devices)
  const devWarn = !!name && !nameErr && on.length > 0
  const full = p.vars.length >= VAR_MAX
  const blocked = !name || !!nameErr || !!valueErr || full || busy
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (blocked) return
    setBusy(true)
    const ok = await onAdd(name, value)
    setBusy(false)
    if (!ok) return
    setName('')
    setValue('')
    nameEl.current?.focus()
  }
  const err = nameErr || valueErr
  return (
    <Box component="form" noValidate onSubmit={submit} data-env-add="" sx={{ pt: 1, pb: 1.25, pl: '40px', borderBottom: 1, borderColor: 'divider' }}>
      <CtGroup edge="r" sx={{ display: 'flex', width: '100%', height: 30 }}>
        <InputBase
          inputRef={nameEl}
          value={name}
          placeholder="이름"
          disabled={full}
          onChange={(e) => setName(e.target.value)}
          inputProps={{ 'aria-label': '새 변수 이름', 'data-env-new': 'name', spellCheck: false, autoComplete: 'off', autoCapitalize: 'off' }}
          sx={[fieldSx(nameErr ? 'error' : devWarn ? 'warning' : undefined), { flex: '0 1 120px' }]}
        />
        <InputBase
          value={value}
          placeholder="값"
          disabled={full}
          onChange={(e) => setValue(e.target.value)}
          inputProps={{ 'aria-label': '새 변수 값', 'data-env-new': 'value', spellCheck: false, autoComplete: 'off', autoCapitalize: 'off' }}
          sx={[fieldSx(valueErr ? 'error' : undefined), { flex: '1 1 0', pl: 1.25 }]}
        />
        <CtSeg tone="primary" type="submit" data-act="add-var" disabled={blocked} title={full ? `프리셋 하나에 변수는 ${VAR_MAX}개까지입니다` : undefined} sx={[offTitleSx, { px: 1.75 }]}>
          추가
        </CtSeg>
      </CtGroup>
      {err && (
        <Typography data-env-hint="error" role="alert" sx={{ mt: 0.75, mr: 1.5, fontSize: 12, lineHeight: 1.5, color: 'error.main' }}>
          {err}
        </Typography>
      )}
      {devWarn && (
        <>
          <Typography data-env-hint="device" sx={{ mt: 0.75, mr: 1.5, fontSize: 12, lineHeight: 1.5, color: 'warning.main' }}>
            {names(on, devices)} 장비 환경에 이미 있는 이름입니다. {on.length > 1 ? `${on.length}개 장비` : '그 장비'}에서는 들어가지 않습니다.
          </Typography>
          <Typography sx={{ mt: 0.25, mr: 1.5, fontSize: 11, color: 'text.secondary' }}>꺼진 장비는 실행할 때 다시 확인합니다.</Typography>
        </>
      )}
      {full && <Typography sx={{ mt: 0.75, mr: 1.5, fontSize: 12, color: 'text.secondary' }}>프리셋 하나에 변수는 {VAR_MAX}개까지입니다</Typography>}
    </Box>
  )
}

// 탭 맨 아래 요약: 그냥 실행할 때 들어가는 변수 + 확인 불가 장비
function Summary({ plain, presets, devices }: { plain: ReturnType<typeof mergeEnv>; presets: readonly EnvPreset[]; devices: readonly EnvDevice[] }) {
  const defs = presets.filter((p) => p.isDefault)
  const extra = [plain.shadow && `가려짐 ${plain.shadow}`, plain.device && `장비 경고 ${plain.device}`].filter(Boolean).join(' · ')
  return (
    <Box sx={(t) => ({ flex: 'none', px: 1.5, py: 1.25, fontSize: 12, lineHeight: 1.6, color: 'text.secondary', borderTop: 1, borderColor: 'divider', bgcolor: alpha(t.palette.text.primary, 0.025) })}>
      <Box data-env-summary="" data-count={plain.win}>
        {defs.length ? (
          <>
            그냥 실행할 때 들어가는 변수{' '}
            <Box component="b" sx={{ color: 'text.primary' }}>
              {plain.win}개
            </Box>{' '}
            — 기본 프리셋 {defs.map((p) => p.name).join(' · ')}
            {extra && ` (${extra})`}
          </>
        ) : (
          '그냥 실행할 때 들어가는 변수 없음 — 기본 프리셋이 없습니다'
        )}
      </Box>
      {plain.unknown.length > 0 && (
        <Box data-env-warn="unknown" sx={{ color: 'warning.main' }}>
          {names(plain.unknown, devices)}: 장비 환경 확인 불가(worker 업데이트 필요)
        </Box>
      )}
    </Box>
  )
}

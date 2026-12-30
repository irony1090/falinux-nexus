import { Box, ButtonBase, TextField, Typography, type Theme } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiPlus } from '@mdi/js'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useStore } from '@/common/util/useStore'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import type { AdminCardProps } from '@/feature/admin/spec'
import { ask, CardBody, Empty, ErrorLine, Tag } from '@/feature/member/component/parts'
import { authStore } from '@/feature/user/store/auth.store'
import { createGlobalVar, deleteGlobalVar, patchGlobalVar, putServerEnv, type GlobalEnv, type GlobalVar, type ServerEnv } from '../api/globalEnv.api'
import { invalidateGlobalEnv, useGlobalEnv } from '../api/queries'
import { envColor } from '../globalEnvSpec'
import { closeEdit, editStore, ownEdit, runEdit, startEdit, typeEdit, type EditState, type EnvEdit } from '../store/edit.store'
import { checkGlobalName, envSummary, serverShown, varPatch } from '../util/globalEnv.util'

// 환경 변수 관리 카드(GE): 서버 값 · 관리자 변수 · 늘 들어가는 값. 그 자리에서 한 줄씩 고침 — REF-global-env.md

const cut = { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
const nameSx = (t: Theme) => ({ ...cut, fontFamily: t.mono, fontSize: 12, fontWeight: 700 })
const valueSx = (color: string) => (t: Theme) => ({ ...cut, mt: 0.25, fontFamily: t.mono, fontSize: 12, color })
const rowLine = { borderBottom: 1, borderColor: 'divider' } as const

// 입력칸 = 오른쪽 벽에 닿음(안쪽 끝 반원, 벽 쪽 곧게·테두리 없음)
const fieldSx = (t: Theme) => ({
  minWidth: 0,
  '& .MuiOutlinedInput-root': { fontSize: 12, fontFamily: t.mono, height: 30, borderRadius: '999px 0 0 999px', bgcolor: t.palette.background.paper },
  '& .MuiOutlinedInput-root .MuiOutlinedInput-notchedOutline': { borderRightWidth: 0 },
  '& .MuiOutlinedInput-input': { py: 0.5 },
})

export function GlobalEnvCard({ cardKey, copy, folded, onFold }: AdminCardProps) {
  const uid = useStore(authStore).auth?.id
  const query = useGlobalEnv()
  const data = query.data
  const state = ownEdit(useStore(editStore), uid)

  const add = () => {
    if (folded) onFold?.(false)
    if (state.edit?.kind === 'var' && state.edit.id === null) return // 이미 여는 중 — 친 글자를 지우지 않음
    startEdit(uid, { kind: 'var', id: null, name: '', value: '', base: { name: '', value: '' } })
  }

  return (
    <AdminFrame
      cardKey={cardKey}
      title="환경 변수"
      sub={data ? String(data.vars.length) : undefined}
      folded={folded}
      onFold={onFold}
      summary={data ? envSummary(data) : query.isError ? '불러오지 못했습니다' : '불러오는 중…'}
      actions={
        <ButtonBase
          data-act="add"
          aria-label="새 변수"
          title="새 변수"
          disabled={!data || state.busy}
          onClick={add}
          sx={(t) => ({ gap: 0.5, pl: 1.5, pr: 1.25, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', bgcolor: t.palette.primary.main, color: t.palette.primary.contrastText, '&:hover': { bgcolor: alpha(t.palette.primary.main, 0.85) }, '&.Mui-disabled': { opacity: 0.5 } })}
        >
          <MdiIcon path={mdiPlus} size={14} />
          변수
        </ButtonBase>
      }
    >
      <CardBody
       
        top={
          <Box data-env-note="" sx={(t) => ({ flex: 'none', px: 1.5, py: 0.75, fontSize: 12, color: t.palette.mode === 'dark' ? t.palette.warning.light : t.palette.warning.dark, bgcolor: alpha(t.palette.warning.main, 0.12), ...rowLine })}>
            모든 회원이 <b>새로 여는</b> 터미널에 들어갑니다 — 비밀 값은 넣지 마세요(회원이 <Box component="span" sx={(t) => ({ fontFamily: t.mono })}>env</Box>로 봅니다)
          </Box>
        }
      >
        {query.isError && !data && <ErrorLine sx={{ m: 1.5 }}>{(query.error as { message?: string }).message || '환경 변수를 불러오지 못했습니다'}</ErrorLine>}
        {query.isPending && <Typography sx={{ p: 1.5, fontSize: 12, color: 'text.secondary' }}>불러오는 중…</Typography>}
        {data && <EnvList data={data} uid={uid} state={state} copy={copy} />}
      </CardBody>
    </AdminFrame>
  )
}

function EnvList({ data, uid, state, copy }: { data: GlobalEnv; uid: number | undefined; state: EditState; copy: boolean }) {
  const { edit, busy, error } = state
  const [toggling, setToggling] = useState<number[]>([])
  const [toggleError, setToggleError] = useState<{ id: number; text: string }>()

  const toggle = (v: GlobalVar) => {
    if (copy || toggling.includes(v.id)) return
    setToggling((l) => [...l, v.id])
    setToggleError(undefined)
    void patchGlobalVar(v.id, { enabled: !v.enabled })
      .catch((err) => setToggleError({ id: v.id, text: (err as { message?: string })?.message || '요청에 실패했습니다' }))
      .then(invalidateGlobalEnv)
      .finally(() => setToggling((l) => l.filter((x) => x !== v.id)))
  }

  const editor = edit && { edit, uid, busy, error, copy }
  const adding = edit?.kind === 'var' && edit.id === null
  const editedVar = edit?.kind === 'var' ? edit.id : undefined

  return (
    <Box sx={{ position: 'relative' }}>
      <Head>서버 값 · 비우면 자동</Head>
      {data.server.map((s) =>
        editor && edit.kind === 'server' && edit.name === s.name ? (
          <ServerEditor key={s.name} {...editor} server={s} />
        ) : (
          <ServerRow key={s.name} s={s} disabled={busy} onOpen={() => startEdit(uid, { kind: 'server', name: s.name, value: s.value ?? '', base: { name: s.name, value: s.value ?? '' } })} />
        ),
      )}

      <Head>관리자 변수 {data.vars.length} · 이기는 순서: 장비 자신 &gt; 서버 값 &gt; 회원 프리셋 &gt; 여기</Head>
      {editor && adding && <VarEditor {...editor} names={data} />}
      {data.vars.map((v) => (
        <Box key={v.id}>
          {editor && editedVar === v.id ? (
            <VarEditor {...editor} names={data} />
          ) : (
            <VarRow v={v} disabled={busy} toggling={toggling.includes(v.id)} onToggle={() => toggle(v)} onOpen={() => startEdit(uid, { kind: 'var', id: v.id, name: v.name, value: v.value, base: { name: v.name, value: v.value } })} />
          )}
          {toggleError?.id === v.id && <ErrorLine sx={{ mx: 1.5, my: 0.75 }}>{toggleError.text}</ErrorLine>}
        </Box>
      ))}
      {!data.vars.length && !adding && <Empty>아직 없습니다</Empty>}

      <Head>늘 들어가는 값 · 관리 안 함</Head>
      {data.fixed.map((f) => (
        <Box key={f.name} data-fixed={f.name} sx={{ px: 1.5, py: 1, ...rowLine }}>
          <Box component="span" title={f.name} sx={nameSx}>{f.name}</Box>
          <Box component="span" data-env-value="" title={f.value ?? f.note} sx={valueSx('text.secondary')}>{f.value ?? f.note}</Box>
        </Box>
      ))}
    </Box>
  )
}

function Head({ children }: { children: ReactNode }) {
  return <Box sx={{ px: 1.5, py: 0.75, fontSize: 11, fontWeight: 600, color: 'text.secondary', bgcolor: 'action.hover', ...rowLine }}>{children}</Box>
}

const rowButton = { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 1, py: 1, textAlign: 'left', '&:hover': { bgcolor: 'action.hover' } } as const

function ServerRow({ s, disabled, onOpen }: { s: ServerEnv; disabled: boolean; onOpen(): void }) {
  const { mode, text } = serverShown(s)
  return (
    <Box data-server={s.name} data-mode={mode} sx={{ display: 'flex', ...rowLine }}>
      <ButtonBase data-act="edit-server" disabled={disabled} onClick={onOpen} sx={{ ...rowButton, pl: 1.5 }}>
        <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
          <Box component="span" title={s.name} sx={nameSx}>{s.name}</Box>
          <Box component="span" data-env-value="" title={text} sx={valueSx(mode === 'direct' ? 'text.primary' : mode === 'auto' ? 'text.secondary' : 'text.disabled')}>{text}</Box>
        </Box>
        {mode === 'direct' ? (
          <Box component="span" sx={(t) => ({ flex: 'none', display: 'inline-flex', alignItems: 'center', height: 20, pl: 1.125, pr: 1, borderRadius: '999px 0 0 999px', fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap', color: envColor(t), bgcolor: alpha(envColor(t), 0.14) })}>
            직접 값
          </Box>
        ) : (
          <Tag tone="dim">자동</Tag>
        )}
      </ButtonBase>
    </Box>
  )
}

function VarRow({ v, disabled, toggling, onToggle, onOpen }: { v: GlobalVar; disabled: boolean; toggling: boolean; onToggle(): void; onOpen(): void }) {
  return (
    <Box data-var={v.name} data-enabled={String(v.enabled)} sx={{ display: 'flex', alignItems: 'center', pl: 1.5, opacity: v.enabled ? 1 : 0.55, ...rowLine }}>
      <Switch on={v.enabled} disabled={toggling} onClick={onToggle} />
      <ButtonBase data-act="edit-var" disabled={disabled} onClick={onOpen} sx={{ ...rowButton, pl: 1.25 }}>
        <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
          <Box component="span" title={v.name} sx={nameSx}>{v.name}</Box>
          <Box component="span" data-env-value="" title={v.value} sx={valueSx(v.value ? 'text.primary' : 'text.disabled')}>{v.value || '빈 값'}</Box>
        </Box>
        {!v.enabled && (
          <Box component="span" data-env-off="" sx={{ flex: 'none', display: 'flex' }}>
            <Tag tone="dim">꺼짐</Tag>
          </Box>
        )}
      </ButtonBase>
    </Box>
  )
}

// 설정 env 탭(EnvTab)의 스위치와 같은 모양
function Switch({ on, disabled, onClick }: { on: boolean; disabled: boolean; onClick(): void }) {
  return (
    <ButtonBase
      role="switch"
      aria-checked={on}
      aria-label={on ? '끄기' : '켜기'}
      data-act="toggle-var"
      disabled={disabled}
      onClick={onClick}
      sx={(t) => ({
        flex: 'none', position: 'relative', width: 28, height: 16, borderRadius: '999px', bgcolor: on ? t.palette.primary.main : alpha(t.palette.text.primary, 0.25),
        '&::after': { content: '""', position: 'absolute', top: 2, left: on ? 14 : 2, width: 12, height: 12, borderRadius: '50%', bgcolor: t.palette.background.paper, transition: 'left .12s' },
      })}
    />
  )
}

type EditorProps = { edit: EnvEdit; uid: number | undefined; busy: boolean; error?: string; copy: boolean }

// 고치기 줄 틀: 칸 격자 + 아래 안내·묶음(오른쪽 벽) + 오류. Enter = 저장, Esc = 취소
function EditShell({ row, note, buttons, error, onSave, onCancel, children }: {
  row: Record<`data-${string}`, string>; note: string; buttons: ReactNode; error?: string; onSave(): void; onCancel(): void; children: ReactNode
}) {
  return (
    <Box
      component="form"
      noValidate
      {...row}
      data-editing=""
      onSubmit={(e) => {
        e.preventDefault()
        onSave()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
        e.stopPropagation()
        onCancel()
      }}
      sx={(t) => ({ m: 0, bgcolor: alpha(t.palette.primary.main, 0.07), ...rowLine })}
    >
      <Box sx={{ display: 'grid', gridTemplateColumns: '36px minmax(0, 1fr)', alignItems: 'center', rowGap: 0.75, pl: 1.5, pt: 1.25 }}>{children}</Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch', mt: 1 }}>
        <Box component="span" sx={{ flex: '1 1 auto', alignSelf: 'center', pl: 1.5, pr: 1, fontSize: 11, color: 'text.secondary' }}>
          {note}
        </Box>
        <CtGroup edge="r" sx={{ height: 32, ml: 'auto' }}>
          {buttons}
        </CtGroup>
      </Box>
      {error && <ErrorLine sx={{ mx: 1.5, my: 0.75 }}>{error}</ErrorLine>}
    </Box>
  )
}

const labelSx = { fontSize: 12, color: 'text.secondary' } as const

function Field({ label, field, value, uid, bad, placeholder, focus }: { label: string; field: 'name' | 'value'; value: string; uid: number | undefined; bad?: boolean; placeholder?: string; focus?: boolean }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  // autoFocus는 잘린 조상(보드)까지 스크롤해 버림 -> 카드 몸통만 직접 옮기고 preventScroll
  useEffect(() => {
    if (!focus) return
    const el = input.current
    const box = el?.closest<HTMLElement>('[data-board-scroll]'), form = el?.closest('form')
    if (box && form) box.scrollTop = Math.max(0, form.offsetTop - 28)
    el?.focus({ preventScroll: true })
  }, [])
  return (
    <>
      <Box component="label" htmlFor={id} sx={labelSx}>
        {label}
      </Box>
      <TextField
        id={id}
        inputRef={input}
        size="small"
        fullWidth
        autoComplete="off"
        value={value}
        error={bad}
        placeholder={placeholder}
        onChange={(e) => typeEdit(uid, field, e.target.value)}
        sx={fieldSx}
        slotProps={{ htmlInput: { 'data-field': field, spellCheck: false, autoCapitalize: 'none' } }}
      />
    </>
  )
}

function ServerEditor({ edit, uid, busy, error, copy, server }: EditorProps & { server: ServerEnv }) {
  const cancel = () => closeEdit(uid)
  const put = (value: string | null) => void runEdit(uid, () => putServerEnv(server.name, value).then(invalidateGlobalEnv))
  const save = () => {
    if (copy || busy) return
    if (edit.value === edit.base.value) cancel()
    else put(edit.value || null)
  }
  return (
    <EditShell
      row={{ 'data-server': server.name }}
      note="비우고 저장해도 자동"
      error={error}
      onSave={save}
      onCancel={cancel}
      buttons={
        <>
          {server.value !== null && (
            <CtSeg data-act="reset-auto" disabled={busy} onClick={() => !copy && put(null)}>
              자동으로 되돌리기
            </CtSeg>
          )}
          <CtSeg data-act="cancel" disabled={busy} onClick={cancel}>
            취소
          </CtSeg>
          <CtSeg type="submit" tone="primary" data-act="save" disabled={busy}>
            저장
          </CtSeg>
        </>
      }
    >
      <Box sx={(t) => ({ ...nameSx(t), gridColumn: '1 / -1' })}>{server.name}</Box>
      <Field label="값" field="value" value={edit.value} uid={uid} placeholder="비우면 자동" />
      <Box component="span" sx={labelSx}>
        자동
      </Box>
      <Box component="span" data-env-auto="" title={server.auto ?? undefined} sx={(t) => ({ ...valueSx('text.disabled')(t), mt: 0, pr: 1.5 })}>
        {server.auto ?? '자동으로는 안 들어감'}
      </Box>
    </EditShell>
  )
}

function VarEditor({ edit, uid, busy, error, copy, names }: EditorProps & { names: Pick<GlobalEnv, 'server' | 'fixed'> }) {
  const id = edit.kind === 'var' ? edit.id : null
  const isNew = id === null
  // 안 바꾼 이름은 다시 검사하지 않음 · 새 변수의 빈 이름은 빨갛게 하지 않음
  const nameBad = !isNew && edit.name === edit.base.name ? '' : checkGlobalName(edit.name, names)
  const shownBad = isNew && !edit.name ? '' : nameBad
  const canSave = !copy && !busy && !nameBad
  const cancel = () => closeEdit(uid)
  const save = () => {
    if (!canSave) return
    if (id === null) return void runEdit(uid, () => createGlobalVar({ name: edit.name, value: edit.value }).then(invalidateGlobalEnv))
    const patch = varPatch(edit.base, edit)
    if (!patch) return cancel()
    void runEdit(uid, () => patchGlobalVar(id, patch).then(invalidateGlobalEnv))
  }
  const remove = async () => {
    if (copy || id === null) return
    if (!(await ask(`${edit.base.name} 삭제`, ['이 환경 변수를 지웁니다. 되돌릴 수 없습니다.', '새로 여는 터미널부터 빠집니다.'], '삭제', 'error'))) return
    void runEdit(uid, () => deleteGlobalVar(id).then(invalidateGlobalEnv))
  }
  return (
    <EditShell
      row={{ 'data-var': edit.base.name }}
      note="새로 여는 터미널부터 적용"
      error={shownBad || error}
      onSave={save}
      onCancel={cancel}
      buttons={
        <>
          {!isNew && (
            <CtSeg tone="error" data-act="delete" disabled={busy} onClick={() => void remove()}>
              삭제
            </CtSeg>
          )}
          <CtSeg data-act="cancel" disabled={busy} onClick={cancel}>
            취소
          </CtSeg>
          <CtSeg type="submit" tone="primary" data-act="save" disabled={!canSave}>
            저장
          </CtSeg>
        </>
      }
    >
      <Field label="이름" field="name" value={edit.name} uid={uid} bad={!!shownBad} focus={isNew && !copy} />
      <Field label="값" field="value" value={edit.value} uid={uid} />
    </EditShell>
  )
}

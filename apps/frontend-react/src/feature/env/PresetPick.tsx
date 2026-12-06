import { Box, ButtonBase, Checkbox, Dialog, DialogTitle, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { useMemo, useState } from 'react'
import { useStore } from '@/common/util/useStore'
import { CtActions, CtGroup, CtSeg } from '@/components/Chaltteok'
import { instanceLabel, useWorkerRoster } from '@/feature/worker/store/roster'
import { useEnvDevices, useEnvPresets } from './env.queries'
import { defaultIds, mergeEnv } from './env.util'
import { answerPresets, presetPickStore, type PresetPickReq } from './presetPick'

// 프리셋 골라 실행 창(시안 ③, vault REF-user-env.md E8(고르는 창)): 기본 프리셋을 미리 체크, 체크를 바꾸면 들어갈 변수 목록이 바로 바뀜
export function PresetPick() {
  const req = useStore(presetPickStore)
  return (
    <Dialog open={!!req} onClose={() => answerPresets(null)} maxWidth="xs" fullWidth data-preset-pick="" onKeyDown={(e) => e.stopPropagation()} slotProps={{ paper: { sx: { overflow: 'hidden', borderRadius: '12px' } } }}>
      {req && <PickBody key={`${req.what}\n${req.instance}`} req={req} />}
    </Dialog>
  )
}

const cut = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const

function PickBody({ req }: { req: PresetPickReq }) {
  const q = useEnvPresets()
  const devQ = useEnvDevices()
  const { devices: roster } = useWorkerRoster()
  const presets = useMemo(() => q.data ?? [], [q.data])
  const [picked, setPicked] = useState<ReadonlySet<number> | null>(null) // null = 아직 안 바꿈(기본)
  const on = picked ?? defaultIds(presets)
  const toggle = (id: number) =>
    setPicked(() => {
      const next = new Set(on)
      if (!next.delete(id)) next.add(id)
      return next
    })

  // 대상 장비가 목록에 없으면(옛 목록·꺼짐) 장비 확인 줄 없이
  const target = (devQ.data ?? []).filter((d) => d.instance === req.instance)
  const unknown = target.some((d) => d.names === null)
  const m = mergeEnv(presets, on, target)
  const rows = m.rows.filter((r) => r.state !== 'off')
  const main = req.instance.slice(0, req.instance.lastIndexOf('#'))
  const label = instanceLabel(roster, req.instance)
  const devText = label ? `${main} (${label})` : main

  return (
    <>
      <Box sx={{ px: 2.25, pt: 2, pb: 1.25 }}>
        <DialogTitle sx={{ p: 0, fontSize: 15, fontWeight: 600 }}>프리셋 골라 실행</DialogTitle>
        <Typography sx={{ mt: 0.5, fontSize: 12, color: 'text.secondary', overflowWrap: 'anywhere' }}>
          {req.what} · 장비 {devText} — 기본 설정 대신 체크한 프리셋만 들어갑니다
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', pl: 2.25, pb: 0.75 }}>
        <Typography sx={{ ...cut, flex: 1, minWidth: 0, fontSize: 12, color: 'text.secondary' }}>위쪽이 이김 · 순서는 환경 변수 탭에서</Typography>
        <CtGroup edge="r" sx={{ height: 26 }}>
          <CtSeg data-act="reset" disabled={!picked} onClick={() => setPicked(null)}>
            기본으로 되돌리기
          </CtSeg>
        </CtGroup>
      </Box>

      <Box sx={{ borderTop: 1, borderColor: 'divider' }}>
        {q.isPending && <Typography sx={{ px: 2.25, py: 1.25, fontSize: 12, color: 'text.secondary' }}>불러오는 중…</Typography>}
        {q.isError && !q.data && <Typography sx={{ px: 2.25, py: 1.25, fontSize: 12, color: 'error.main' }}>프리셋을 불러오지 못했습니다</Typography>}
        {q.data && !presets.length && <Typography sx={{ px: 2.25, py: 1.25, fontSize: 12, color: 'text.secondary' }}>프리셋이 없습니다 — 모아 보기 카드 환경 변수 탭에서 만듭니다</Typography>}
        {presets.map((p) => (
          <ButtonBase
            key={p.id}
            role="checkbox"
            aria-checked={on.has(p.id)}
            data-preset-id={p.id}
            data-default={p.isDefault ? '' : undefined}
            onClick={() => toggle(p.id)}
            sx={(t) => ({ width: '100%', height: 40, justifyContent: 'flex-start', gap: 1, pl: 1.25, pr: 2.25, borderBottom: `1px solid ${t.palette.action.hover}`, textAlign: 'left' })}
          >
            <Checkbox size="small" checked={on.has(p.id)} tabIndex={-1} disableRipple sx={{ p: 0.5, pointerEvents: 'none' }} slotProps={{ input: { 'aria-hidden': true } }} />
            <Box component="span" sx={{ ...cut, minWidth: 0, fontSize: 13, fontWeight: 600 }}>
              {p.name}
            </Box>
            {p.isDefault && (
              <Box component="span" sx={(t) => ({ flex: 'none', fontSize: 11, px: 1, py: '1px', borderRadius: '999px', color: t.palette.primary.main, bgcolor: alpha(t.palette.primary.main, 0.13) })}>
                기본
              </Box>
            )}
            <Box component="span" sx={{ flex: 'none', ml: 'auto', fontSize: 12, color: 'text.secondary' }}>
              변수 {p.vars.length}
            </Box>
          </ButtonBase>
        ))}
      </Box>

      <Typography data-pick-count={m.win - m.device} sx={{ px: 2.25, pt: 1.5, pb: 0.75, fontSize: 12, fontWeight: 600, color: 'text.secondary' }}>
        들어갈 변수 {m.win - m.device}개
      </Typography>
      <Box data-pick-rows="" sx={{ mx: 2.25, border: 1, borderColor: 'divider', borderRadius: '8px', overflow: 'hidden', minHeight: 40 }}>
        {rows.map((r) => {
          const out = r.state !== 'in'
          const note = r.state === 'shadow' ? `가려짐 · ${r.winner}` : r.state === 'device' ? '이 장비에 있음' : presets.find((p) => p.id === r.presetId)?.name
          return (
            <Box key={r.v.id} data-var-id={r.v.id} data-var-state={r.state} sx={(t) => ({ display: 'flex', alignItems: 'center', gap: 1, height: 32, pl: 1.5, borderBottom: `1px solid ${t.palette.action.hover}`, '&:last-of-type': { borderBottom: 0 }, opacity: out ? 0.7 : 1 })}>
              <Box component="span" sx={(t) => ({ ...cut, flex: '0 1 auto', minWidth: 24, maxWidth: '45%', fontFamily: t.mono, fontSize: 12, fontWeight: 600, ...(out && { textDecoration: 'line-through', color: 'text.disabled' }) })}>
                {r.v.name}
              </Box>
              <Box component="span" sx={(t) => ({ ...cut, flex: '1 1 0', minWidth: 0, fontFamily: t.mono, fontSize: 12, color: 'text.secondary' })}>
                = {r.v.value}
              </Box>
              <Box
                component="span"
                data-env-warn={out ? r.state : undefined}
                title={r.state === 'device' ? '장비 환경에 이미 있어 들어가지 않습니다' : r.state === 'shadow' ? `위 프리셋 ${r.winner}의 같은 이름이 이깁니다` : undefined}
                sx={(t) => {
                  const c = out ? t.palette.warning.main : t.palette.text.secondary
                  return { ...cut, flex: '0 1 auto', minWidth: 0, maxWidth: 140, alignSelf: 'stretch', display: 'flex', alignItems: 'center', px: 1.25, fontSize: 11, borderRadius: '999px 0 0 999px', color: c, bgcolor: alpha(c, out ? 0.13 : 0.08) }
                }}
              >
                {note}
              </Box>
            </Box>
          )
        })}
        {!rows.length && <Typography sx={{ px: 1.5, py: 1.375, fontSize: 12, color: 'text.secondary' }}>프리셋 없이 실행합니다 (장비 환경 그대로)</Typography>}
      </Box>
      {unknown ? (
        <Typography data-env-warn="unknown" sx={{ mx: 2.25, mt: 0.75, fontSize: 11, color: 'warning.main' }}>
          이 장비는 환경 확인 불가(worker 업데이트 필요)
        </Typography>
      ) : (
        <Typography sx={{ mx: 2.25, mt: 0.75, fontSize: 11, color: 'text.secondary' }}>장비 환경에 이미 있는 이름은 그 장비에서 들어가지 않습니다</Typography>
      )}

      <Box sx={{ mt: 1 }}>
        <CtActions>
          <CtSeg big data-act="cancel" onClick={() => answerPresets(null)}>
            취소
          </CtSeg>
          <CtSeg big tone="primary" data-act="run" disabled={!q.data} onClick={() => answerPresets(presets.filter((p) => on.has(p.id)).map((p) => p.id))} sx={{ fontWeight: 600 }}>
            실행
          </CtSeg>
        </CtActions>
      </Box>
    </>
  )
}

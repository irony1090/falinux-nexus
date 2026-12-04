import { Box, MenuItem, TextField } from '@mui/material'
import { useEffect, useState } from 'react'
import { CtGroup, CtSeg } from '@/components/Chaltteok'
import { AdminFrame } from '@/feature/admin/AdminFrame'
import type { AdminCardProps } from '@/feature/admin/spec'
import { cancelRun, startStepRun, useBundle, useTrial, useUpdDevice, type StepDef, type StepList, type Updater, type UpdRun } from '../api/updater.api'
import { useCloseOnMissing } from '../hook/useCloseOnMissing'
import { useUpdRun } from '../hook/useUpdActions'
import { useUpdLog, useUpdNow } from '../hook/useUpdLog'
import { shortSha, timeText, updTargetOf } from '../util/updKey'
import { RUN_TEXT, runText } from '../util/updRun'
import { CardBox, Empty, Fields, Foot, Hint, Lbl, monoSx, Row, RowText, Scroll, Sec, stop, Val } from './parts'
import { ListSwitch, LogBox, RunIcon } from './runParts'
import { instState } from './UpdDeployDialog'

const free = (i: Updater) => i.online && !i.running && !i.deploying

// 시험 카드 — 배포 전에 steps.json 단계를 하나씩 장비에서 실행(REF-update-trial.md 결정-1~9).
// 기록 = 배포 밖 단독 실행 -> 잠금 판정에 안 들어감. 실행 = Run · Log와 같은 startStepRun
export function UpdTrialCard({ cardKey, copy, onPick, onClose }: AdminCardProps) {
  const bundle = updTargetOf(cardKey).ref!
  const { busy, message, run } = useUpdRun()
  const now = useUpdNow()

  const bq = useBundle(bundle)
  const b = bq.data
  useCloseOnMissing(cardKey, bq.error, copy)

  const dev = useUpdDevice(bundle.owner)
  const instances = dev.data?.instances ?? []
  const [sub, setSub] = useState('')
  // 맞춤-1(자동 선택): 고를 수 있는(온라인·대기) 인스턴스가 하나뿐이면 그것
  useEffect(() => {
    if (sub || !dev.data) return
    const ok = dev.data.instances.filter(free)
    if (ok.length === 1) setSub(ok[0]!.subKey)
  }, [sub, dev.data])
  const inst = instances.find((i) => i.subKey === sub)

  const tq = useTrial(bundle, sub)
  const tr = tq.data
  const [list, setList] = useState<StepList>('deploy')
  const defs = (list === 'deploy' ? tr?.deploy : tr?.rollback) ?? []
  const runs = tr?.runs ?? [] // 최근 순
  const lastOf = (id: string) => runs.find((r) => r.list === list && r.stepId === id)
  const mine = runs.find((r) => r.result === 'running')
  const canRun = !!inst && free(inst) && !busy && !tr?.stepsIssue

  const defOf = (r?: UpdRun) => (r && tr ? (r.list === 'deploy' ? tr.deploy : tr.rollback).find((s) => s.id === r.stepId) : undefined)
  const rowSub = (def: StepDef) => (def.kind === 'script' ? `script ${def.name} · ${runText(now, lastOf(def.id), def)}` : `builtin ${def.name} · 배포에서만`)
  const log = useUpdLog({ runs: tr?.runs, interactive: (r) => !!defOf(r)?.interactive, copy })
  const shownDef = defOf(log.shown)
  const pickSub = (v: string) => {
    log.reset() // 다른 인스턴스의 지난 로그를 지움
    setSub(v)
  }

  const runStep = (def: StepDef) =>
    void run(() => startStepRun(bundle.owner, sub, { version: bundle.version, list, stepId: def.id, ...log.size() }), (r) => log.follow(r.runId))
  const cancel = () => mine && void run(() => cancelRun(mine.id))

  // 맞춤-3(안내 문구): 막힌 이유가 있으면 그것, 없으면 기본 안내
  const note = (() => {
    if (message) return message
    if (tr?.stepsIssue) return tr.stepsIssue
    if (dev.data && !instances.length) return '이 장비에 붙은 updater가 없습니다'
    if (!inst) return '대상 인스턴스를 고르세요'
    if (!inst.online) return 'updater가 접속해 있지 않습니다'
    if (inst.deploying) return `배포 중입니다 #${inst.deploying}`
    if (inst.running && inst.running !== mine?.id) return `다른 단계가 실행 중입니다 #${inst.running}`
    return '배포가 아닙니다 · 잠금 판정에 안 들어갑니다'
  })()

  return (
    <AdminFrame cardKey={cardKey} title="시험" sub={`${bundle.owner} / ${bundle.version}`} onClose={onClose}>
      <CardBox onPick={onPick}>
        <Scroll>
          {!b && bq.isError && <Empty>빌드를 찾을 수 없습니다</Empty>}
          {b && (
            <>
              <Fields>
                <Lbl>대상</Lbl>
                <TextField
                  select
                  size="small"
                  fullWidth
                  value={inst ? sub : ''}
                  disabled={busy || !instances.length}
                  onChange={(e) => pickSub(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  slotProps={{
                    select: { displayEmpty: true, renderValue: (v) => (v ? labelOf(instances, v as string) : instances.length ? '인스턴스 고르기' : '이 장비에 붙은 updater가 없습니다') },
                    input: { sx: { borderRadius: '999px 0 0 999px', fontSize: 13, '& fieldset': { borderRightWidth: '0 !important' } } },
                    htmlInput: { 'aria-label': '대상 인스턴스' },
                  }}
                  data-upd-target={sub}
                >
                  {/* 고른 것은 바빠져도(내 시험 실행 중) 목록에 그대로 */}
                  {instances.map((i) => (
                    <MenuItem key={i.subKey} value={i.subKey} disabled={!free(i) && i.subKey !== sub} sx={{ fontSize: 13 }}>
                      {labelOf(instances, i.subKey)}
                    </MenuItem>
                  ))}
                </TextField>
                <Lbl>빌드</Lbl>
                <Val>
                  {bundle.owner} / {bundle.version} · sha <Box component="span" sx={monoSx}>{shortSha(b.sha)}</Box>
                  {b.locked && ' · 잠김(시험 가능)'}
                </Val>
              </Fields>
              <ListSwitch value={list} onChange={setList} />
              {defs.map((def) => {
                const last = lastOf(def.id)
                return (
                  <Row key={def.id} data-row={def.id} open={!!last && last.id === log.selected} onClick={last ? () => log.pick(last) : undefined}>
                    <RunIcon result={last?.result} />
                    <RowText mono dim={def.kind !== 'script'} main={def.id} sub={rowSub(def)} />
                    {def.kind === 'script' && (
                      <CtGroup edge="r" size="sm" onClick={stop}>
                        <CtSeg data-act="run-step" tone="accent" disabled={!canRun} title="이 단계만 실행(배포 아님)" onClick={() => runStep(def)}>
                          실행
                        </CtSeg>
                      </CtGroup>
                    )}
                  </Row>
                )
              })}
              {tr && !tr.stepsIssue && !defs.length && <Hint>{list === 'rollback' ? 'rollback 목록이 없습니다' : '단계가 없습니다'}</Hint>}

              <Sec sub={`${log.shown ? `· ${log.shown.list} ${log.shown.stepId} · ${RUN_TEXT[log.shown.result]}` : ''}${log.shown?.result === 'running' && shownDef?.interactive ? ' · 터미널을 누르고 입력' : ''}`}>
                로그
              </Sec>
              <LogBox boxRef={log.boxRef} />

              {!!runs.length && (
                <>
                  <Sec sub={`· ${sub}`}>시험 기록 {runs.length}</Sec>
                  {runs.map((r) => (
                    <Row key={r.id} data-row={`m${r.id}`} open={r.id === log.selected} onClick={() => log.pick(r)}>
                      <RunIcon result={r.result} />
                      <RowText mono main={`${r.list} ${r.stepId}`} sub={`${timeText(r.startedAt)} · ${runText(now, r, defOf(r))}`} />
                    </Row>
                  ))}
                </>
              )}
            </>
          )}
        </Scroll>
        {!(!b && bq.isError) && (
          <Foot note={note}>
            {mine && <CtSeg data-act="cancel" tone="danger" disabled={busy} onClick={cancel}>취소</CtSeg>}
          </Foot>
        )}
      </CardBox>
    </AdminFrame>
  )
}

function labelOf(list: Updater[], subKey: string) {
  const i = list.find((x) => x.subKey === subKey)
  return i ? `${i.label ? `${i.label} (${i.subKey})` : i.subKey} · ${instState(i)}` : subKey
}
